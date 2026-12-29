-- ====================================================================
-- OLD WILSONIANS CRICKET CLUB (OWCC) — URGENT SECURITY LOCKDOWN SQL
-- Run this in Supabase Dashboard -> SQL Editor -> New Query
--
-- Fixes:
-- 1. Removes public SELECT/UPDATE/DELETE on match_reports (which leaked
--    __owcc_new_member__ PII, __owcc_push_subscriptions__, etc.)
-- 2. Locks news_articles so only published articles are public and only
--    captains/admins can approve, edit, or delete
-- 3. Prevents privilege escalation on profiles.role and removes the
--    '%admin%' email auto-admin backdoor in handle_new_user()
-- ====================================================================

-- 1. FIX PRIVILEGE ESCALATION IN handle_new_user() & ADD 'social' ROLE
alter type public.user_role add value if not exists 'social';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_name text;
  v_team text;
  v_meta_role text;
  v_role text;
begin
  v_name := coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1));
  v_team := coalesce(new.raw_user_meta_data->>'primary_team', '4th XI');
  v_meta_role := lower(coalesce(nullif(trim(new.raw_user_meta_data->>'role'), ''), ''));

  -- Only exact allowlisted club owner emails receive automatic admin on signup
  if lower(coalesce(new.email, '')) in (
    'nick.herbert@owcc.co.uk',
    'nickherbert72@gmail.com',
    'the.architect@owcc.co.uk',
    'the_architect@owcc.co.uk'
  ) then
    v_role := 'admin';
  elsif v_meta_role = 'social' or lower(v_team) like '%social%' or lower(v_team) like '%non-playing%' then
    v_role := 'social';
  else
    v_role := 'player';
  end if;

  insert into public.profiles (id, email, full_name, role, primary_team, approved)
  values (new.id, new.email, v_name, v_role::public.user_role, v_team, v_role = 'admin')
  on conflict (id) do update
  set email = excluded.email,
      full_name = coalesce(excluded.full_name, profiles.full_name);

  return new;
exception
  when others then
    return new;
end;
$$;

-- 2. LOCK DOWN public.profiles & ADD MANUAL APPROVAL FLAG
alter table public.profiles add column if not exists approved boolean;
update public.profiles set approved = true where approved is null;
alter table public.profiles alter column approved set default false;
alter table public.profiles alter column approved set not null;

drop policy if exists "Profiles are viewable by authenticated users" on public.profiles;
drop policy if exists "Users can view own profile or captains/admins can view all" on public.profiles;
drop policy if exists "Allow inserts to profiles" on public.profiles;
drop policy if exists "Users can insert own player profile" on public.profiles;
drop policy if exists "Users can update own profile or admin can update any" on public.profiles;
drop policy if exists "Users can update own profile without changing role" on public.profiles;

create policy "Users can view own profile or captains/admins can view all"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_captain_or_admin());

create policy "Users can insert own player profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id and role in ('player', 'social') and approved = false);

create policy "Users can update own profile without changing role"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (
    public.is_admin()
    or (
      auth.uid() = id
      and role = (select p.role from public.profiles p where p.id = auth.uid())
      and approved = (select p.approved from public.profiles p where p.id = auth.uid())
    )
  );

-- 3. LOCK DOWN public.match_reports
-- Public/anon can ONLY read published match reports (never __owcc_* config/PII rows).
-- Captains/admins can read/moderate non-system match reports.
-- __owcc_* system/PII rows are ONLY accessible via Cloudflare Pages Functions using SUPABASE_SERVICE_ROLE_KEY.
drop policy if exists "Anyone can read match reports" on public.match_reports;
drop policy if exists "Anyone can submit a match report pending approval" on public.match_reports;
drop policy if exists "Anyone can update match reports" on public.match_reports;
drop policy if exists "Anyone can delete match reports" on public.match_reports;
drop policy if exists "Public can read published match reports" on public.match_reports;
drop policy if exists "Captains and admins can read all match reports" on public.match_reports;
drop policy if exists "Authenticated members can submit pending match reports" on public.match_reports;
drop policy if exists "Captains and admins can update match reports" on public.match_reports;
drop policy if exists "Admins can delete match reports" on public.match_reports;

create policy "Public can read published match reports"
  on public.match_reports for select
  using (status = 'published' and heading not like '\_\_owcc\_%' escape '\');

create policy "Captains and admins can read all match reports"
  on public.match_reports for select
  to authenticated
  using (public.is_captain_or_admin() and heading not like '\_\_owcc\_%' escape '\');

create policy "Authenticated members can submit pending match reports"
  on public.match_reports for insert
  to authenticated
  with check (
    heading not like '\_\_owcc\_%' escape '\'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.approved = true)
    and (
      public.is_captain_or_admin()
      or (
        status = 'pending'
        and lower(coalesce(nullif(trim(author_email), ''), auth.jwt()->>'email'))
            = lower(auth.jwt()->>'email')
      )
    )
  );

create policy "Captains and admins can update match reports"
  on public.match_reports for update
  to authenticated
  using (public.is_captain_or_admin() and heading not like '\_\_owcc\_%' escape '\')
  with check (public.is_captain_or_admin() and heading not like '\_\_owcc\_%' escape '\');

create policy "Admins can delete match reports"
  on public.match_reports for delete
  to authenticated
  using (public.is_admin() and heading not like '\_\_owcc\_%' escape '\');

create or replace function public.is_admin()
returns boolean as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and approved = true
  );
end;
$$ language plpgsql security definer set search_path = '';

create or replace function public.is_captain_or_admin()
returns boolean as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('captain', 'admin') and approved = true
  );
end;
$$ language plpgsql security definer set search_path = '';

-- 4. LOCK DOWN public.news_articles
drop policy if exists "Anyone can read news articles" on public.news_articles;
drop policy if exists "Anyone can submit a news article pending approval" on public.news_articles;
drop policy if exists "Anyone can update news articles" on public.news_articles;
drop policy if exists "Anyone can delete news articles" on public.news_articles;
drop policy if exists "Public can read published news articles" on public.news_articles;
drop policy if exists "Captains and admins can read all news articles" on public.news_articles;
drop policy if exists "Authenticated members can submit pending news articles" on public.news_articles;
drop policy if exists "Captains and admins can update news articles" on public.news_articles;
drop policy if exists "Admins can delete news articles" on public.news_articles;

create policy "Public can read published news articles"
  on public.news_articles for select
  using (status = 'published');

create policy "Captains and admins can read all news articles"
  on public.news_articles for select
  to authenticated
  using (public.is_captain_or_admin());

create policy "Authenticated members can submit pending news articles"
  on public.news_articles for insert
  to authenticated
  with check (
    char_length(coalesce(image_url, '')) <= 300000
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.approved = true)
    and (
      public.is_captain_or_admin()
      or (
        status = 'pending'
        and lower(coalesce(nullif(trim(author_email), ''), auth.jwt()->>'email'))
            = lower(auth.jwt()->>'email')
      )
    )
  );

create policy "Captains and admins can update news articles"
  on public.news_articles for update
  to authenticated
  using (public.is_captain_or_admin())
  with check (public.is_captain_or_admin());

create policy "Admins can delete news articles"
  on public.news_articles for delete
  to authenticated
  using (public.is_admin());

-- 5. GUARD fantasy_teams POINTS (H1)
create or replace function public.guard_fantasy_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() and (
       (tg_op = 'INSERT' and (new.total_points <> 0 or new.gameweek_points <> 0))
    or (tg_op = 'UPDATE' and (
          new.total_points is distinct from old.total_points
       or new.gameweek_points is distinct from old.gameweek_points))
  ) then
    raise exception 'Only admins can change fantasy points';
  end if;
  return new;
end $$;

drop trigger if exists fantasy_teams_guard on public.fantasy_teams;
create trigger fantasy_teams_guard
  before insert or update on public.fantasy_teams
  for each row execute function public.guard_fantasy_points();

-- 6. REVOKE EXCESS ANON GRANTS & HIDE author_email/submitted_by FROM ANON (M2, M3)
revoke all on all tables in schema public from anon;
grant select (id, heading, team, opposition, match_date, season, venue, result, scores_summary, commentary, author_name, status, approved_by, approved_at, created_at, updated_at)
  on public.match_reports to anon;
grant select (id, heading, subheading, category, article_date, author_name, image_url, image_caption, content, status, approved_by, approved_at, created_at, updated_at)
  on public.news_articles to anon;
grant select on public.fantasy_teams, public.fantasy_gameweeks to anon;
alter default privileges in schema public revoke all on tables from anon;

-- 7. APPROVAL & IDENTITY GUARDS (#2, #7)
create or replace function public.is_approved()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and approved = true);
$$;

drop policy if exists "Availability is viewable by authenticated users" on public.player_availability;
drop policy if exists "Own availability or captain/admin" on public.player_availability;
create policy "Own availability or captain/admin" on public.player_availability
  for select to authenticated
  using (public.is_captain_or_admin() or auth.uid() = user_id);

drop policy if exists "Approved accounts only" on public.player_availability;
create policy "Approved accounts only" on public.player_availability
  as restrictive for all to authenticated
  using (public.is_approved()) with check (public.is_approved());

drop policy if exists "Approved to insert" on public.fantasy_teams;
create policy "Approved to insert" on public.fantasy_teams
  as restrictive for insert to authenticated with check (public.is_approved());
drop policy if exists "Approved to update" on public.fantasy_teams;
create policy "Approved to update" on public.fantasy_teams
  as restrictive for update to authenticated
  using (public.is_approved()) with check (public.is_approved());

create or replace function public.guard_profile_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.email := auth.jwt()->>'email';
    elsif new.email is distinct from old.email
       or new.full_name is distinct from old.full_name then
      raise exception 'Ask a club admin to change your name or email';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_identity_guard on public.profiles;
create trigger profiles_identity_guard before insert or update on public.profiles
  for each row execute function public.guard_profile_identity();

-- ====================================================================
-- PROTECT PRIMARY OWNER ADMIN ACCOUNT FROM ROLE CHANGE OR DELETION
-- ====================================================================
create or replace function public.protect_primary_owner_profile()
returns trigger
language plpgsql
security definer
as $$
declare
  protected_emails text[] := array['nickherbert72@gmail.com', 'the.architect@owcc.co.uk', 'the.architect@owfc.co.uk'];
begin
  if lower(coalesce(old.email, '')) = any(protected_emails) then
    if tg_op = 'DELETE' then
      raise exception 'Primary owner admin account cannot be deleted.';
    end if;
    if new.role is distinct from 'admin' or new.approved is distinct from true then
      raise exception 'Primary owner admin role and approval status cannot be changed.';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_protect_primary_owner on public.profiles;
create trigger trg_protect_primary_owner
  before update or delete on public.profiles
  for each row execute function public.protect_primary_owner_profile();

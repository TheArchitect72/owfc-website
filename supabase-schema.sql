-- ====================================================================
-- OLD WILSONIANS' CRICKET CLUB (OWCC)
-- Supabase Database Schema: Profiles, Availability & Fantasy League
-- ====================================================================

-- 1. EXTENSIONS
create extension if not exists "uuid-ossp";

-- 2. ENUMS & TYPES
do $$ begin
  create type user_role as enum ('player', 'social', 'captain', 'admin');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type availability_status as enum ('available', 'unavailable', 'maybe');
exception
  when duplicate_object then null;
end $$;

-- 3. PROFILES TABLE (Linked 1-to-1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role user_role not null default 'player',
  primary_team text not null default '4th XI',
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Index for speedy lookups
create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_team on public.profiles(primary_team);

-- 4. PLAYER AVAILABILITY TABLE
create table if not exists public.player_availability (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  match_id text not null,
  match_date text not null,
  status availability_status not null default 'maybe',
  note text default '',
  assigned_team text,
  updated_at timestamptz not null default now(),
  constraint unique_user_match unique (user_id, match_id)
);

create index if not exists idx_avail_user on public.player_availability(user_id);
create index if not exists idx_avail_match on public.player_availability(match_id);
create index if not exists idx_avail_date on public.player_availability(match_date);

-- 5. FANTASY TEAMS TABLE (One team per registered user)
create table if not exists public.fantasy_teams (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade unique,
  team_name text not null,
  manager_name text not null,
  captain_id text not null,
  vice_captain_id text,
  players jsonb not null default '[]'::jsonb,
  total_points integer not null default 0,
  gameweek_points integer not null default 0,
  transfers_remaining integer not null default 2,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_fantasy_points on public.fantasy_teams(total_points desc);

-- 6. FANTASY GAMEWEEKS TABLE (Manages deadlines & active rounds)
create table if not exists public.fantasy_gameweeks (
  id integer primary key,
  title text not null,
  deadline timestamptz not null,
  is_locked boolean not null default false,
  is_completed boolean not null default false
);

-- 7. HELPER SECURITY FUNCTIONS FOR ROW-LEVEL SECURITY (RLS)
create or replace function public.is_admin()
returns boolean as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
end;
$$ language plpgsql security definer set search_path = '';

create or replace function public.is_captain_or_admin()
returns boolean as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('captain', 'admin')
  );
end;
$$ language plpgsql security definer set search_path = '';

-- 8. ENABLE ROW-LEVEL SECURITY (RLS)
alter table public.profiles enable row level security;
alter table public.player_availability enable row level security;
alter table public.fantasy_teams enable row level security;
alter table public.fantasy_gameweeks enable row level security;

-- ====================================================================
-- 9. ROW-LEVEL SECURITY POLICIES
-- ====================================================================

-- PROFILES POLICIES
-- Only profile owner, captains, or admins can view member emails/phones
drop policy if exists "Profiles are viewable by authenticated users" on public.profiles;
drop policy if exists "Users can view own profile or captains/admins can view all" on public.profiles;
create policy "Users can view own profile or captains/admins can view all"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_captain_or_admin());

-- Allow authenticated users to insert only their own player profile
drop policy if exists "Allow inserts to profiles" on public.profiles;
create policy "Users can insert own player profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id and role = 'player');

-- Users can update their own profile without changing role; Admin can update anyone
drop policy if exists "Users can update own profile or admin can update any" on public.profiles;
create policy "Users can update own profile without changing role"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (
    public.is_admin()
    or (
      auth.uid() = id
      and role = (select p.role from public.profiles p where p.id = auth.uid())
    )
  );

-- Admin can delete profiles
create policy "Admin can delete profiles"
  on public.profiles for delete
  to authenticated
  using (public.is_admin());

-- PLAYER AVAILABILITY POLICIES
-- All members can view the squad availability schedule
create policy "Availability is viewable by authenticated users"
  on public.player_availability for select
  to authenticated
  using (true);

-- A player can only INSERT/UPDATE their OWN availability; Admin can override any
create policy "Users can insert own availability or admin can insert any"
  on public.player_availability for insert
  to authenticated
  with check (auth.uid() = user_id or public.is_admin());

create policy "Users can update own availability or admin can update any"
  on public.player_availability for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Users can delete own availability or admin can delete any"
  on public.player_availability for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- FANTASY TEAMS POLICIES
-- The running league table and team rosters are viewable by all visitors and members (public read)
create policy "Fantasy leaderboard is viewable by anyone"
  on public.fantasy_teams for select
  using (true);

-- Each user can only create their OWN fantasy team (enforced by auth.uid() = user_id and UNIQUE constraint)
create policy "Users can insert only their own fantasy team"
  on public.fantasy_teams for insert
  to authenticated
  with check (auth.uid() = user_id);

-- A user can only edit their own team; Admin can update points and manage all teams
create policy "Users can update own fantasy team or admin can update any"
  on public.fantasy_teams for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Users can delete own fantasy team or admin can delete any"
  on public.fantasy_teams for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- FANTASY GAMEWEEKS POLICIES
create policy "Gameweeks viewable by authenticated users"
  on public.fantasy_gameweeks for select
  to authenticated
  using (true);

create policy "Only admin can manage gameweeks"
  on public.fantasy_gameweeks for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ====================================================================
-- 10. AUTOMATIC PROFILE CREATION TRIGGER ON SIGNUP
-- ====================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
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
    'nick.herbert@owfc.co.uk',
    'nickherbert72@gmail.com',
    'the.architect@owfc.co.uk',
    'the_architect@owfc.co.uk'
  ) then
    v_role := 'admin';
  elsif v_meta_role = 'social' or lower(v_team) like '%social%' or lower(v_team) like '%non-playing%' then
    v_role := 'social';
  else
    v_role := 'player';
  end if;

  insert into public.profiles (id, email, full_name, role, primary_team)
  values (new.id, new.email, v_name, v_role::public.user_role, v_team)
  on conflict (id) do update
  set email = excluded.email,
      full_name = coalesce(excluded.full_name, profiles.full_name);

  return new;
exception
  when others then
    -- Never crash auth.users signup transaction if profile insert fails
    return new;
end;
$$;

-- Trigger execution on auth.users
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Ensure schema permissions (anon gets column-scoped read-only on public tables, never author_email)
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all on all tables in schema public to postgres, authenticated, service_role;
revoke all on all tables in schema public from anon;
grant select on public.fantasy_teams, public.fantasy_gameweeks to anon;
alter default privileges in schema public revoke all on tables from anon;
grant all on all sequences in schema public to postgres, authenticated, service_role;
grant all on all routines in schema public to postgres, authenticated, service_role;

-- ====================================================================
-- 11. INITIAL SEED DATA FOR FANTASY LEAGUE & GAMEWEEKS
-- ====================================================================
insert into public.fantasy_gameweeks (id, title, deadline, is_locked, is_completed)
values 
  (18, 'Gameweek 18 (Season Finale)', now() + interval '7 days', false, false)
on conflict (id) do nothing;

-- ====================================================================
-- 12. MATCH REPORTS & ARCHIVE (Submissions & Approval Workflow)
-- ====================================================================
create table if not exists public.match_reports (
  id uuid primary key default gen_random_uuid(),
  heading text not null,
  team text not null default '1st XI',
  opposition text not null default '',
  match_date date not null,
  season integer not null,
  venue text not null default 'Hayes Hill',
  outcome text not null default 'win', -- 'win', 'lose', 'draw'
  result text not null,
  scores_summary text default '',
  commentary text not null,
  author_name text not null,
  author_email text default '',
  status text not null default 'pending', -- 'pending', 'published', 'rejected'
  submitted_by text,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure column exists if table was already created
alter table public.match_reports add column if not exists outcome text default 'win';

-- Indexes for speedy retrieval and filtering
create index if not exists idx_match_reports_status on public.match_reports(status);
create index if not exists idx_match_reports_season on public.match_reports(season desc);
create index if not exists idx_match_reports_date on public.match_reports(match_date desc);
create index if not exists idx_match_reports_team on public.match_reports(team);

-- Enable RLS
alter table public.match_reports enable row level security;

-- Drop any prior policies if re-running
drop policy if exists "Public can read published match reports" on public.match_reports;
drop policy if exists "Anyone can submit a match report pending approval" on public.match_reports;
drop policy if exists "Admins can view all match reports" on public.match_reports;
drop policy if exists "Admins can update match reports" on public.match_reports;
drop policy if exists "Admins can delete match reports" on public.match_reports;
drop policy if exists "Anyone can read match reports" on public.match_reports;
drop policy if exists "Anyone can update match reports" on public.match_reports;
drop policy if exists "Anyone can delete match reports" on public.match_reports;

drop policy if exists "Public can read published match reports" on public.match_reports;
drop policy if exists "Captains and admins can read all match reports" on public.match_reports;
drop policy if exists "Authenticated members can submit pending match reports" on public.match_reports;
drop policy if exists "Captains and admins can update match reports" on public.match_reports;
drop policy if exists "Admins can delete match reports" on public.match_reports;

-- RLS Policies:
-- 1. Public can ONLY read published match reports (never __owcc_* config/PII rows)
create policy "Public can read published match reports"
  on public.match_reports for select
  using (status = 'published' and heading not like '\_\_owcc\_%' escape '\');

-- 2. Captains & admins can read pending/rejected match reports (never __owcc_* rows)
create policy "Captains and admins can read all match reports"
  on public.match_reports for select
  to authenticated
  using (public.is_captain_or_admin() and heading not like '\_\_owcc\_%' escape '\');

-- 3. Authenticated members can submit pending match reports (never __owcc_* rows)
create policy "Authenticated members can submit pending match reports"
  on public.match_reports for insert
  to authenticated
  with check (
    heading not like '\_\_owcc\_%' escape '\'
    and (status = 'pending' or public.is_captain_or_admin())
  );

-- 4. Only captains and admins can update match reports
create policy "Captains and admins can update match reports"
  on public.match_reports for update
  to authenticated
  using (public.is_captain_or_admin() and heading not like '\_\_owcc\_%' escape '\')
  with check (public.is_captain_or_admin() and heading not like '\_\_owcc\_%' escape '\');

-- 5. Only admins can delete match reports
create policy "Admins can delete match reports"
  on public.match_reports for delete
  to authenticated
  using (public.is_admin() and heading not like '\_\_owcc\_%' escape '\');

-- Seed initial lead match reports
insert into public.match_reports (
  heading,
  team,
  opposition,
  match_date,
  season,
  venue,
  result,
  scores_summary,
  commentary,
  author_name,
  status,
  created_at
) values 
(
  'Golding & Soper Star as Wilsonians Secure Crucial 38-Run Victory',
  '1st XI',
  'Bromley Common CC',
  '2026-10-28',
  2026,
  'Hayes Hill',
  'Old Wilsonians won by 38 runs',
  'OWCC 224-7 (50 ov) | Bromley Common 186 all out (44.2 ov)',
  'Winning the toss on a crisp Saturday at Hayes Hill, 1st XI skipper Dan Simpson had no hesitation in electing to bat on a pitch that Alan Wright had prepared to pristine standard despite recent wet weather. Matt Golding set the tone from the opening over, striking boundaries through extra-cover and backward point with crisp authority. Partnered by Dan Lawrence (48 off 62 balls), the duo compiled a commanding 112-run opening stand that blunted the visitors new-ball attack. A late flurry of aggressive strokes from Michael Mitchell (24*) steered the Wilsonians past 220, setting an intimidating chase of 4.5 runs per over. In reply, Bromley Common began aggressively before Simpson broke the opening partnership in the 8th over, inducing a faint edge caught cleanly by wicketkeeper Nick Herbert. Enter Dave Soper: bowling with deceptive flight from the Pavilion End, Soper ripped through the middle order, taking four wickets in an unplayable 18-ball burst. The final wicket fell with 34 balls to spare, sparking jubilant celebrations and moving OWCC up to 3rd in the division.',
  'Dan Simpson (1st XI Captain)',
  'published',
  now()
),
(
  '2nd XI Clinch Vital 4-Wicket Win to Maintain Promotion Push',
  '2nd XI',
  'Catford and Cyphers CC',
  '2026-09-12',
  2026,
  'Hawes Down',
  'Old Wilsonians 2nd XI won by 4 wickets',
  'Catford & Cyphers 198 all out (47 ov) | OWCC 2nd XI 201-6 (45.3 ov)',
  'A disciplined bowling display followed by an unbeaten half-century from Alex Forbes guided the 2nd XI to a tense 4-wicket victory over Catford & Cyphers at Hawes Down. Needing 199 to win in 50 overs, early wickets caused tension before Forbes held his nerve alongside the lower order to hit the winning runs in the 46th over.',
  'Club Press Secretary',
  'published',
  now() - interval '45 days'
)
on conflict do nothing;

-- ====================================================================
-- 13. NEWS ARTICLES (Submissions & Approval Workflow)
-- ====================================================================
create table if not exists public.news_articles (
  id uuid primary key default gen_random_uuid(),
  heading text not null,
  subheading text default '',
  category text not null default 'general', -- 'general', 'colts', 'social', 'grounds', 'clubhouse'
  article_date date not null default current_date,
  author_name text not null,
  author_email text default '',
  content text not null,
  image_url text default '',
  image_caption text default '',
  status text not null default 'pending', -- 'pending', 'published', 'rejected'
  submitted_by text,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for speedy retrieval
create index if not exists idx_news_articles_status on public.news_articles(status);
create index if not exists idx_news_articles_date on public.news_articles(article_date desc);
create index if not exists idx_news_articles_category on public.news_articles(category);

-- Enable RLS
alter table public.news_articles enable row level security;

-- Drop prior policies if re-running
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
  with check (status = 'pending' or public.is_captain_or_admin());

create policy "Captains and admins can update news articles"
  on public.news_articles for update
  to authenticated
  using (public.is_captain_or_admin())
  with check (public.is_captain_or_admin());

create policy "Admins can delete news articles"
  on public.news_articles for delete
  to authenticated
  using (public.is_admin());

grant all on public.match_reports, public.news_articles to postgres, authenticated, service_role;
grant select (id, heading, team, opposition, match_date, season, venue, result, scores_summary, commentary, author_name, status, approved_by, approved_at, created_at, updated_at)
  on public.match_reports to anon;
grant select (id, heading, subheading, category, article_date, author_name, image_url, image_caption, content, status, approved_by, approved_at, created_at, updated_at)
  on public.news_articles to anon;


# OWFC Supabase Authentication & Database Setup Guide

This guide walks you through connecting Old Wilsonians Football Club to your free **Supabase** backend to secure:
1. **Individual Player Availability** (Players can only edit their own dates; you have master admin override).
2. **Individual Fantasy Teams** (Each player creates and edits only their own XI).
3. **Running Club Fantasy Leaderboard** (Visible to all members with weekly rankings).
4. **Overall Admin Control** (Nick Herbert / Club Admin has full management privileges).

---

## Step 1: Create a Free Supabase Project (2 Minutes)

1. Go to [supabase.com](https://supabase.com) and click **Start your project** (or sign in with GitHub/Google/Email).
2. Click **New Project**.
3. Fill in:
   - **Name**: `owcc-portal` (or `Old Wilsonians FC`)
   - **Database Password**: Choose a strong password and save it in a password manager.
   - **Region**: `London (eu-west-2)` (closest to Kent & London).
   - **Pricing Plan**: **Free** (includes 50,000 active monthly users, 500MB database, 5GB bandwidth).
4. Click **Create new project** and wait ~1 minute for deployment.

---

## Step 2: Run the SQL Schema in Supabase

1. In your Supabase dashboard, click the **SQL Editor** tab in the left sidebar (icon looks like `>_`).
2. Click **New Query**.
3. Open [`supabase-schema.sql`](file:///Users/nickherbert/Documents/Antigravity/owcc-website/supabase-schema.sql) in this repository, copy all the SQL text, and paste it into the editor.
4. Click **Run** (or press `Ctrl+Enter` / `Cmd+Enter`).
5. You will see:
   ```
   Success. No rows returned.
   ```
   This automatically creates:
   - `profiles` table with automatic signup triggers.
   - `player_availability` table with Row-Level Security (RLS).
   - `fantasy_teams` table with Row-Level Security (RLS).
   - `fantasy_gameweeks` table.
   - Security functions: `is_admin()` and `is_captain_or_admin()`.

---

## Step 3: Get Your API Keys & Connect the Website

1. In Supabase, go to **Project Settings** (gear icon at the bottom left) -> **API** (or **API Keys**).
2. Copy two values:
   - **Project URL** (e.g. `https://abcdefghijkl.supabase.co`)
   - **Publishable Key** (starts with `sb_publishable_...` or legacy `anon` public key `eyJ...`).
   > **Note on Keys**: Supabase offers two keys:
   > - **`publishable`**: This is the one you need. It is safe for web browsers and strictly adheres to the Row-Level Security (RLS) rules we defined.
   > - **`secret`**: Never use this in the website frontend. It bypasses security rules and is strictly for private server backends.
3. On the OWFC website:
   - Click the **⚙️ DB** (or Settings) button in the top bar of `availability.html` or `fantasy.html`.
   - Paste your **Project URL** and **Publishable Key**, then click **Save & Connect**.
   *(Alternatively, you can edit `owcc-website/supabase-client.js` and paste them directly into `DEFAULT_CONFIG`)*.

---

## Step 4: Set Up Your Master Admin Account

1. Go to `availability.html` or `fantasy.html` on your test site.
2. In the Login modal, click **Sign Up** (or enter your email and password).
3. Register with your name (e.g. **Nick Herbert**) and email.
4. Because the trigger looks for your name/admin, you are automatically set to `admin`.
5. To explicitly ensure your account has full Admin rights, go to the Supabase **SQL Editor** and run:
   ```sql
   UPDATE public.profiles
   SET role = 'admin'
   WHERE email = 'your-email@example.com';
   ```

---

## How Access Control is Enforced

- **Regular Players**:
  - In `availability.html`, players can only toggle their own dates. Other squad members' rows are displayed as view-only.
  - In `fantasy.html`, each user can only build and transfer players in their own XI (`auth.uid() = user_id`).
- **Running Leaderboard**:
  - All teams are automatically queried and sorted by `total_points DESC` in the Leaderboard tab.
- **Your Admin Account**:
  - Has an **👑 Admin Master Mode Active** badge.
  - Can override any player's availability directly on the matrix.
  - Can adjust fantasy points or lock deadlines before Saturday matches.

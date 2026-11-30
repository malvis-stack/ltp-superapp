# LTP Factory Superapp

The real app that replaces LaundryTrack Pro. The prototype (`../prototype/index.html`) is the agreed design; this folder is the working app built from it.

- **Phones and laptops:** one web app. Staff add it to their home screen; admin opens the same address on a laptop. Everyone sees the same data live.
- **Data and photos:** Supabase, Singapore region.
- **Website:** Cloudflare Pages, deployed from a private GitHub repo.
- **Login:** tap your name, key your 4-digit PIN. 5 wrong PINs lock that name for 15 minutes. Everyone picks their own PIN at first login.

## Folder

| Path | What it is |
|---|---|
| `supabase/001_schema.sql` | All the tables: staff, setup, daily entries, DOs, SKU counts, stock, photos, manuals, schedules |
| `supabase/002_security.sql` | Who can see and change what (Staff 1 · Supervisor 2 · Manager 3 · Superadmin 4), plus the private photo store |
| `supabase/003_seed.sql` | Starting setup copied from the prototype: clients, outlets, departments, lists, stock items, manuals |
| `supabase/004_pin_login.sql` | Name + PIN login, lockout, change-my-PIN |
| `supabase/005_amendments.sql` | Staff fix their own entries directly; every fix is marked amended (who, when, how many times) and the before/after copy is kept |
| `supabase/006_grants.sql`, `007_service_grants.sql` | Table access for signed-in users and for the server functions (new Supabase projects start locked) |
| `supabase/008_fix_amend_trigger.sql`, `009_fix_text.sql`, `reset_logins.sql`, `check_setup.sql` | One-off fixes and checks from the first setup (already applied to the live project) |
| `supabase/functions/staff-admin/` | Adds people, resets PINs, changes roles (needs the server key, so it runs on Supabase) |
| `supabase/seed-data.json`, `staff-start.json`, `make_seed.py` | Source for the seed file and the first staff list |
| `web/` | The app itself (plain HTML/JS, no build step) |

## One-time setup (Malvis)

### 1. Supabase project
1. Go to **supabase.com** → **Start your project** → sign in with your tinylaundries.com Google account.
2. **New project**: name `ltp-factory`, region **Southeast Asia (Singapore)**, Free plan. Make a strong database password and keep it in your password manager. (You won't type it into the app.)
3. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Only the app's staff-admin function creates logins.

### 2. Database
In **SQL Editor → New query**, paste and **Run** each file in order:
`001_schema.sql` → `002_security.sql` → `003_seed.sql` → `004_pin_login.sql` → `005_amendments.sql` → `006_grants.sql` → `007_service_grants.sql`.
Each should end with "Success. No rows returned".

### 3. Staff-admin function
**Edge Functions → Deploy a new function → Via editor**, name it `staff-admin`, paste `supabase/functions/staff-admin/index.ts`, and press **Deploy**.

### 4. Send Claude two values
From **Project Settings → API**: the **Project URL** and the **anon public** key.
Both are meant to sit in the app's web page, so they're safe to paste in chat.
**Never** share the `service_role` key or the database password.

### 5. Later: GitHub and Cloudflare
- **GitHub:** create a free account (or an organisation for Tiny Laundries) and an empty **private** repository called `ltp-superapp`.
- **Cloudflare:** create a free account. Pages will connect to the GitHub repo and publish the `web/` folder.

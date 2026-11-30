-- LTP Factory Superapp — database
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste this whole file → Run.
-- Safe to re-run: everything uses "if not exists" / "or replace".

-- ───────────────────────── roles ─────────────────────────
do $$ begin
  create type staff_role as enum ('Staff','Supervisor','Manager','Superadmin');
exception when duplicate_object then null; end $$;

-- ───────────────────────── people ─────────────────────────
-- One row per person. id = their Supabase login (auth.users.id), created by the staff-admin function.
create table if not exists staff (
  id           uuid primary key references auth.users(id) on delete cascade,
  name         text not null unique,
  role         staff_role not null default 'Staff',
  active       boolean not null default true,
  roster       boolean not null default false,          -- may open the Roster builder
  left_at      date,
  created_at   timestamptz not null default now()
);

-- PIN check data. Never readable by the app; only the pin-login / staff-admin functions (service role) touch it.
create table if not exists staff_secret (
  staff_id     uuid primary key references staff(id) on delete cascade,
  pin_hash     text not null,                            -- bcrypt of the 4-digit PIN
  login_pw     text not null,                            -- long random password for the Supabase login
  fails        int  not null default 0,
  locked_until timestamptz
);

-- ───────────────────────── setup (edited in Settings) ─────────────────────────
create table if not exists app_config (          -- lorries, washers, dryers, lists, priority list, dryer minutes…
  key        text primary key,
  value      jsonb not null,
  updated_by uuid references staff(id),
  updated_at timestamptz not null default now()
);
create table if not exists clients (
  key        text primary key,                   -- FITNESSFIRST, COLIWOO…
  name       text not null,
  type       text not null default 'B',          -- A = driver signed copy, B = SKU count
  bags       boolean not null default false,     -- bags only (Clarins)
  sku        boolean not null default false,
  stain      boolean not null default false,
  tc         boolean not null default false,
  sessions   jsonb not null default '[]',
  folder     text,
  outlets    jsonb not null default '[]',
  items      jsonb not null default '[]',
  extra      jsonb not null default '{}',        -- detail items, table-cloth sizes, group…
  sort       int not null default 0,
  active     boolean not null default true
);
create table if not exists departments (
  id    text primary key,                        -- imp, sor, was, dry…
  name  text not null,
  log   text,
  secs  jsonb not null default '[]',             -- checklists, timed slots
  sort  int not null default 0
);
create table if not exists stock_items (
  code text primary key,
  name text not null,
  grp  text not null,
  uom  text default '',
  min  numeric not null default 0,
  sort int not null default 0,
  active boolean not null default true
);
create table if not exists manuals (
  code       text primary key,
  doc        jsonb not null,                     -- title, tmy, dept, steps, table, pictures…
  sort       int not null default 0,
  edited_by  uuid references staff(id),
  edited_at  timestamptz
);
create table if not exists i18n (                -- Burmese wording overrides from Settings → Language
  en text primary key,
  my text not null
);

-- ───────────────────────── daily work ─────────────────────────
create table if not exists entries (             -- import, sorting, wash, dry, attires, packing, gas… one row per save
  id            uuid primary key default gen_random_uuid(),
  dept          text not null,
  work_date     date not null default (now() at time zone 'Asia/Singapore')::date,
  delivery_date date,                            -- packing/export: the date it reaches Singapore
  session       text default '',
  outlet        text,
  data          jsonb not null default '{}',
  photo_ids     uuid[] not null default '{}',
  by            uuid not null references staff(id) default auth.uid(),
  created_at    timestamptz not null default now(),
  void          boolean not null default false
);
create index if not exists entries_day on entries(work_date, dept);
create index if not exists entries_dd  on entries(delivery_date, dept);

create table if not exists checks (              -- pre/end-of-shift ticks and timed slots (backwash, water level…)
  id         uuid primary key default gen_random_uuid(),
  work_date  date not null,
  dept       text not null,
  section    text not null,
  item       text not null,                      -- the check text or the slot time
  value      jsonb,
  photo_ids  uuid[] not null default '{}',
  by         uuid not null references staff(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (work_date, dept, section, item)
);
create table if not exists dryer_loads (
  id         uuid primary key default gen_random_uuid(),
  dryer      text not null,
  items      jsonb not null default '[]',
  session    text default '',
  started_at timestamptz not null default now(),
  due_at     timestamptz,
  done_at    timestamptz,
  by         uuid not null references staff(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists exports (
  id         uuid primary key default gen_random_uuid(),
  lorry      text not null,
  delivery_date date not null,
  items      jsonb not null,                     -- [{o:'MBS', s:''}, {o:'WG', s:'AM'}]
  by         uuid not null references staff(id) default auth.uid(),
  created_at timestamptz not null default now(),
  void       boolean not null default false
);

-- ───────────────────────── DOs, SKU counts, stock ─────────────────────────
create table if not exists dos (
  id         uuid primary key default gen_random_uuid(),
  client     text not null references clients(key),
  outlet     text not null,
  do_date    date not null,
  session    text default '',
  file_name  text not null,                      -- named exactly like LaundryTrack DO Upload today
  replacement boolean not null default false,  -- an amended DO photo that replaces an earlier upload (AMENDED_ file name)
  replaced   boolean not null default false,  -- this DO was replaced by a later replacement
  photo_id   uuid,
  state      text not null default 'reading',    -- reading | read | failed
  conf       numeric default 0,
  do_no      text default '',
  ocr        jsonb not null default '{}',        -- item → qty (bags-only clients: Bags picked up / delivered)
  torn       jsonb not null default '{}',
  driver     jsonb,                              -- type A: driver signed copy
  drive_status text not null default 'pending',  -- pending | saved | failed
  by         uuid not null references staff(id) default auth.uid(),
  created_at timestamptz not null default now(),
  void       boolean not null default false
);
create index if not exists dos_day on dos(do_date, client);
create table if not exists do_resolutions (
  do_id uuid primary key references dos(id) on delete cascade,
  note  text not null,
  by    uuid not null references staff(id) default auth.uid(),
  at    timestamptz not null default now()
);
create table if not exists sku_counts (
  id         uuid primary key default gen_random_uuid(),
  client     text not null references clients(key),
  outlet     text not null,
  count_date date not null,                      -- delivery date
  qty        jsonb not null default '{}',        -- item → {c: clean, s: stain/torn}
  tc         jsonb,                              -- table cloth sizes
  by         uuid not null references staff(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (client, outlet, count_date)
);
create table if not exists stock_counts (
  count_date date primary key,
  vals       jsonb not null,                     -- code → qty
  by         uuid not null references staff(id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- ───────────────────────── photos ─────────────────────────
-- The image itself lives in Storage bucket "photos" at path = id.jpg; this row is its label.
create table if not exists photos (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,                     -- task | packing | do | manual | schedule
  dept        text,
  label       text,                              -- client · outlet, or department
  what        text,
  sub         text,
  photo_date  date not null,                     -- work/delivery date it belongs to
  taken_at    text,
  by          uuid references staff(id) default auth.uid(),
  created_at  timestamptz not null default now(),
  drive_path  text,
  drive_status text not null default 'pending',
  cleared     boolean not null default false      -- task/packing photos cleared after 14+ days; DO photos never
);
create index if not exists photos_day on photos(photo_date, kind);
create table if not exists purge_log (
  id uuid primary key default gen_random_uuid(),
  block text not null,
  months text,
  what text,
  removed int not null default 0,
  by uuid references staff(id) default auth.uid(),
  at timestamptz not null default now()
);

-- ───────────────────────── schedules ─────────────────────────
create table if not exists work_schedules (
  week       date not null,                      -- the Monday
  team       text not null,                      -- factory | logistics
  groups     jsonb not null,                     -- [{g:'WASHER & FOLDING', rows:[[name, mon…sun]]}]
  src        text,                               -- Roster builder | Excel | CSV | Photo
  photo_id   uuid,
  by         uuid references staff(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (week, team)
);
create table if not exists roster_setup (        -- the Roster builder's own setup (staff, rules, shifts…)
  id         int primary key default 1 check (id = 1),
  data       jsonb not null,
  version    int not null default 1,
  updated_by uuid references staff(id),
  updated_at timestamptz not null default now()
);


-- ═════════ 001_schema.sql ═════════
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

-- ═════════ 002_security.sql ═════════
-- LTP Factory Superapp — who can see and change what (Row Level Security)
-- Run after 001_schema.sql. Safe to re-run.
-- Levels: Staff 1 · Supervisor 2 · Manager 3 · Superadmin 4

create or replace function my_level() returns int
language sql stable security definer set search_path = public as $$
  select case role when 'Staff' then 1 when 'Supervisor' then 2 when 'Manager' then 3 when 'Superadmin' then 4 end
  from staff where id = auth.uid() and active
$$;
create or replace function is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from staff where id = auth.uid()), false)
$$;
create or replace function can_roster() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (roster or role = 'Superadmin') from staff where id = auth.uid()), false)
$$;

-- Names for the login screen (tap your name, then key your PIN). Only id + name of active staff.
create or replace function login_names() returns table(id uuid, name text)
language sql stable security definer set search_path = public as $$
  select id, name from staff where active order by name
$$;
grant execute on function login_names() to anon, authenticated;

-- turn RLS on everywhere
do $$ declare t text; begin
  foreach t in array array['staff','staff_secret','app_config','clients','departments','stock_items','manuals','i18n',
    'entries','checks','dryer_loads','exports','dos','do_resolutions','sku_counts','stock_counts','photos','purge_log',
    'work_schedules','roster_setup'] loop
    execute format('alter table %I enable row level security', t);
  end loop; end $$;

-- helper to (re)create a policy
create or replace function _pol(tbl text, nm text, cmd text, using_ text, check_ text default null) returns void
language plpgsql as $$ begin
  execute format('drop policy if exists %I on %I', nm, tbl);
  if cmd = 'insert' then
    execute format('create policy %I on %I for insert to authenticated with check (%s)', nm, tbl, check_);
  elsif check_ is null then
    execute format('create policy %I on %I for %s to authenticated using (%s)', nm, tbl, cmd, using_);
  else
    execute format('create policy %I on %I for %s to authenticated using (%s) with check (%s)', nm, tbl, cmd, using_, check_);
  end if;
end $$;

-- staff: everyone signed in sees the list; changes go through the staff-admin function (service role)
select _pol('staff','read','select','is_active()');
-- staff_secret: no policies at all → nobody but the service role can read it

-- setup tables: everyone reads; who edits depends on the table (matches Settings tabs in the prototype)
select _pol('app_config','read','select','is_active()');
select _pol('app_config','write','all','my_level() >= 3','my_level() >= 3');
select _pol('clients','read','select','is_active()');
select _pol('clients','write','all','my_level() >= 3','my_level() >= 3');
select _pol('departments','read','select','is_active()');
select _pol('departments','write','all','my_level() >= 2','my_level() >= 2');
select _pol('stock_items','read','select','is_active()');
select _pol('stock_items','write','all','my_level() >= 2','my_level() >= 2');
select _pol('manuals','read','select','is_active()');
select _pol('manuals','write','all','my_level() >= 2','my_level() >= 2');
select _pol('i18n','read','select','is_active()');
select _pol('i18n','write','all','my_level() >= 3','my_level() >= 3');

-- daily records: everyone reads and adds their own; fixing someone else's row needs Supervisor+
do $$ declare t text; begin
  foreach t in array array['entries','checks','dryer_loads','exports','dos','sku_counts','stock_counts','photos'] loop
    perform _pol(t,'read','select','is_active()');
    perform _pol(t,'add','insert',null,'is_active() and by = auth.uid()');
    perform _pol(t,'fix','update','by = auth.uid() or my_level() >= 2','is_active()');
    perform _pol(t,'remove','delete','my_level() >= 3');
  end loop; end $$;

select _pol('do_resolutions','read','select','is_active()');
select _pol('do_resolutions','write','all','my_level() >= 2','my_level() >= 2');
select _pol('purge_log','read','select','my_level() >= 2');
select _pol('purge_log','add','insert',null,'my_level() >= 4');

select _pol('work_schedules','read','select','is_active()');
select _pol('work_schedules','write','all','my_level() >= 3 or can_roster()','my_level() >= 3 or can_roster()');
select _pol('roster_setup','read','select','can_roster()');
select _pol('roster_setup','write','all','can_roster()','can_roster()');

drop function _pol(text,text,text,text,text);

-- ───────────────────────── photo storage ─────────────────────────
insert into storage.buckets (id, name, public) values ('photos','photos', false) on conflict (id) do nothing;
drop policy if exists "photos read"   on storage.objects;
drop policy if exists "photos add"    on storage.objects;
drop policy if exists "photos remove" on storage.objects;
create policy "photos read"   on storage.objects for select to authenticated using (bucket_id = 'photos' and public.is_active());
create policy "photos add"    on storage.objects for insert to authenticated with check (bucket_id = 'photos' and public.is_active());
-- only the Superadmin's 2-weekly clean-up removes files, and never DO photos (checked again in the app and in photos.kind)
create policy "photos remove" on storage.objects for delete to authenticated using (bucket_id = 'photos' and public.my_level() >= 4);

-- ═════════ 003_seed.sql ═════════
-- LTP Factory Superapp — starting setup copied from the prototype. Run after 002_security.sql.
-- Re-running only fills in what is missing; it never overwrites changes made in the app.

insert into app_config(key,value) values ($t$lorries$t$,$j$["ADN", "VRA", "VRG", "JSG"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$importOutlets$t$,$j$["WG", "100AM", "MT", "PG", "AMK", "OGS", "ORQ", "CT", "MP", "FP", "BG", "TM", "PL", "J10", "MBS", "TCL", "SPD", "YDX", "AS", "SPORTSG JERSEY", "NACY", "NACF", "AST", "COLIWOO AS", "COLIWOO RV", "COLIWOO MR", "COLIWOO ORCHARD", "INGLE", "GWC", "EVOLVE ORCHARD", "EVOLVE RAFFLES", "EVOLVE STAR VISTA", "ORQ3", "MOUTAI", "ALMA HOUSE", "HMLET OWEN HOUSE", "HMLET CANTONMENT ROAD", "CLARINS ION"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$importFields$t$,$j$["BAGS", "TROLLEY"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$washers$t$,$j$["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10", "B1", "B2", "B3", "B4", "B5", "B6", "B7", "S1", "S2", "S3"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$dryers$t$,$j$["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$programs$t$,$j$["1", "2", "3", "11", "12", "13", "14", "15"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$washItems$t$,$j$["FF", "BT", "HT", "YOGA", "WG", "100AM", "MT", "PG", "AMK", "OGS", "ORQ", "CT", "MP", "FP", "BG", "TM", "PL", "J10", "TC", "NAPKIN", "CHEF TOP", "PANTS", "SPORTSG JERSEY", "NACY", "NACF", "AST", "COLIWOO AS", "BS", "PILLOW", "DC", "COLIWOO RV", "COLIWOO MR", "COLIWOO ORCHARD", "INGLE", "EVOLVE ORCHARD", "EVOLVE RAFFLES", "EVOLVE STAR VISTA", "ALMA", "SPORTSG TOWELS", "HMLET OWEN HOUSE", "HMLET CANTONMENT ROAD", "CLARINS ION"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$comboItems$t$,$j$["FF", "YOGA", "BT", "HT"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$drySessions$t$,$j$["AM", "PM"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$attOutlets$t$,$j$["WG", "100AM", "MT", "PG", "AMK", "OGS", "ORQ", "CT", "MP", "FP", "BG", "TM", "PL", "J10", "NDC", "JNDC", "SPORTSG JERSEY", "NACF", "AST", "MOUTAI"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$attSessions$t$,$j$["AM", "PM"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$packFields$t$,$j$["BT", "HT", "TOP", "BTM", "YOGA", "TROLLEY", "BAGS", "HANGERS"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$exportOutlets$t$,$j$["WG", "100AM", "MT", "PG", "AMK", "OGS", "ORQ", "CT", "MP", "FP", "BG", "TM", "PL", "J10", "NDC", "JNDC", "SPORTSG JERSEY", "NACY", "NACF", "AST", "COLIWOO AS", "MBS", "AS", "TCL", "SPD", "YDX", "COLIWOO RV", "COLIWOO MR", "COLIWOO ORCHARD", "INGLE", "GWC", "EVOLVE ORCHARD", "EVOLVE RAFFLES", "EVOLVE STAR VISTA", "MOUTAI", "ALMA HOUSE", "HMLET OWEN HOUSE", "HMLET CANTONMENT ROAD", "CLARINS ION"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$pack$t$,$j${"WG": ["BT", "HT", "TOP", "BTM", "YOGA"], "100AM": ["BT", "HT", "TOP", "BTM", "YOGA"], "MT": ["BT", "HT", "TOP", "BTM", "YOGA"], "PG": ["BT", "HT", "TOP", "BTM"], "AMK": ["BT", "HT", "TOP", "BTM"], "OGS": ["BT", "HT", "TOP", "BTM"], "ORQ": ["BT", "HT", "TOP", "BTM"], "CT": ["BT", "HT", "TOP", "BTM"], "MP": ["BT", "HT", "TOP", "BTM", "YOGA"], "FP": ["BT", "HT", "TOP", "BTM"], "BG": ["BT", "HT", "TOP", "BTM", "YOGA"], "TM": ["BT", "HT", "TOP", "BTM"], "PL": ["BT", "HT", "TOP", "BTM"], "J10": ["BT", "HT", "TOP", "BTM", "YOGA"], "NDC": ["BAGS"], "JNDC": ["BAGS"], "SPORTSG JERSEY": ["BAGS"], "NACY": ["TROLLEY", "BAGS"], "NACF": ["TROLLEY", "BAGS"], "AST": ["TROLLEY", "BAGS"], "COLIWOO AS": ["BAGS"], "MBS": ["BAGS", "HANGERS"], "AS": ["BAGS", "HANGERS"], "TCL": ["BAGS", "HANGERS"], "SPD": ["BAGS", "HANGERS"], "YDX": ["BAGS", "HANGERS"], "COLIWOO RV": ["BAGS"], "COLIWOO MR": ["BAGS"], "COLIWOO ORCHARD": ["BAGS"], "INGLE": ["BAGS"], "GWC": ["BAGS", "HANGERS"], "EVOLVE ORCHARD": ["BT"], "EVOLVE RAFFLES": ["BT"], "EVOLVE STAR VISTA": ["BT"], "MOUTAI": ["BAGS", "HANGERS"], "ALMA HOUSE": ["BAGS", "HANGERS"], "HMLET OWEN HOUSE": ["BAGS"], "HMLET CANTONMENT ROAD": ["BAGS"], "CLARINS ION": ["BAGS"]}$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$ffClient$t$,$j$"FITNESSFIRST"$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$thirdOutlets$t$,$j$["ORQ"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$packSessions$t$,$j$["AM", "PM"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$pumps$t$,$j$["A1", "A2", "B1", "B2"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$lpgFields$t$,$j$["In use", "Empty", "Full", "Used today"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$ocrThr$t$,$j$0.95$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$driveCopy$t$,$j$true$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$synonyms$t$,$j$[["NAPKINS", "Napkin"], ["CHEF TOP", "Cook Jacket/ Chef Top"], ["CHEF PANTS", "Trousers/ Pants"], ["SHIRT", "Blouse/Shirt"], ["BLOUSE", "Blouse/Shirt"], ["BT", "Bath Towel"], ["HT", "Hand Towel"]]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$washerKg$t$,$j${"A1": 100, "A2": 100, "A3": 100, "A4": 100, "A5": 100, "A6": 100, "A7": 100, "A8": 100, "A9": 100, "A10": 100, "B1": 50, "B2": 50, "B3": 50, "B4": 50, "B5": 27, "B6": 27, "B7": 27, "S1": 0, "S2": 0, "S3": 0}$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$lpgKg$t$,$j$50$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$dryWarn$t$,$j$5$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$priority$t$,$j$["FF AM", "Evolve Raffles", "Evolve Orchard", "Evolve Star Vista", "AST", "MBS", "TCL", "AS", "GWC", "Coliwoo AS", "Clarins", "Hmlet Owen House", "Hmlet Cantonment Road"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$rosterUsers$t$,$j$["MALVIS", "ZARITH", "FARAH", "AQILAH"]$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ($t$dryMins$t$,$j${"FF": 45, "BT": 60, "HT": 40, "YOGA": 35, "WG": 45, "100AM": 45, "MT": 45, "PG": 45, "AMK": 45, "OGS": 45, "ORQ": 45, "CT": 45, "MP": 45, "FP": 45, "BG": 45, "TM": 45, "PL": 45, "J10": 45, "TC": 45, "NAPKIN": 40, "CHEF TOP": 35, "PANTS": 35, "SPORTSG JERSEY": 35, "NACY": 45, "NACF": 45, "AST": 60, "COLIWOO AS": 45, "BS": 60, "PILLOW": 40, "DC": 60, "COLIWOO RV": 45, "COLIWOO MR": 45, "COLIWOO ORCHARD": 45, "INGLE": 45, "EVOLVE ORCHARD": 45, "EVOLVE RAFFLES": 45, "EVOLVE STAR VISTA": 45, "ALMA": 45, "SPORTSG TOWELS": 45, "HMLET OWEN HOUSE": 45, "HMLET CANTONMENT ROAD": 45, "CLARINS ION": 45}$j$::jsonb) on conflict (key) do nothing;
insert into app_config(key,value) values ('stockGroups',$j$["Detergent", "Stationery", "Plastic", "New stock", "Cleaning Agents"]$j$::jsonb) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$FITNESSFIRST$t$,$t$Fitness First$t$,$t$A$t$,false,false,false,false,$j$["AM", "PM", "3RD"]$j$::jsonb,$t$DAILY TRACKER FITNESS FIRST$t$,$j$["WG", "100AM", "MT", "PG", "AMK", "OGS", "ORQ", "CT", "MP", "FP", "BG", "TM", "PL", "J10"]$j$::jsonb,$j$["Bath Towel", "Hand Towel", "T-shirt", "Shorts", "Yoga Hammock"]$j$::jsonb,$j${}$j$::jsonb,0) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$PURE$t$,$t$Pure$t$,$t$A$t$,false,false,false,false,$j$[]$j$::jsonb,$t$DAILY TRACKER PURE FITNESS$t$,$j$["NACF", "NACY", "AST"]$j$::jsonb,$j$["Bath Towel", "Hand Towel"]$j$::jsonb,$j${}$j$::jsonb,1) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$EVOLVE$t$,$t$Evolve$t$,$t$A$t$,false,false,false,false,$j$[]$j$::jsonb,$t$DAILY TRACKER EVOLVE$t$,$j$["RAFFLES", "ORCHARD", "STAR VISTA"]$j$::jsonb,$j$["Bath Towel", "Hand Towel"]$j$::jsonb,$j${}$j$::jsonb,2) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$IMPERIAL$t$,$t$Imperial Treasure$t$,$t$B$t$,false,true,false,true,$j$[]$j$::jsonb,$t$DAILY TRACKER IMPERIAL TREASURE$t$,$j$["MBS", "TCL", "SPD", "YDX", "AS", "GWC", "MOUTAI"]$j$::jsonb,$j$["Napkin", "Cook Jacket/ Chef Top", "T-Shirt", "Blouse/Shirt", "Skirt", "Trousers/ Pants", "Blazer/ Jacket D/C", "Apron", "Scarf", "Chef Hat", "Waitress Top", "Sofa cover"]$j$::jsonb,$j${"detail": ["Blazer/ Jacket D/C", "Blouse/Shirt", "Trousers/ Pants"], "tcSizes": ["35", "72", "90", "160", "170", "180", "205", "240", "270", "275", "305", "320", "345", "365", "385"], "group": "Table Cloth"}$j$::jsonb,3) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$COLIWOO$t$,$t$Coliwoo$t$,$t$B$t$,false,true,true,false,$j$[]$j$::jsonb,$t$DAILY TRACKER HOTEL COLIWOO$t$,$j$["AS", "RV298", "RV288", "RV268", "MR", "ORCHARD"]$j$::jsonb,$j$["Bed Sheet (K)", "Bed Sheet (Q)", "Bed Sheet (S)", "Duvet Cover (K)", "Duvet Cover (Q)", "Duvet Cover (S)", "Duvet Insert (K)", "Duvet Insert (Q)", "Duvet Insert (S)", "Mattress Protector (K)", "Mattress Protector (Q)", "Mattress Protector (S)", "Pillow Case", "Pillow", "Pillow Protector", "Bath Towel", "Hand Towel", "Bath Mat"]$j$::jsonb,$j${}$j$::jsonb,4) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$ALMAHOUSE$t$,$t$Alma House$t$,$t$B$t$,false,true,true,false,$j$[]$j$::jsonb,$t$DAILY TRACKER ALMA HOUSE$t$,$j$["ALMA HOUSE"]$j$::jsonb,$j$["Bed Sheet (K)", "Bed Sheet (Q)", "Duvet Cover (K)", "Duvet Cover (Q)", "Duvet Insert (Q)", "Mattress Protector (Q)", "Pillow Case", "Pillow Protector", "Bath Towel", "Hand Towel", "Bath Mat", "Haveya PC", "Haveya DCQ", "Haveya BSQ"]$j$::jsonb,$j${}$j$::jsonb,5) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$INGLE$t$,$t$Ingle$t$,$t$B$t$,false,true,true,false,$j$[]$j$::jsonb,$t$DAILY TRACKER INGLE$t$,$j$["INGLE"]$j$::jsonb,$j$["Bed Sheet (Q)", "Duvet Cover (Q)", "Pillow Case", "Bath Towel", "Hand Towel"]$j$::jsonb,$j${}$j$::jsonb,6) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$SPORTSG$t$,$t$SportSG$t$,$t$B$t$,false,false,false,false,$j$[]$j$::jsonb,$t$DAILY TRACKER SPORTSG$t$,$j$["NDC", "JERSEY"]$j$::jsonb,$j$["Jersey", "Towel"]$j$::jsonb,$j${}$j$::jsonb,7) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$HMLET$t$,$t$Hmlet$t$,$t$B$t$,false,true,true,false,$j$[]$j$::jsonb,$t$DAILY TRACKER HMLET$t$,$j$["OWEN HOUSE", "CANTONMENT ROAD"]$j$::jsonb,$j$["Bed Sheet (K)", "Bed Sheet (Q)", "Bed Sheet (S)", "Duvet Cover (K)", "Duvet Cover (Q)", "Duvet Cover (S)", "Pillow Case", "Bath Towel", "Hand Towel", "Bath Mat"]$j$::jsonb,$j${}$j$::jsonb,8) on conflict (key) do nothing;
insert into clients(key,name,type,bags,sku,stain,tc,sessions,folder,outlets,items,extra,sort) values ($t$CLARINS$t$,$t$Clarins$t$,$t$B$t$,true,false,false,false,$j$[]$j$::jsonb,$t$DAILY TRACKER CLARINS$t$,$j$["ION"]$j$::jsonb,$j$["Bags picked up", "Bags delivered"]$j$::jsonb,$j${}$j$::jsonb,9) on conflict (key) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$imp$t$,$t$Import$t$,$t$import$t$,$j$[]$j$::jsonb,0) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$sor$t$,$t$Sorting$t$,$t$sorting$t$,$j$[{"t": "check", "id": "pre", "title": "Pre-sort checks", "items": ["Sorting area cleaned", "Whiteboard cleaned & ready", "Weighing equipment in good condition", "Sort by client / outlet", "Sort by garment / fabric type", "Check pockets for foreign objects"], "photos": ["Proof photo"], "perItem": false}, {"t": "check", "id": "post", "title": "Post-sort", "items": ["Sorting area cleaned after completion"], "photos": ["Before photo", "After photo"], "perItem": false}]$j$::jsonb,1) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$was$t$,$t$Wash$t$,$t$wash$t$,$j$[{"t": "check", "id": "pre", "title": "Pre-shift checks", "items": ["Check water level — 11AM"], "photos": ["Proof photo"], "perItem": false}, {"t": "slots", "id": "backwash", "title": "Backwash", "times": ["10AM", "1PM", "3PM", "5PM", "9PM", "1AM", "4AM"], "rec": "photo", "n": 3}, {"t": "slots", "id": "water", "title": "Water level (GAL)", "times": ["10AM", "1PM", "3PM", "5PM", "9PM", "1AM"], "rec": "tanks", "n": 1}, {"t": "slots", "id": "pump", "title": "Water pump", "times": ["8AM", "6PM"], "rec": "photo", "n": 1}, {"t": "slots", "id": "drain", "title": "Drain cleaning", "times": ["12PM", "2PM", "4PM", "6PM", "8PM", "10PM"], "rec": "photo", "n": 1}]$j$::jsonb,2) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$dry$t$,$t$Dry$t$,$t$dry$t$,$j$[{"t": "check", "id": "pre", "title": "Pre-shift checks", "items": ["Drum interior wiped clean", "Lint filter removed, cleaned, replaced", "Exhaust vent exterior checked"], "photos": ["Proof photo"], "perItem": false}, {"t": "slots", "id": "lint", "title": "Lint filter clean", "times": ["2PM", "3PM", "4PM", "5PM", "6PM", "7PM", "8PM", "9PM", "10PM", "11PM", "12AM", "1AM", "2AM", "3AM", "4AM"], "rec": "tick", "n": 1}, {"t": "check", "id": "end", "title": "End of shift", "items": ["Floor cleared and mopped", "Machine turned off", "Lint filter removed, cleaned, replaced", "Exhaust vent exterior checked", "Dry area clean"], "photos": ["Dry area photo"], "perItem": false}]$j$::jsonb,3) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$att$t$,$t$Attires$t$,$t$attires$t$,$j$[{"t": "check", "id": "pre", "title": "Pre-shift checks", "items": ["Folding table surface sanitized", "Visually inspect — no stains, no hair"], "photos": ["Proof photo"], "perItem": false}, {"t": "check", "id": "end", "title": "End of shift", "items": ["Folding table surface sanitized"], "photos": ["Proof photo"], "perItem": false}]$j$::jsonb,4) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$tf$t$,$t$Towel Fold$t$,$t$$t$,$j$[{"t": "check", "id": "end", "title": "End of shift", "items": ["Power OFF before cleaning", "Machine cleaned & lubricated", "Clean intake area free of debris"], "photos": ["End of shift photo"], "perItem": false}]$j$::jsonb,5) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$pck$t$,$t$Packing$t$,$t$packing$t$,$j$[]$j$::jsonb,6) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$exp$t$,$t$Export$t$,$t$export$t$,$j$[]$j$::jsonb,7) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$gas$t$,$t$Gas$t$,$t$gas$t$,$j$[{"t": "check", "id": "pre", "title": "Pre-shift checks", "items": ["Inspect gas hose connections for leaks", "Check gas valve fully open before use", "Confirm no gas smell in boiler area"], "photos": ["Proof photo"], "perItem": false}, {"t": "check", "id": "end", "title": "End of shift", "items": ["Inspect hoses for wear / cracks", "Close gas valve at end of shift", "Confirm no gas smell before leaving"], "photos": ["Proof photo"], "perItem": false}]$j$::jsonb,8) on conflict (id) do nothing;
insert into departments(id,name,log,secs,sort) values ($t$cln$t$,$t$Cleaning$t$,$t$$t$,$j$[{"t": "check", "id": "gen", "title": "General cleaning (1 to 3 photos per task)", "items": ["Throw rubbish / Empty bins", "Wash toilets", "Wash dustbins", "Sweep floor — all areas", "Mop floor — all areas", "Wipe surfaces & tables", "Clean cooking area", "Clean container", "Clean storeroom"], "photos": [], "perItem": true}]$j$::jsonb,9) on conflict (id) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-01$t$,$t$Cloth Cleaning 12-8$t$,$t$Detergent$t$,$t$$t$,0,0) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-02$t$,$t$Sodium Hypochlorite$t$,$t$Detergent$t$,$t$$t$,0,1) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-03$t$,$t$China Emulsifier$t$,$t$Detergent$t$,$t$$t$,0,2) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-04$t$,$t$China Pink$t$,$t$Detergent$t$,$t$$t$,0,3) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-05$t$,$t$China Green$t$,$t$Detergent$t$,$t$$t$,0,4) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-06$t$,$t$China Blue$t$,$t$Detergent$t$,$t$$t$,0,5) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-07$t$,$t$China Purple$t$,$t$Detergent$t$,$t$$t$,0,6) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-08$t$,$t$Sentry$t$,$t$Detergent$t$,$t$$t$,0,7) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-09$t$,$t$Search$t$,$t$Detergent$t$,$t$$t$,0,8) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-10$t$,$t$Avenger$t$,$t$Detergent$t$,$t$$t$,0,9) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-11$t$,$t$Action$t$,$t$Detergent$t$,$t$$t$,0,10) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-12$t$,$t$Ozonia$t$,$t$Detergent$t$,$t$$t$,0,11) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-13$t$,$t$Touch$t$,$t$Detergent$t$,$t$$t$,0,12) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-14$t$,$t$Daia Smart$t$,$t$Detergent$t$,$t$$t$,0,13) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-15$t$,$t$Major Cleansing$t$,$t$Detergent$t$,$t$$t$,0,14) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-16$t$,$t$Neutralizing Acid$t$,$t$Detergent$t$,$t$$t$,0,15) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-17$t$,$t$Softener$t$,$t$Detergent$t$,$t$$t$,0,16) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$DT-18$t$,$t$Vanish$t$,$t$Detergent$t$,$t$$t$,0,17) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$ST-01$t$,$t$A6 Thermal Sticker$t$,$t$Stationery$t$,$t$$t$,0,18) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$ST-02$t$,$t$Stretch Film$t$,$t$Stationery$t$,$t$$t$,0,19) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$ST-03$t$,$t$Rafia$t$,$t$Stationery$t$,$t$$t$,0,20) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-01$t$,$t$24×30 IMPERIAL$t$,$t$Plastic$t$,$t$$t$,0,21) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-02$t$,$t$25x32 3$t$,$t$Plastic$t$,$t$$t$,0,22) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-03$t$,$t$35"x56" BT$t$,$t$Plastic$t$,$t$$t$,0,23) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-04$t$,$t$24x45$t$,$t$Plastic$t$,$t$$t$,0,24) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-05$t$,$t$24x36 DC Blazer$t$,$t$Plastic$t$,$t$$t$,0,25) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-06$t$,$t$24x36 DC$t$,$t$Plastic$t$,$t$$t$,0,26) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-07$t$,$t$35×58 BT$t$,$t$Plastic$t$,$t$$t$,0,27) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-08$t$,$t$45×55 HT$t$,$t$Plastic$t$,$t$$t$,0,28) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-09$t$,$t$35×56$t$,$t$Plastic$t$,$t$$t$,0,29) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-10$t$,$t$35"52"$t$,$t$Plastic$t$,$t$$t$,0,30) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-11$t$,$t$24"35" TC$t$,$t$Plastic$t$,$t$$t$,0,31) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-12$t$,$t$20"30" DC Skirt$t$,$t$Plastic$t$,$t$$t$,0,32) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-13$t$,$t$20"30" Napkin$t$,$t$Plastic$t$,$t$$t$,0,33) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$PL-14$t$,$t$35"×48"$t$,$t$Plastic$t$,$t$$t$,0,34) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$NS-01$t$,$t$NEW Napkin$t$,$t$New stock$t$,$t$$t$,0,35) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$NS-02$t$,$t$NEW BT$t$,$t$New stock$t$,$t$$t$,0,36) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$NS-03$t$,$t$NEW HT$t$,$t$New stock$t$,$t$$t$,0,37) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$CA-01$t$,$t$Mop$t$,$t$Cleaning Agents$t$,$t$$t$,0,38) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$CA-02$t$,$t$Broom$t$,$t$Cleaning Agents$t$,$t$$t$,0,39) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$CA-03$t$,$t$Floor Detergent$t$,$t$Cleaning Agents$t$,$t$$t$,0,40) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$CA-04$t$,$t$Toilet Cleaner$t$,$t$Cleaning Agents$t$,$t$$t$,0,41) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$CA-05$t$,$t$Hand Soap$t$,$t$Cleaning Agents$t$,$t$$t$,0,42) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$CA-06$t$,$t$Dish Wash$t$,$t$Cleaning Agents$t$,$t$$t$,0,43) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$CA-07$t$,$t$Shower Gel$t$,$t$Cleaning Agents$t$,$t$$t$,0,44) on conflict (code) do nothing;
insert into stock_items(code,name,grp,uom,min,sort) values ($t$CA-08$t$,$t$Trolley Disinfectant (Pure)$t$,$t$Cleaning Agents$t$,$t$$t$,0,45) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-FF$t$,$j${"code": "C-FF", "title": "Fitness First", "tmy": "Fitness First", "dept": "Fitness First", "also": [], "kind": "Client SOP", "ver": "Work Book", "src": "p.2", "ic": "🏋️", "hero": ["wb/c_ff.jpg"], "steps": [{"ic": "📅", "t": "Every day · 2 trips", "tmy": "နေ့တိုင်း · ၂ ကြိမ်", "d": "**AM + PM** every day\n**ORQ** extra 3rd trip Mon–Fri\n**MT · CT · MP** closed Sun & PH", "dmy": "**AM + PM** နေ့တိုင်း\n**ORQ** တနင်္လာ–သောကြာ တတိယအကြိမ်\n**MT · CT · MP** တနင်္ဂနွေ/ရုံးပိတ်ရက် ပိတ်"}, {"ic": "🔍", "t": "Stained or torn", "tmy": "အစွန်း / အပြဲ", "d": "Take out · do not fold · cannot return.", "dmy": "ဖယ်ထုတ် · မခေါက်ရ · ပြန်မပို့ရ။", "warn": true}, {"ic": "👕", "t": "Attires", "tmy": "ဝတ်စုံများ", "d": "Fold by size.", "dmy": "အရွယ်အစားအလိုက် ခေါက်ပါ။"}, {"ic": "🩶", "t": "Bath towel (BT)", "tmy": "ရေချိုးတဘက် (BT)", "d": "60 pcs = 1 grey bag.", "dmy": "၆၀ ထည် = မီးခိုးရောင်အိတ် ၁ အိတ်။"}, {"ic": "💙", "t": "Hand towel (HT)", "tmy": "လက်သုတ်ပဝါ (HT)", "d": "180 pcs = 1 blue bag.", "dmy": "၁၈၀ ထည် = အပြာရောင်အိတ် ၁ အိတ်။"}, {"ic": "🚚", "t": "Lorry", "tmy": "ကုန်ကား", "d": "AM goes in the earliest lorry. PM only if there is space.", "dmy": "AM ကို အစောဆုံးကားဖြင့် ပို့ပါ။ PM ကို နေရာရှိမှ ပို့ပါ။"}]}$j$::jsonb,0) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-PURE$t$,$j${"code": "C-PURE", "title": "Pure Fitness", "tmy": "Pure Fitness", "dept": "Pure", "also": [], "kind": "Client SOP", "ver": "Work Book", "src": "p.3, p.29–30", "ic": "💪", "hero": ["wb/c_pure.jpg"], "steps": [{"ic": "🛒", "t": "One trolley per outlet", "tmy": "ဆိုင်ခွဲတစ်ခု လှည်းတစ်စီး", "d": "Never mix outlets.", "dmy": "ဆိုင်ခွဲများ မရောပါနှင့်။"}, {"ic": "❄️", "t": "Attires: wash COLD only", "tmy": "ဝတ်စုံ: ရေအေးဖြင့်သာ လျှော်", "d": "Never hot water.", "dmy": "ရေပူ လုံးဝ မသုံးရ။", "warn": true}, {"ic": "🌀", "t": "Attires: dry 3 min heat + 15 min cool", "tmy": "ဝတ်စုံ: အပူ ၃ မိနစ် + အအေး ၁၅ မိနစ်", "d": "Repeat until fully dry.", "dmy": "လုံးဝ ခြောက်သည်အထိ ထပ်လုပ်ပါ။", "warn": true}, {"ic": "👕", "t": "Attires: sort", "tmy": "ဝတ်စုံ: ခွဲပါ", "d": "Type → size → gender.", "dmy": "အမျိုးအစား → အရွယ် → ကျား/မ။"}, {"ic": "🧺", "t": "Bath towel (BT)", "tmy": "ရေချိုးတဘက် (BT)", "d": "10 pcs = 1 bundle.", "dmy": "၁၀ ထည် = ၁ ထုပ်။"}, {"ic": "🧺", "t": "Hand towel (HT)", "tmy": "လက်သုတ်ပဝါ (HT)", "d": "30 pcs = 1 bundle. Bag first, then trolley.", "dmy": "၃၀ ထည် = ၁ ထုပ်။ အိတ်ထဲ အရင်ထည့်ပြီးမှ လှည်းပေါ်တင်။"}, {"ic": "🔍", "t": "Stained or torn", "tmy": "အစွန်း / အပြဲ", "d": "Fold separately and return.", "dmy": "သီးသန့် ခေါက်ပြီး ပြန်ပို့ပါ။"}, {"ic": "🚚", "t": "Lorry", "tmy": "ကုန်ကား", "d": "**AST** AM\n**NACY · NACF** PM", "dmy": "**AST** AM\n**NACY · NACF** PM"}], "pics": [{"img": "wb/f_pwash.jpg", "t": "Pure attires · washing", "tmy": "Pure ဝတ်စုံ · လျှော်ခြင်း"}, {"img": "wb/f_pdry.jpg", "t": "Pure attires · drying", "tmy": "Pure ဝတ်စုံ · အခြောက်ခံခြင်း"}]}$j$::jsonb,1) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-IMP$t$,$j${"code": "C-IMP", "title": "Imperial Treasure", "tmy": "Imperial Treasure", "dept": "Imperial Treasure", "also": [], "kind": "Client SOP", "ver": "Work Book", "src": "p.3", "ic": "👑", "hero": ["wb/c_imp.jpg"], "steps": [{"ic": "🍽️", "t": "7 outlets · every day", "tmy": "ဆိုင်ခွဲ ၇ ခု · နေ့တိုင်း", "d": "MBS · TCL · AS · YDX · SPD · GWC · Moutai.", "dmy": "MBS · TCL · AS · YDX · SPD · GWC · Moutai။"}, {"ic": "🔍", "t": "Stain", "tmy": "အစွန်း", "d": "Check, and take out if needed.", "dmy": "စစ်ပြီး လိုအပ်လျှင် ဖယ်ထုတ်ပါ။"}, {"ic": "♨️", "t": "Process together", "tmy": "အတူတကွ လုပ်ပါ", "d": "Iron what needs it. Always check iron quality.", "dmy": "မီးပူလိုသည်ကို မီးပူတိုက်ပါ။ အရည်အသွေးကို အမြဲစစ်ပါ။"}, {"ic": "🏷️", "t": "Packing", "tmy": "ထုပ်ပိုးခြင်း", "d": "Outlet → type → size. Label clearly.", "dmy": "ဆိုင်ခွဲ → အမျိုးအစား → အရွယ်။ တံဆိပ် ရှင်းရှင်းကပ်ပါ။"}, {"ic": "⛔", "t": "Never mix", "tmy": "ဘယ်တော့မှ မရောရ", "d": "Keep each outlet apart. Table cloth sizes: see the Table cloth guide.", "dmy": "ဆိုင်ခွဲတစ်ခုစီ ခွဲထားပါ။ စားပွဲခင်း အရွယ်: စားပွဲခင်း လမ်းညွှန်ကို ကြည့်ပါ။", "warn": true}]}$j$::jsonb,2) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-IMP-TC$t$,$j${"code": "C-IMP-TC", "title": "Imperial · Table cloth guide", "tmy": "Imperial · စားပွဲခင်း လမ်းညွှန်", "dept": "Imperial Treasure", "also": [], "kind": "Client SOP", "ver": "Work Book", "src": "p.4", "ic": "🍽️", "table": {"type": "tc", "cols": ["Outlet", "Colour", "Round", "Square"], "groups": [{"g": "Lorry AM", "rows": [["TCL 1", "WHITE", "240|245 / BLACK / LT;275|BROWN / IM / LT;305|BLUE / IM / LT", ""], ["MBSL 2", "BLUE", "240|BLACK / IM / LT;305|BROWN / IM / LT;365|BLUE / IM / LT;385|RED / IT / LT", ""], ["AS", "YELLOW", "240|BLACK / IM / LM;275|BROWN / IM / LM;320|NC / IT / LT", "160|IM / LT;170|IM / LM;180|LM;262|IT / LT"], ["GWC", "PURPLE", "72|LBROWN / BLACK / LT / IM;90|DBROWN / LT;35|IT / LT", ""]]}, {"g": "Lorry PM", "rows": [["SPDJ", "RED", "205|GREEN / IM / LM;240|BLACK / LM;270|BROWN / IM / LM;345|IT / LT", ""], ["YDXJ", "GREEN", "", ""], ["Moutai", "GRAY", "320;365", ""]]}]}, "note": "LT = fold by hand · LM = fold by machine · IT = iron by hand · IM = iron by machine. Number = table cloth size, then colour tag / iron / fold.", "notemy": "LT = လက်ဖြင့်ခေါက် · LM = စက်ဖြင့်ခေါက် · IT = လက်ဖြင့်မီးပူ · IM = စက်ဖြင့်မီးပူ။ နံပါတ် = စားပွဲခင်း အရွယ်၊ ပြီးလျှင် အရောင်/မီးပူ/ခေါက်နည်း။"}$j$::jsonb,3) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-EVO$t$,$j${"code": "C-EVO", "title": "Evolve", "tmy": "Evolve", "dept": "Evolve", "also": [], "kind": "Client SOP", "ver": "Work Book", "src": "p.5", "ic": "🟡", "hero": ["wb/c_evo.jpg"], "steps": [{"ic": "🌅", "t": "3 outlets · all morning", "tmy": "ဆိုင်ခွဲ ၃ ခု · မနက်အားလုံး", "d": "**Raffles**\n**Orchard**\n**Star Vista**\nAll in the earliest lorry.", "dmy": "**Raffles**\n**Orchard**\n**Star Vista**\nအားလုံး အစောဆုံးကား။"}, {"ic": "🧺", "t": "Bath towels only", "tmy": "ရေချိုးတဘက်သာ", "d": "", "dmy": ""}, {"ic": "🔍", "t": "Stain", "tmy": "အစွန်း", "d": "Fold stained towels separately.", "dmy": "အစွန်းပါသော တဘက်ကို သီးသန့် ခေါက်ပါ။"}, {"ic": "↩️", "t": "Return everything", "tmy": "အားလုံး ပြန်ပို့", "d": "Clean and stained.", "dmy": "သန့် + အစွန်း။"}]}$j$::jsonb,4) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-COLI$t$,$j${"code": "C-COLI", "title": "Coliwoo", "tmy": "Coliwoo", "dept": "Coliwoo", "also": [], "kind": "Client SOP", "ver": "Work Book", "src": "p.5", "ic": "🏠", "hero": ["wb/c_coli.jpg"], "steps": [{"ic": "📅", "t": "By schedule", "tmy": "အချိန်ဇယားအလိုက်", "d": "**AS** Mon · Wed · Fri\n**MR** Tue · Thu · Sat\n**RV** Thu\n**Orchard** Mon · Wed · Sat", "dmy": "**AS** တနင်္လာ · ဗုဒ္ဓဟူး · သောကြာ\n**MR** အင်္ဂါ · ကြာသပတေး · စနေ\n**RV** ကြာသပတေး\n**Orchard** တနင်္လာ · ဗုဒ္ဓဟူး · စနေ"}, {"ic": "💬", "t": "Count on arrival", "tmy": "ရောက်လျှင် ရေတွက်", "d": "Tell the group chat.", "dmy": "group chat တွင် ပြောပါ။"}, {"ic": "⛔", "t": "Never mix", "tmy": "ဘယ်တော့မှ မရောရ", "d": "Keep AS · RV · MR · Orchard apart.", "dmy": "AS · RV · MR · Orchard ခွဲထားပါ။", "warn": true}, {"ic": "1️⃣", "t": "Stain: treat 1 time only", "tmy": "အစွန်း: တစ်ကြိမ်သာ ကုသ", "d": "Still stained → pack separately and return.", "dmy": "မပျောက်လျှင် → သီးသန့်ထုပ်ပြီး ပြန်ပို့ပါ။"}, {"ic": "🛏️", "t": "No treat", "tmy": "မကုသရ", "d": "Pillow, duvet, protector — even if stained.", "dmy": "ခေါင်းအုံး၊ ဒူဗေး၊ protector — အစွန်းပါလည်း။"}, {"ic": "♨️", "t": "Ironing", "tmy": "မီးပူတိုက်ခြင်း", "d": "Iron the centre only. Sides can be rough.", "dmy": "အလယ်ကိုသာ မီးပူတိုက်ပါ။ ဘေးများ မချောလည်း ရသည်။"}]}$j$::jsonb,5) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-ALMA$t$,$j${"code": "C-ALMA", "title": "Alma House", "tmy": "Alma House", "dept": "Alma House", "also": [], "kind": "Client SOP", "ver": "Work Book", "src": "p.5", "ic": "🏢", "hero": ["wb/c_alma.jpg"], "steps": [{"ic": "📅", "t": "By schedule", "tmy": "အချိန်ဇယားအလိုက်", "d": "**Alma House** Mon · Wed · Fri · Sun", "dmy": "**Alma House** တနင်္လာ · ဗုဒ္ဓဟူး · သောကြာ · တနင်္ဂနွေ"}, {"ic": "💬", "t": "Count on arrival", "tmy": "ရောက်လျှင် ရေတွက်", "d": "Tell the group chat.", "dmy": "group chat တွင် ပြောပါ။"}, {"ic": "1️⃣", "t": "Stain: treat 1 time only", "tmy": "အစွန်း: တစ်ကြိမ်သာ ကုသ", "d": "Still stained → pack separately and return.", "dmy": "မပျောက်လျှင် → သီးသန့်ထုပ်ပြီး ပြန်ပို့ပါ။"}, {"ic": "🛏️", "t": "No treat", "tmy": "မကုသရ", "d": "Pillow, duvet, protector — even if stained.", "dmy": "ခေါင်းအုံး၊ ဒူဗေး၊ protector — အစွန်းပါလည်း။"}, {"ic": "♨️", "t": "Ironing", "tmy": "မီးပူတိုက်ခြင်း", "d": "Iron the centre only. Sides can be rough.", "dmy": "အလယ်ကိုသာ မီးပူတိုက်ပါ။ ဘေးများ မချောလည်း ရသည်။"}]}$j$::jsonb,6) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-SSG$t$,$j${"code": "C-SSG", "title": "SportSG", "tmy": "SportSG", "dept": "SportSG", "also": [], "kind": "Client SOP", "ver": "Work Book", "src": "p.3, p.27–28", "ic": "⚽", "hero": ["wb/c_ssg.jpg"], "steps": [{"ic": "🦺", "t": "Bibs · Mon · Wed · Fri", "tmy": "Bibs · တနင်္လာ · ဗုဒ္ဓဟူး · သောကြာ", "d": "**Mon · Wed · Fri**\nReturn the next day.", "dmy": "**တနင်္လာ · ဗုဒ္ဓဟူး · သောကြာ**\nနောက်နေ့ ပြန်ပို့ပါ။"}, {"ic": "📂", "t": "Fold bibs · 2 kinds", "tmy": "Bibs ခေါက် · ၂ မျိုး", "d": "NDC and JNDC — keep apart.", "dmy": "NDC နှင့် JNDC — ခွဲထားပါ။"}, {"ic": "❄️", "t": "Jersey: wash COLD only", "tmy": "ဂျာစီ: ရေအေးဖြင့်သာ လျှော်", "d": "Never hot water.", "dmy": "ရေပူ လုံးဝ မသုံးရ။", "warn": true}, {"ic": "🌬️", "t": "Jersey: dry COOLING only", "tmy": "ဂျာစီ: အအေးဖြင့်သာ အခြောက်ခံ", "d": "Never heat.", "dmy": "အပူ လုံးဝ မသုံးရ။", "warn": true}, {"ic": "🏷️", "t": "Jersey: return in 2 days", "tmy": "ဂျာစီ: ၂ ရက်အတွင်း ပြန်ပို့", "d": "By match schedule. Label by team.", "dmy": "ပွဲစဉ်အလိုက်။ အသင်းအလိုက် တံဆိပ်ကပ်ပါ။"}], "pics": [{"img": "wb/f_jwash.jpg", "t": "Jersey · washing", "tmy": "ဂျာစီ · လျှော်ခြင်း"}, {"img": "wb/f_jdry.jpg", "t": "Jersey · drying", "tmy": "ဂျာစီ · အခြောက်ခံခြင်း"}]}$j$::jsonb,7) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-HMLET$t$,$j${"code": "C-HMLET", "title": "Hmlet", "tmy": "Hmlet", "dept": "Hmlet", "also": [], "kind": "Client SOP", "ver": "New client · December", "src": "", "ic": "🏘️", "steps": [{"ic": "📅", "t": "By schedule", "tmy": "အချိန်ဇယားအလိုက်", "d": "**Owen House** Daily\n**Cantonment Road** Mon · Wed · Fri · Sun", "dmy": "**Owen House** နေ့တိုင်း\n**Cantonment Road** တနင်္လာ · ဗုဒ္ဓဟူး · သောကြာ · တနင်္ဂနွေ"}, {"ic": "⛔", "t": "Never mix", "tmy": "ဘယ်တော့မှ မရောရ", "d": "Keep Owen House and Cantonment Road apart.", "dmy": "Owen House နှင့် Cantonment Road ခွဲထားပါ။", "warn": true}, {"ic": "💬", "t": "Count on arrival", "tmy": "ရောက်လျှင် ရေတွက်", "d": "SKU count for each site.", "dmy": "ဆိုင်ခွဲတိုင်း SKU ရေတွက်ပါ။"}, {"ic": "🚚", "t": "Before 5am", "tmy": "မနက် ၅ နာရီမတိုင်မီ", "d": "Both sites go in the earliest lorry.", "dmy": "နှစ်ခုလုံး အစောဆုံးကားဖြင့် ပို့ပါ။", "warn": true}]}$j$::jsonb,8) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$C-CLARINS$t$,$j${"code": "C-CLARINS", "title": "Clarins ION", "tmy": "Clarins ION", "dept": "Clarins", "also": [], "kind": "Client SOP", "ver": "New client · December", "src": "", "ic": "💄", "steps": [{"ic": "📅", "t": "Every day", "tmy": "နေ့တိုင်း", "d": "**ION** Daily", "dmy": "**ION** နေ့တိုင်း"}, {"ic": "👜", "t": "Count bags only", "tmy": "အိတ်သာ ရေတွက်", "d": "**Picked up** number of bags\n**Delivered** number of bags\nNo SKU count. Write both on the DO.", "dmy": "**ယူလာ** အိတ်အရေအတွက်\n**ပို့** အိတ်အရေအတွက်\nSKU မရေတွက်ရ။ DO ပေါ်တွင် နှစ်ခုလုံး ရေးပါ။"}, {"ic": "🚚", "t": "Before 5am", "tmy": "မနက် ၅ နာရီမတိုင်မီ", "d": "Earliest lorry.", "dmy": "အစောဆုံးကား။", "warn": true}]}$j$::jsonb,9) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$G-FLOW$t$,$j${"code": "G-FLOW", "title": "How work flows", "tmy": "အလုပ် စီးဆင်းပုံ", "dept": "All", "also": [], "kind": "SOP", "ver": "Work Book", "src": "p.2", "ic": "➡️", "hero": ["wb/c_flow.jpg"], "steps": [{"ic": "📥", "t": "Import", "tmy": "ဝင်", "d": "Count bags off the lorry.", "dmy": "ကားပေါ်မှ အိတ်များ ရေတွက်ပါ။"}, {"ic": "🗂️", "t": "Sort", "tmy": "ခွဲ", "d": "By client and outlet. Never mix.", "dmy": "ဖောက်သည်နှင့် ဆိုင်ခွဲအလိုက်။ မရောရ။"}, {"ic": "🫧", "t": "Wash", "tmy": "လျှော်", "d": "", "dmy": ""}, {"ic": "☀️", "t": "Dry", "tmy": "အခြောက်ခံ", "d": "", "dmy": ""}, {"ic": "🏷️", "t": "Pack", "tmy": "ထုပ်", "d": "Clean and dry before packing.", "dmy": "သန့်ပြီး ခြောက်မှ ထုပ်ပါ။"}, {"ic": "🚚", "t": "Deliver", "tmy": "ပို့", "d": "", "dmy": ""}]}$j$::jsonb,10) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$G-RULES$t$,$j${"code": "G-RULES", "title": "Good work rules", "tmy": "အလုပ် စည်းကမ်းများ", "dept": "All", "also": [], "kind": "SOP", "ver": "Work Book", "src": "p.26", "ic": "✅", "hero": ["wb/c_rules.jpg"]}$j$::jsonb,11) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$G-DAILY$t$,$j${"code": "G-DAILY", "title": "Every day jobs", "tmy": "နေ့စဉ် အလုပ်များ", "dept": "All", "also": [], "kind": "SOP", "ver": "Work Book", "src": "p.8", "ic": "🧹", "hero": ["wb/c_daily.jpg"], "steps": [{"ic": "💡", "t": "Turn ON", "tmy": "ဖွင့်", "d": "Start of day: machines + lights.", "dmy": "နေ့အစ: စက် + မီး။"}, {"ic": "🔥", "t": "Gas", "tmy": "ဓာတ်ငွေ့", "d": "Count and write the number.", "dmy": "ရေတွက်ပြီး နံပါတ် ရေးမှတ်ပါ။"}, {"ic": "🧹", "t": "Floor", "tmy": "ကြမ်းပြင်", "d": "Sweep and mop. Keep dry.", "dmy": "လှည်းပြီး တိုက်ပါ။ ခြောက်အောင်ထားပါ။"}, {"ic": "🗑️", "t": "Rubbish", "tmy": "အမှိုက်", "d": "Bin full → take out.", "dmy": "ပုံးပြည့်လျှင် ထုတ်ပါ။"}, {"ic": "💧", "t": "Spills", "tmy": "ဖိတ်စင်မှု", "d": "Wipe at once. Wet = danger.", "dmy": "ချက်ချင်း သုတ်ပါ။ စိုစွတ် = အန္တရာယ်။", "warn": true}, {"ic": "⏻", "t": "Turn OFF", "tmy": "ပိတ်", "d": "End of day: switch off machines.", "dmy": "နေ့အဆုံး: စက်များ ပိတ်ပါ။"}, {"ic": "🔒", "t": "Lock up", "tmy": "သော့ခတ်", "d": "Last person checks and locks.", "dmy": "နောက်ဆုံးလူ စစ်ပြီး သော့ခတ်ပါ။"}]}$j$::jsonb,12) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$G-LORRY$t$,$j${"code": "G-LORRY", "title": "Lorry export: which lorry gets what", "tmy": "ကုန်ကား: ဘယ်ကားက ဘာတင်မလဲ", "dept": "Export", "also": [], "kind": "SOP", "ver": "Work Book", "src": "p.8", "ic": "🚚", "hero": ["wb/c_lorry.jpg"], "steps": [{"ic": "1️⃣", "t": "Earliest lorry — load FIRST", "tmy": "အစောဆုံးကား — အရင်တင်", "d": "**Fitness First** all AM\n**Evolve** all\n**Pure** AST\n**Imperial** MBS · TCL · AS · GWC\n**Coliwoo** AS\n**Hmlet** Owen House · Cantonment Road\n**Clarins** ION", "dmy": "**Fitness First** AM အားလုံး\n**Evolve** အားလုံး\n**Pure** AST\n**Imperial** MBS · TCL · AS · GWC\n**Coliwoo** AS\n**Hmlet** Owen House · Cantonment Road\n**Clarins** ION", "warn": true}, {"ic": "2️⃣", "t": "Later lorry — only if space", "tmy": "နောက်ကား — နေရာရှိမှ", "d": "**Fitness First** PM\n**Imperial** YDX · SPD · Moutai\n**Pure** NACY · NACF\n**Coliwoo** MR · RV · Orchard\n**Alma House**", "dmy": "**Fitness First** PM\n**Imperial** YDX · SPD · Moutai\n**Pure** NACY · NACF\n**Coliwoo** MR · RV · Orchard\n**Alma House**"}]}$j$::jsonb,13) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$SCHED$t$,$j${"code": "SCHED", "title": "Daily service schedule", "tmy": "နေ့စဉ် ဝန်ဆောင်မှု အချိန်ဇယား", "dept": "Daily service schedule", "also": ["Packing", "Export"], "kind": "Schedule", "ver": "Work Book", "src": "p.6–7", "ic": "📅", "table": {"type": "sched", "cols": ["Outlet", "MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN", "PH"], "groups": [{"g": "Fitness First", "note": "14 outlets · daily, with 3 rest-day exceptions", "rows": [["WG", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["100AM", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["MT", "✓", "✓", "✓", "✓", "✓", "✓", "", ""], ["PG", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["AMK", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["OGS", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["ORQ", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["ORQ 3rd trip", "✓", "✓", "✓", "✓", "✓", "", "", ""], ["CT", "✓", "✓", "✓", "✓", "✓", "✓", "", ""], ["MP", "✓", "✓", "✓", "✓", "✓", "✓", "", ""], ["FP", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["BG", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["TM", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["PL", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["J10", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"]]}, {"g": "Pure Fitness", "note": "3 outlets · daily", "rows": [["NACY", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["NACF", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["AST", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"]]}, {"g": "Imperial", "note": "7 outlets · daily", "rows": [["MBS", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["TCL", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["SPD", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["YDX", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["AS", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["GWC", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["MOUTAI", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"]]}, {"g": "Evolve", "note": "3 outlets · daily", "rows": [["Raffles", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["Orchard", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["Star Vista", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"]]}, {"g": "SportSG", "note": "2 lines · fixed days + fixtures", "rows": [["Bibs", "✓", "", "✓", "", "✓", "", "", ""], ["Jersey", "match", "match", "match", "match", "match", "match", "match", "match"]]}, {"g": "Coliwoo", "note": "4 outlets · alternating days", "rows": [["Arab Street AS", "✓", "", "✓", "", "✓", "", "", ""], ["Midtown MR", "", "✓", "", "✓", "", "✓", "", ""], ["River Valley RV", "", "", "", "✓", "", "", "", ""], ["Orchard OR", "✓", "", "✓", "", "", "✓", "", ""]]}, {"g": "Alma House", "note": "1 site", "rows": [["Alma House", "✓", "", "✓", "", "✓", "", "✓", ""]]}, {"g": "Ingle", "note": "1 site", "rows": [["Ingle", "", "", "", "✓", "", "", "", ""]]}, {"g": "Hmlet", "note": "2 sites · from December · before 5am", "rows": [["Owen House", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"], ["Cantonment Road", "✓", "", "✓", "", "✓", "", "✓", ""]]}, {"g": "Clarins", "note": "1 site · from December · before 5am", "rows": [["ION", "✓", "✓", "✓", "✓", "✓", "✓", "✓", "✓"]]}]}, "note": "✓ = serve this day · • = no service · match = per fixtures. PH = public holiday.", "notemy": "✓ = ဤနေ့ ဝန်ဆောင် · • = မရှိ · match = ပွဲစဉ်အလိုက်။ PH = ရုံးပိတ်ရက်။"}$j$::jsonb,14) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$WA-START$t$,$j${"code": "WA-START", "title": "Wash · Start of shift", "tmy": "လျှော်ဖွပ်ခြင်း · အလုပ်စချိန်", "dept": "Wash", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.10–17", "ic": "🫧", "steps": [{"ic": "💧", "t": "Check input water tank level", "tmy": "ရေကန် ရေမျက်နှာပြင် စစ်", "d": "Check all 6 + 3 tanks.", "dmy": "ကန် ၆ + ၃ လုံးလုံး စစ်ပါ။", "img": ["wb/i124468f8.jpg", "wb/i32fcb6ec.jpg"]}, {"ic": "🧪", "t": "Check back water filter", "tmy": "နောက်ဘက် ရေစစ် စစ်", "d": "Check all 5 + 3 units.", "dmy": "ယူနစ် ၅ + ၃ လုံးလုံး စစ်ပါ။", "img": ["wb/i13b02c58.jpg"]}, {"ic": "🔌", "t": "Switch on pump behind 6 tank", "tmy": "ကန် ၆ လုံးနောက်ရှိ ပန့် ဖွင့်", "d": "", "dmy": "", "img": ["wb/ie4854ef0.jpg"]}, {"ic": "🔌", "t": "Switch on pump behind 3 tank", "tmy": "ကန် ၃ လုံးနောက်ရှိ ပန့် ဖွင့်", "d": "", "dmy": "", "img": ["wb/iea81ff4a.jpg"]}, {"ic": "💨", "t": "Air compressor: release water vapour", "tmy": "လေဖိစက်: ရေငွေ့ ထုတ်", "d": "From both compressors.", "dmy": "လေဖိစက် ၂ လုံးလုံးမှ။", "img": ["wb/ie54097e6.jpg"]}, {"ic": "⚡", "t": "Air compressor: switch on isolators", "tmy": "လေဖိစက်: isolator ဖွင့်", "d": "2 air compressors + 1 air dryer.", "dmy": "လေဖိစက် ၂ လုံး + လေအခြောက်ခံစက် ၁ လုံး။", "img": ["wb/i76d5e956.jpg"]}, {"ic": "🚰", "t": "Release water from drain pipes", "tmy": "ရေနုတ်ပိုက်မှ ရေထုတ်", "d": "Every drain pipe across the factory.", "dmy": "စက်ရုံတစ်ခုလုံးရှိ ပိုက်တိုင်း။", "img": ["wb/i82dc4e11.jpg"]}, {"ic": "⚡", "t": "Switch on washer isolator", "tmy": "လျှော်စက် isolator ဖွင့်", "d": "Make sure it is ON.", "dmy": "ON ဖြစ်ကြောင်း သေချာပါစေ။", "img": ["wb/iebfba92c.jpg"]}, {"ic": "💨", "t": "Release water vapour behind washer", "tmy": "လျှော်စက်နောက် ရေငွေ့ထုတ်", "d": "", "dmy": "", "img": ["wb/i3d5659fd.jpg"]}, {"ic": "🔢", "t": "Select the correct programme", "tmy": "မှန်ကန်သော ပရိုဂရမ် ရွေး", "d": "Use the washer programme chart (new chart coming).", "dmy": "လျှော်စက် ပရိုဂရမ်ဇယားကို သုံးပါ (ဇယားအသစ် လာမည်)။", "img": ["wb/i8b9f4edb.jpg"]}, {"ic": "🔥", "t": "Hot water boiler: pumps", "tmy": "ရေနွေးအိုး: ပန့်များ", "d": "Switch A controls Y · switch B controls Z (turn to “2”).", "dmy": "ခလုတ် A က Y ကို · ခလုတ် B က Z ကို ထိန်း (“2” သို့ လှည့်)။", "img": ["wb/i21f5bb5a.jpg"]}, {"ic": "🖥️", "t": "Hot water boiler: screen", "tmy": "ရေနွေးအိုး: မျက်နှာပြင်", "d": "Turn switch 1, press switch 2, press switch 3 to start.", "dmy": "ခလုတ် ၁ လှည့်၊ ခလုတ် ၂ နှိပ်၊ ခလုတ် ၃ နှိပ်ပြီး စတင်ပါ။", "img": ["wb/i0390b07c.jpg"]}, {"ic": "🧽", "t": "Check drain sponge", "tmy": "ရေနုတ် ရေမြှုပ် စစ်", "d": "Clean if dirty.", "dmy": "ညစ်ပတ်လျှင် သန့်ရှင်းပါ။", "img": ["wb/i77275de5.jpg"]}]}$j$::jsonb,15) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$WA-MID$t$,$j${"code": "WA-MID", "title": "Wash · Mid-shift", "tmy": "လျှော်ဖွပ်ခြင်း · အလုပ်ချိန်အတွင်း", "dept": "Wash", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.18–21", "ic": "🫧", "steps": [{"ic": "💧", "t": "Check tank level", "tmy": "ရေကန် ရေမျက်နှာပြင် စစ်", "d": "All 6 + 3 tanks. Record any low level.", "dmy": "ကန် ၆ + ၃ လုံး။ နိမ့်လျှင် မှတ်ပါ။", "img": ["wb/i32fcb6ec.jpg", "wb/i124468f8.jpg"]}, {"ic": "🧪", "t": "Check back water filter", "tmy": "နောက်ဘက် ရေစစ် စစ်", "d": "All 5 + 3 units: normal flow?", "dmy": "ယူနစ် ၅ + ၃ လုံး: စီးဆင်းမှု ပုံမှန်လား?", "img": ["wb/i13b02c58.jpg"]}, {"ic": "👂", "t": "Check machine condition", "tmy": "စက်အခြေအနေ စစ်", "d": "Abnormal sound, leak or alarm?", "dmy": "အသံထူးခြား၊ ယိုစိမ့်၊ အချက်ပေး ရှိလား?", "img": ["wb/i07744669.jpg", "wb/iebfba92c.jpg"]}, {"ic": "🔢", "t": "Confirm correct programme", "tmy": "ပရိုဂရမ် မှန်ကန်ကြောင်း အတည်ပြု", "d": "Match the item and water.", "dmy": "ပစ္စည်းနှင့် ရေအမျိုးအစားကို ကိုက်ညီပါစေ။", "img": ["wb/i8b9f4edb.jpg"]}, {"ic": "🧽", "t": "Check drain sponge", "tmy": "ရေနုတ် ရေမြှုပ် စစ်", "d": "Clean if dirty or blocked.", "dmy": "ညစ်/ပိတ်လျှင် သန့်ရှင်းပါ။", "img": ["wb/i77275de5.jpg"]}]}$j$::jsonb,16) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$WA-END$t$,$j${"code": "WA-END", "title": "Wash · End of shift", "tmy": "လျှော်ဖွပ်ခြင်း · အလုပ်ချိန် ပြီးဆုံးချိန်", "dept": "Wash", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.22–24", "ic": "🫧", "steps": [{"ic": "⏻", "t": "Air compressor: switch off", "tmy": "လေဖိစက်: ပိတ်", "d": "Compressors and air dryer.", "dmy": "လေဖိစက်နှင့် လေအခြောက်ခံစက်။", "img": ["wb/i76d5e956.jpg"]}, {"ic": "🚰", "t": "Release remaining drain water", "tmy": "ကျန်ရေ ထုတ်", "d": "Check drain points.", "dmy": "ရေနုတ်နေရာများ စစ်ပါ။", "img": ["wb/i07744669.jpg"]}, {"ic": "🚰", "t": "Release water from drain pipes", "tmy": "ရေနုတ်ပိုက်မှ ရေထုတ်", "d": "Every drain pipe across the factory.", "dmy": "စက်ရုံတစ်ခုလုံးရှိ ပိုက်တိုင်း။", "img": ["wb/i82dc4e11.jpg"]}, {"ic": "⏻", "t": "Switch off / secure washer", "tmy": "လျှော်စက် ပိတ် / လုံခြုံ", "d": "Machines stopped, area safe.", "dmy": "စက်ရပ်ပြီး နေရာ လုံခြုံပါစေ။", "img": ["wb/iebfba92c.jpg"]}]}$j$::jsonb,17) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$DR-PROG$t$,$j${"code": "DR-PROG", "title": "Dry · Programme chart", "tmy": "အခြောက်ခံခြင်း · ပရိုဂရမ် ဇယား", "dept": "Dry", "also": [], "kind": "Programme chart", "ver": "Work Book", "src": "p.25", "ic": "🔢", "table": {"type": "plain", "cols": ["Prog", "Item"], "groups": [{"g": "Dryer", "rows": [["Prog 1", "Towels"], ["Prog 2", "Attire"], ["Prog 3", "Table cloths & bedsheets"]]}]}}$j$::jsonb,18) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$DR-START$t$,$j${"code": "DR-START", "title": "Dry · Start of shift", "tmy": "အခြောက်ခံခြင်း · အလုပ်စချိန်", "dept": "Dry", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.13–15", "ic": "☀️", "steps": [{"ic": "🔥", "t": "Turn on gas in gas room", "tmy": "ဓာတ်ငွေ့အခန်းတွင် ဓာတ်ငွေ့ဖွင့်", "d": "Open to 50% → wait 10 sec → 100%.", "dmy": "၅၀% ဖွင့် → ၁၀ စက္ကန့် စောင့် → ၁၀၀%။", "img": ["wb/i5f02ee88.jpg"]}, {"ic": "🧹", "t": "Clean lint under tray", "tmy": "ဗန်းအောက် အမျှင် သန့်", "d": "", "dmy": "", "img": ["wb/i769f56ab.jpg"]}, {"ic": "🧹", "t": "Clean & vacuum burner lint", "tmy": "မီးဖိုနေရာ အမျှင် သန့်", "d": "", "dmy": "", "img": ["wb/i999dbe16.jpg"]}, {"ic": "⚠️", "t": "Small grey dryer (60 kg)", "tmy": "မီးခိုးရောင် အခြောက်ခံစက် အငယ် (၆၀ ကီလို)", "d": "DO NOT USE FOR ATTIRE.", "dmy": "ဝတ်စုံအတွက် မသုံးရ။", "img": ["wb/ibe38b863.jpg"], "warn": true}, {"ic": "🔢", "t": "Select correct programme", "tmy": "မှန်ကန်သော ပရိုဂရမ် ရွေး", "d": "See the dryer programme chart.", "dmy": "အခြောက်ခံစက် ပရိုဂရမ်ဇယား ကြည့်ပါ။", "img": ["wb/i4bc10a29.jpg"]}, {"ic": "🧹", "t": "Clean ducting lint", "tmy": "ပိုက်လိုင်း အမျှင် သန့်", "d": "", "dmy": "", "img": ["wb/i8a34f0e6.jpg"]}, {"ic": "🎛️", "t": "Check inverter", "tmy": "Inverter စစ်", "d": "Set to 37.", "dmy": "37 သို့ ထားပါ။", "img": ["wb/if8050ea4.jpg"]}]}$j$::jsonb,19) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$DR-MID$t$,$j${"code": "DR-MID", "title": "Dry · Mid-shift", "tmy": "အခြောက်ခံခြင်း · အလုပ်ချိန်အတွင်း", "dept": "Dry", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.20–21", "ic": "☀️", "steps": [{"ic": "🧹", "t": "Check lint", "tmy": "အမျှင် စစ်", "d": "Under tray and burner area. Clean if needed.", "dmy": "ဗန်းအောက်နှင့် မီးဖိုနေရာ။ လိုလျှင် သန့်ပါ။", "img": ["wb/i769f56ab.jpg"]}, {"ic": "🧹", "t": "Check ducting lint", "tmy": "ပိုက်လိုင်း အမျှင် စစ်", "d": "", "dmy": "", "img": ["wb/i8a34f0e6.jpg"]}]}$j$::jsonb,20) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$DR-END$t$,$j${"code": "DR-END", "title": "Dry · End of shift", "tmy": "အခြောက်ခံခြင်း · အလုပ်ချိန် ပြီးဆုံးချိန်", "dept": "Dry", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.23", "ic": "☀️", "steps": [{"ic": "⏻", "t": "Switch off / secure dryer", "tmy": "အခြောက်ခံစက် ပိတ် / လုံခြုံ", "d": "Dryer and gas safely shut down.", "dmy": "စက်နှင့် ဓာတ်ငွေ့ လုံခြုံစွာ ပိတ်ပါ။", "img": ["wb/i3d5659fd.jpg"]}, {"ic": "🧹", "t": "Clean lint", "tmy": "အမျှင် သန့်", "d": "Under trays and burner area.", "dmy": "ဗန်းအောက်နှင့် မီးဖိုနေရာ။", "img": ["wb/i769f56ab.jpg"]}, {"ic": "🧹", "t": "Clean ducting lint", "tmy": "ပိုက်လိုင်း အမျှင် သန့်", "d": "Leave the area clean.", "dmy": "နေရာ သန့်ရှင်းစွာ ထားခဲ့ပါ။", "img": ["wb/i999dbe16.jpg"]}]}$j$::jsonb,21) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$GA-START$t$,$j${"code": "GA-START", "title": "Gas · Start of shift", "tmy": "ဓာတ်ငွေ့ · အလုပ်စချိန်", "dept": "Gas", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.11–12", "ic": "🔥", "steps": [{"ic": "🧮", "t": "Count gas tong stock", "tmy": "ဓာတ်ငွေ့အိုး ရေတွက်", "d": "Record full / half used / empty.", "dmy": "အပြည့် / တစ်ဝက် / အလွတ် မှတ်ပါ။", "img": ["wb/iec62120a.jpg", "wb/i62c68f7e.jpg"]}, {"ic": "🔗", "t": "Insert gas tong into system", "tmy": "ဓာတ်ငွေ့အိုး တပ်ဆင်", "d": "Make sure it is properly connected.", "dmy": "သေချာ ချိတ်ဆက်ထားကြောင်း စစ်ပါ။", "img": ["wb/i5ae9186d.jpg", "wb/i2793d62a.jpg"]}, {"ic": "🔥", "t": "Open gas valve", "tmy": "ဓာတ်ငွေ့ valve ဖွင့်", "d": "50% → wait 10 sec → 100%.", "dmy": "၅၀% → ၁၀ စက္ကန့် စောင့် → ၁၀၀%။", "img": ["wb/i50a8b5b2.jpg"], "warn": true}, {"ic": "🚨", "t": "Check main fuse box", "tmy": "မိန်း fuse box စစ်", "d": "Alarm / system condition.", "dmy": "အချက်ပေး / စနစ် အခြေအနေ။", "img": ["wb/id674f283.jpg"]}, {"ic": "🚨", "t": "Check behind dryer", "tmy": "အခြောက်ခံစက် နောက် စစ်", "d": "Alarm / system condition.", "dmy": "အချက်ပေး / စနစ် အခြေအနေ။", "img": ["wb/ifb1b0382.jpg"]}]}$j$::jsonb,22) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$GA-MID$t$,$j${"code": "GA-MID", "title": "Gas · Mid-shift", "tmy": "ဓာတ်ငွေ့ · အလုပ်ချိန်အတွင်း", "dept": "Gas", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.19–20", "ic": "🔥", "steps": [{"ic": "🧮", "t": "Update gas tong count", "tmy": "ဓာတ်ငွေ့အိုး အရေအတွက် ပြင်", "d": "Full / half used / empty.", "dmy": "အပြည့် / တစ်ဝက် / အလွတ်။", "img": ["wb/i62c68f7e.jpg"]}, {"ic": "🔥", "t": "Check gas valve", "tmy": "ဓာတ်ငွေ့ valve စစ်", "d": "Still at the right position.", "dmy": "မှန်ကန်သော နေရာတွင် ရှိနေသလား။", "img": ["wb/i2793d62a.jpg", "wb/iec62120a.jpg"]}, {"ic": "🚨", "t": "Check alarm points", "tmy": "အချက်ပေး နေရာများ စစ်", "d": "Main fuse box and behind dryer.", "dmy": "မိန်း fuse box နှင့် အခြောက်ခံစက် နောက်။", "img": ["wb/id674f283.jpg"]}]}$j$::jsonb,23) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$GA-END$t$,$j${"code": "GA-END", "title": "Gas · End of shift", "tmy": "ဓာတ်ငွေ့ · အလုပ်ချိန် ပြီးဆုံးချိန်", "dept": "Gas", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.22", "ic": "🔥", "steps": [{"ic": "🔒", "t": "Close / secure gas system", "tmy": "ဓာတ်ငွေ့စနစ် ပိတ် / လုံခြုံ", "d": "Follow shutdown. Gas safely closed.", "dmy": "ပိတ်နည်းအတိုင်း လုပ်ပါ။ ဓာတ်ငွေ့ လုံခြုံစွာ ပိတ်ပါ။", "img": ["wb/i50a8b5b2.jpg"], "warn": true}]}$j$::jsonb,24) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$TF-PROG$t$,$j${"code": "TF-PROG", "title": "Towel Fold · Programme chart", "tmy": "မျက်နှာသုတ်ပဝါ ခေါက်ခြင်း · ပရိုဂရမ် ဇယား", "dept": "Towel Fold", "also": [], "kind": "Programme chart", "ver": "Work Book", "src": "p.25", "ic": "🔢", "table": {"type": "plain", "cols": ["Machine", "Prog", "Item"], "groups": [{"g": "Towel folder", "rows": [["Gamesail", "Prog 2", "FF BT"], ["CLM", "Prog 2", "Pure BT"], ["CLM", "Prog 3", "FF BT"]]}]}}$j$::jsonb,25) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$TF-START$t$,$j${"code": "TF-START", "title": "Towel Fold · Start of shift", "tmy": "မျက်နှာသုတ်ပဝါ ခေါက်ခြင်း · အလုပ်စချိန်", "dept": "Towel Fold", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.16", "ic": "🧺", "steps": [{"ic": "💨", "t": "Air-clean lint", "tmy": "လေဖြင့် အမျှင် သန့်", "d": "", "dmy": "", "img": ["wb/i3989fdda.jpg"]}, {"ic": "💨", "t": "Release water vapour", "tmy": "ရေငွေ့ ထုတ်", "d": "", "dmy": "", "img": ["wb/i087a9547.jpg"]}, {"ic": "🔢", "t": "Select correct programme", "tmy": "မှန်ကန်သော ပရိုဂရမ် ရွေး", "d": "See the towel folder programme chart.", "dmy": "ပဝါခေါက်စက် ပရိုဂရမ်ဇယား ကြည့်ပါ။", "img": ["wb/i588bf64c.jpg"]}]}$j$::jsonb,26) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$TF-MID$t$,$j${"code": "TF-MID", "title": "Towel Fold · Mid-shift", "tmy": "မျက်နှာသုတ်ပဝါ ခေါက်ခြင်း · အလုပ်ချိန်အတွင်း", "dept": "Towel Fold", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.21", "ic": "🧺", "steps": [{"ic": "💨", "t": "Check lint / water vapour", "tmy": "အမျှင် / ရေငွေ့ စစ်", "d": "Clean lint, release vapour as needed.", "dmy": "အမျှင် သန့်ပြီး လိုလျှင် ရေငွေ့ထုတ်ပါ။", "img": ["wb/i087a9547.jpg", "wb/i3989fdda.jpg"]}]}$j$::jsonb,27) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$TF-END$t$,$j${"code": "TF-END", "title": "Towel Fold · End of shift", "tmy": "မျက်နှာသုတ်ပဝါ ခေါက်ခြင်း · အလုပ်ချိန် ပြီးဆုံးချိန်", "dept": "Towel Fold", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.24", "ic": "🧺", "steps": [{"ic": "🧹", "t": "Clean machine", "tmy": "စက် သန့်ရှင်း", "d": "Remove lint, release water vapour.", "dmy": "အမျှင် ဖယ်ပြီး ရေငွေ့ ထုတ်ပါ။", "img": ["wb/i087a9547.jpg", "wb/i3989fdda.jpg"]}]}$j$::jsonb,28) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$IR-START$t$,$j${"code": "IR-START", "title": "Ironing · Start of shift", "tmy": "မီးပူတိုက်ခြင်း · အလုပ်စချိန်", "dept": "Ironing", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.15–16", "ic": "♨️", "steps": [{"ic": "💧", "t": "Check steamer box water level", "tmy": "ရေနွေးငွေ့ဘူး ရေပမာဏ စစ်", "d": "Enough water?", "dmy": "ရေ လုံလောက်လား?", "img": ["wb/i5c1f3e69.jpg"]}, {"ic": "♨️", "t": "Start steamer box", "tmy": "ရေနွေးငွေ့ဘူး ဖွင့်", "d": "For presser and ironer.", "dmy": "ဖိစက်နှင့် မီးပူစက်အတွက်။", "img": ["wb/if3f542c4.jpg"]}, {"ic": "♨️", "t": "Start ironer", "tmy": "မီးပူစက် ဖွင့်", "d": "", "dmy": "", "img": ["wb/if631ea98.jpg"]}]}$j$::jsonb,29) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$IR-END$t$,$j${"code": "IR-END", "title": "Ironing · End of shift", "tmy": "မီးပူတိုက်ခြင်း · အလုပ်ချိန် ပြီးဆုံးချိန်", "dept": "Ironing", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.24", "ic": "♨️", "steps": [{"ic": "🔒", "t": "Check steamer box", "tmy": "ရေနွေးငွေ့ဘူး စစ်", "d": "Safely shut down, water OK.", "dmy": "လုံခြုံစွာ ပိတ်ပြီး ရေ အဆင်ပြေ။", "img": ["wb/if3f542c4.jpg"]}]}$j$::jsonb,30) on conflict (code) do nothing;
insert into manuals(code,doc,sort) values ($t$CL-END$t$,$j${"code": "CL-END", "title": "Cleaning · End of shift", "tmy": "သန့်ရှင်းရေး · အလုပ်ချိန် ပြီးဆုံးချိန်", "dept": "Cleaning", "also": [], "kind": "Machine SOP", "ver": "Work Book", "src": "p.24", "ic": "🧹", "steps": [{"ic": "🧹", "t": "Final housekeeping check", "tmy": "နောက်ဆုံး သန့်ရှင်းရေး စစ်", "d": "Clean, dry, no hazards.", "dmy": "သန့်၊ ခြောက်၊ အန္တရာယ် မရှိ။", "img": ["wb/i9cb8e308.jpg"]}]}$j$::jsonb,31) on conflict (code) do nothing;

-- ═════════ 004_pin_login.sql ═════════
-- LTP Factory Superapp — name + 4-digit PIN login. Run after 003_seed.sql. Safe to re-run.
-- How it works: the login screen calls pin_login(name id, PIN). If the PIN is right, the database hands back
-- that person's long random password and the app signs in with it. 5 wrong PINs lock that name for 15 minutes.
create extension if not exists pgcrypto with schema extensions;

alter table staff_secret add column if not exists must_change boolean not null default true;

create or replace function pin_login(p_id uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s staff_secret; st staff; em text;
begin
  select * into st from staff where id = p_id and active;
  if not found then return jsonb_build_object('ok', false, 'why', 'not_found'); end if;
  select * into s from staff_secret where staff_id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'no_pin'); end if;
  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('ok', false, 'why', 'locked', 'until', s.locked_until);
  end if;
  if s.pin_hash <> crypt(p_pin, s.pin_hash) then
    update staff_secret set fails = fails + 1,
      locked_until = case when fails + 1 >= 5 then now() + interval '15 minutes' else null end
      where staff_id = p_id;
    return jsonb_build_object('ok', false, 'why', 'wrong', 'left', greatest(0, 4 - s.fails));
  end if;
  update staff_secret set fails = 0, locked_until = null where staff_id = p_id;
  select email into em from auth.users where id = p_id;
  return jsonb_build_object('ok', true, 'email', em, 'pw', s.login_pw, 'must_change', s.must_change);
end $$;
revoke all on function pin_login(uuid, text) from public;
grant execute on function pin_login(uuid, text) to anon, authenticated;

-- signed-in person changes their own PIN (first login, or any time)
create or replace function change_my_pin(p_old text, p_new text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_new !~ '^\d{4}$' then raise exception 'PIN must be 4 digits'; end if;
  update staff_secret set pin_hash = crypt(p_new, gen_salt('bf')), must_change = false, fails = 0, locked_until = null
   where staff_id = auth.uid() and pin_hash = crypt(p_old, pin_hash);
  return found;
end $$;
revoke all on function change_my_pin(text, text) from public;
grant execute on function change_my_pin(text, text) to authenticated;

-- used only by the staff-admin function (service role): set someone's PIN, they must change it at next login
create or replace function admin_set_pin(p_id uuid, p_pin text, p_pw text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin !~ '^\d{4}$' then raise exception 'PIN must be 4 digits'; end if;
  insert into staff_secret(staff_id, pin_hash, login_pw, must_change)
  values (p_id, crypt(p_pin, gen_salt('bf')), coalesce(p_pw, encode(gen_random_bytes(24), 'base64')), true)
  on conflict (staff_id) do update set pin_hash = excluded.pin_hash, must_change = true, fails = 0, locked_until = null,
    login_pw = coalesce(p_pw, staff_secret.login_pw);
end $$;
revoke all on function admin_set_pin(uuid, text, text) from public, anon, authenticated;
grant execute on function admin_set_pin(uuid, text, text) to service_role;

-- ═════════ 005_amendments.sql ═════════
-- LTP Factory Superapp — amendments. Run after 004_pin_login.sql. Safe to re-run.
-- Staff can fix their own entries straight away (Supervisor+ can fix anyone's).
-- Every fix made from the app is marked in the row itself (amended_at / amended_by / amend_count)
-- and the before + after copy is kept in edit_history, so nothing is silently overwritten.
-- Changes made by the server itself (DO reader, Drive sync) are not counted as amendments.

create table if not exists edit_history (
  id      bigserial primary key,
  tbl     text not null,
  row_key text not null,
  before  jsonb not null,
  after   jsonb not null,
  changed text[] not null,                    -- which fields changed, e.g. {data} or {outlet,session}
  by      uuid references staff(id),
  at      timestamptz not null default now()
);
create index if not exists edit_history_row on edit_history(tbl, row_key);
alter table edit_history enable row level security;
drop policy if exists "read" on edit_history;
create policy "read" on edit_history for select to authenticated using (by = auth.uid() or my_level() >= 2);
-- no insert/update/delete policies: only the trigger below writes here, and history can't be edited

do $$ declare t text; begin
  foreach t in array array['entries','checks','dryer_loads','exports','dos','sku_counts','stock_counts'] loop
    execute format('alter table %I add column if not exists amended_at  timestamptz', t);
    execute format('alter table %I add column if not exists amended_by  uuid references staff(id)', t);
    execute format('alter table %I add column if not exists amend_count int not null default 0', t);
  end loop; end $$;

-- TG_ARGV lists normal workflow fields that are NOT amendments (e.g. a dryer being unloaded)
create or replace function mark_amended() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  skip text[] := array['amended_at','amended_by','amend_count'] || coalesce(TG_ARGV::text[], '{}');
  o jsonb; n jsonb; diff text[];
begin
  if auth.uid() is null then return new; end if;            -- server jobs: not an amendment
  -- who first saved it and when can never be changed from the app
  new."by" := old."by";
  new.created_at := old.created_at;
  o := to_jsonb(old) - skip;
  n := to_jsonb(new) - skip;
  if o = n then return new; end if;                         -- only workflow fields changed
  select array_agg(k order by k) into diff from jsonb_object_keys(n) k where n->k is distinct from o->k;
  new.amended_at := now();
  new.amended_by := auth.uid();
  new.amend_count := coalesce(old.amend_count, 0) + 1;
  insert into edit_history(tbl, row_key, before, after, changed, by)
  values (TG_TABLE_NAME, coalesce(to_jsonb(old)->>'id', to_jsonb(old)->>'count_date'), to_jsonb(old), to_jsonb(new), diff, auth.uid());
  return new;
end $$;

drop trigger if exists amend on entries;      create trigger amend before update on entries      for each row execute function mark_amended();
drop trigger if exists amend on checks;       create trigger amend before update on checks       for each row execute function mark_amended();
drop trigger if exists amend on dryer_loads;  create trigger amend before update on dryer_loads  for each row execute function mark_amended('done_at');
drop trigger if exists amend on exports;      create trigger amend before update on exports      for each row execute function mark_amended();
drop trigger if exists amend on dos;          create trigger amend before update on dos          for each row execute function mark_amended('replaced','state','conf','drive_status');
drop trigger if exists amend on sku_counts;   create trigger amend before update on sku_counts   for each row execute function mark_amended();
drop trigger if exists amend on stock_counts; create trigger amend before update on stock_counts for each row execute function mark_amended();

-- ═════════ 006_grants.sql ═════════
-- LTP Factory Superapp — table access for signed-in users. Run after 005_amendments.sql. Safe to re-run.
-- New Supabase projects don't open tables to the app by default. Signed-in users get table access here;
-- the Row Level Security rules in 002/005 still decide exactly which rows each person can see or change.
-- People who are not signed in get nothing except the login name list and pin_login (granted in 002/004).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on staff_secret from anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

-- ═════════ 007_service_grants.sql ═════════
-- LTP Factory Superapp — let the server functions (staff-admin, later the DO reader and Drive sync) use the tables.
-- Run after 006_grants.sql. Safe to re-run. service_role never reaches phones; it only runs on Supabase.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

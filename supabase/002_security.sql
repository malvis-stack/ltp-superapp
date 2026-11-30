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

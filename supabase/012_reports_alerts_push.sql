-- LTP Factory Superapp — reports history, gas emergency alerts, phone alarms, real storage figures. Run once. Safe to re-run.

-- ───────── numbers typed into entries (blank or odd text counts as nothing) ─────────
create or replace function num_(t text) returns numeric language sql immutable as $$
  select nullif(regexp_replace(coalesce(t,''), '[^0-9.]', '', 'g'), '')::numeric
$$;

-- ───────── Reports: one row per work day (Day / Week / Month and the Monday email) ─────────
-- washers = {washer: loads}; the app turns washers into kg with Settings → washer sizes.
create or replace function report_days(d_from date, d_to date)
returns table(day date, imp numeric, pck numeric, dry bigint, washers jsonb, lpg numeric)
language sql stable set search_path = public as $$
  with e as (
    select work_date as d, dept, data, created_at from entries
    where not void and work_date between d_from and d_to),
  w as (
    select d, jsonb_object_agg(washer, n) as washers from (
      select d, coalesce(data->>'washer', '') as washer, count(*) as n from e where dept = 'was' group by 1, 2) x
    group by d),
  g as (
    select distinct on (d) d, num_(data->>'Used today') as lpg from e
    where dept = 'gas' and data->>'kind' = 'lpg' order by d, created_at desc)
  select x.d,
    coalesce(sum(num_(x.data->>'BAGS')) filter (where x.dept = 'imp'), 0),
    coalesce(sum(coalesce(num_(x.data->>'BAGS'),0) + coalesce(num_(x.data->>'TROLLEY'),0) + coalesce(num_(x.data->>'HANGERS'),0)) filter (where x.dept = 'pck'), 0),
    count(*) filter (where x.dept = 'dry'),
    coalesce(w.washers, '{}'::jsonb),
    coalesce(g.lpg, 0)
  from e x left join w on w.d = x.d left join g on g.d = x.d
  group by x.d, w.washers, g.lpg
  order by x.d
$$;
grant execute on function report_days(date, date) to authenticated, service_role;

-- ───────── Gas emergency: logged, shown on every phone, pushed to supervisors, emailed ─────────
create table if not exists alerts (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null default 'gas',
  note       text,
  by         uuid references staff(id) default auth.uid(),
  at         timestamptz not null default now(),
  closed_at  timestamptz,
  closed_by  uuid references staff(id),
  close_note text,
  pushed_at  timestamptz,                 -- set by the push function
  mailed_at  timestamptz                  -- set by the Drive Sync
);
alter table alerts enable row level security;
drop policy if exists "read"  on alerts;
drop policy if exists "add"   on alerts;
drop policy if exists "close" on alerts;
create policy "read"  on alerts for select to authenticated using (is_active());
create policy "add"   on alerts for insert to authenticated with check (is_active() and by = auth.uid());
create policy "close" on alerts for update to authenticated using (my_level() >= 2) with check (my_level() >= 2);
grant select, insert, update on alerts to authenticated;
grant all on alerts to service_role;

-- ───────── Phone alarms (web push) ─────────
-- One row per phone/browser. A shared phone belongs to whoever logged in on it last.
create table if not exists push_subs (
  endpoint   text primary key,
  staff_id   uuid not null references staff(id) on delete cascade,
  sub        jsonb not null,
  ua         text,
  updated_at timestamptz not null default now()
);
alter table push_subs enable row level security;   -- no policies: only the functions below and the service role touch it
grant all on push_subs to service_role;

create or replace function save_push(p_sub jsonb, p_ua text default null) returns void
language sql security definer set search_path = public as $$
  insert into push_subs(endpoint, staff_id, sub, ua)
  select p_sub->>'endpoint', auth.uid(), p_sub, p_ua where is_active() and p_sub->>'endpoint' is not null
  on conflict (endpoint) do update set staff_id = excluded.staff_id, sub = excluded.sub, ua = excluded.ua, updated_at = now()
$$;
grant execute on function save_push(jsonb, text) to authenticated;

-- 0 = nothing sent yet · 1 = "due soon" sent · 2 = "due now" sent
alter table dryer_loads add column if not exists push_stage int not null default 0;

-- ───────── Settings → Storage & clean-up: real figures (Superadmin only) ─────────
create or replace function storage_stats() returns jsonb
language sql stable security definer set search_path = public, storage as $$
  select case when my_level() >= 4 then jsonb_build_object(
    'total', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where bucket_id = 'photos'),
    'kinds', (select coalesce(jsonb_object_agg(k, jsonb_build_object('n', n, 'bytes', b)), '{}'::jsonb) from (
        select coalesce(p.kind, case when o.name like 'manuals/%' then 'manual' else 'other' end) as k,
               count(*) as n, coalesce(sum((o.metadata->>'size')::bigint), 0) as b
        from storage.objects o left join photos p on o.name = p.id::text || '.jpg'
        where o.bucket_id = 'photos' group by 1) x),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('d', photo_date, 'n', n, 'bytes', b, 'saved', s) order by photo_date), '[]'::jsonb) from (
        select p.photo_date, count(*) as n, coalesce(sum((o.metadata->>'size')::bigint), 0) as b,
               count(*) filter (where p.drive_status = 'saved') as s
        from photos p left join storage.objects o on o.bucket_id = 'photos' and o.name = p.id::text || '.jpg'
        where p.kind in ('task', 'packing') and not p.cleared group by 1) y)
  ) end
$$;
grant execute on function storage_stats() to authenticated;

select 'reports, alerts, phone alarms and storage ready' as result;

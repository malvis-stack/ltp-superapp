-- 017: fewer requests (Supabase "Log ingestion" quota: one log line per request).
-- Needs 016 (changed_at). Safe to run more than once. Run it in Supabase → SQL Editor.
--
-- pull_changes(p): everything a phone refreshes, in ONE request instead of six.
--   p = { "tables": { "<table>": "<changed_at cursor>" | null, ... },
--         "from": day, "dd": delivery day, "d14": day, "d62": day, "d120": day }
--   null cursor = full read (live rows only); a cursor = rows changed after it (void / cleared / done included,
--   so the phone can drop them). Runs as the caller, so the usual row security applies.
-- sync_waiting(): what the Drive Sync needs to know every minute, in ONE request.

create or replace function pull_changes(p jsonb) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  t jsonb := coalesce(p->'tables', '{}'::jsonb);
  f date := (p->>'from')::date;
  dd date := (p->>'dd')::date;
  r jsonb := '{}'::jsonb;
  c timestamptz;
begin
  if t ? 'entries' then c := (t->>'entries')::timestamptz;
    r := r || jsonb_build_object('entries', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from entries x
      where (x.work_date >= f or x.delivery_date >= f) and (case when c is null then not x.void else x.changed_at > c end))); end if;
  if t ? 'exports' then c := (t->>'exports')::timestamptz;
    r := r || jsonb_build_object('exports', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from exports x
      where x.delivery_date = dd and (case when c is null then not x.void else x.changed_at > c end))); end if;
  if t ? 'dryer_loads' then c := (t->>'dryer_loads')::timestamptz;
    r := r || jsonb_build_object('dryer_loads', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from dryer_loads x
      where x.started_at >= now() - interval '3 days' and (case when c is null then x.done_at is null else x.changed_at > c end))); end if;
  if t ? 'checks' then c := (t->>'checks')::timestamptz;
    r := r || jsonb_build_object('checks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from checks x
      where x.work_date >= f and (c is null or x.changed_at > c))); end if;
  if t ? 'photos' then c := (t->>'photos')::timestamptz;
    r := r || jsonb_build_object('photos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from photos x
      where x.photo_date >= f and (case when c is null then not x.cleared else x.changed_at > c end))); end if;
  if t ? 'alerts' then
    r := r || jsonb_build_object('alerts', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc), '[]') from alerts x
      where x.closed_at is null and x.at >= now() - interval '12 hours')); end if;
  if t ? 'dos' then c := (t->>'dos')::timestamptz;
    r := r || jsonb_build_object('dos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from dos x
      where x.do_date >= (p->>'d14')::date and (case when c is null then not x.void else x.changed_at > c end))); end if;
  if t ? 'do_resolutions' then c := (t->>'do_resolutions')::timestamptz;
    r := r || jsonb_build_object('do_resolutions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from do_resolutions x
      where c is null or x.changed_at > c)); end if;
  if t ? 'sku_counts' then c := (t->>'sku_counts')::timestamptz;
    r := r || jsonb_build_object('sku_counts', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from sku_counts x
      where x.count_date >= (p->>'d62')::date and (c is null or x.changed_at > c))); end if;
  if t ? 'stock_counts' then c := (t->>'stock_counts')::timestamptz;
    r := r || jsonb_build_object('stock_counts', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from stock_counts x
      where x.count_date >= (p->>'d120')::date and (c is null or x.changed_at > c))); end if;
  return r;
end $$;
grant execute on function pull_changes(jsonb) to authenticated;

create or replace function sync_waiting() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'photos', exists (select 1 from photos where drive_status = 'pending'),
    'sched',  exists (select 1 from schedule_exports where drive_status = 'pending'),
    'mail',   exists (select 1 from alerts where mailed_at is null),
    'push',   exists (select 1 from dryer_loads
                      where done_at is null and due_at is not null and push_stage < 2
                        and due_at <= now() + make_interval(mins => coalesce((select (value #>> '{}')::numeric::int from app_config where key = 'dryWarn'), 5))
                        and due_at >= now() - interval '6 hours')
           or exists (select 1 from alerts where pushed_at is null and closed_at is null and at >= now() - interval '1 hour'))
$$;
revoke all on function sync_waiting() from public, anon, authenticated;
grant execute on function sync_waiting() to service_role;

select 'fewer requests ready' as result;

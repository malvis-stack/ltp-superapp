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

-- Fix: "by" must be quoted inside the amendment trigger. Also removes the one TEST entry made while checking logins.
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
delete from edit_history where row_key in (select id::text from entries where outlet = 'TEST');
delete from entries where outlet = 'TEST';
select 'fixed' as result;

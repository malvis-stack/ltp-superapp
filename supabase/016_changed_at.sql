-- 016: "last changed" time on the busy tables, so each phone downloads only
-- what changed since its last refresh instead of the whole day every 20 seconds
-- (that was the egress warning). Safe to run more than once.
-- Run it in Supabase → SQL Editor.

create or replace function touch_changed_at() returns trigger
language plpgsql as $$
begin
  new.changed_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['entries','exports','dryer_loads','checks','photos',
                           'dos','do_resolutions','sku_counts','stock_counts'] loop
    execute format('alter table %I add column if not exists changed_at timestamptz not null default now()', t);
    execute format('create index if not exists %I on %I (changed_at)', t || '_changed', t);
    execute format('drop trigger if exists touch_changed on %I', t);
    execute format('create trigger touch_changed before update on %I for each row execute function touch_changed_at()', t);
  end loop;
end $$;

select 'phones now download only what changed' as result;

-- LTP Factory Superapp — Roster builder → Google Sheets. Run once. Safe to re-run.
-- Each "Publish" from the Roster builder leaves one row here; the LTP Drive Sync script writes it into
-- PHSB / 16. WORK SCHEDULE / <yyyy-mm MONTH> / Work Schedule — <Month yyyy> (same workbook and tabs as before) and marks it saved.
create table if not exists schedule_exports (
  id           uuid primary key default gen_random_uuid(),
  payload      jsonb not null,                 -- {year, month, tabName, rows, headerRows, …} exactly as the Roster builder sends it
  by           uuid references staff(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  drive_status text not null default 'pending',  -- pending | saved | failed
  drive_url    text
);
alter table schedule_exports enable row level security;
drop policy if exists "read" on schedule_exports;
drop policy if exists "add"  on schedule_exports;
create policy "read" on schedule_exports for select to authenticated using (can_roster() or my_level() >= 3);
create policy "add"  on schedule_exports for insert to authenticated with check (can_roster() or my_level() >= 3);
grant select, insert on schedule_exports to authenticated;
grant all on schedule_exports to service_role;
select 'schedule exports ready' as result;

-- LTP Factory Superapp — "Report a problem" (soft launch feedback). Run once. Safe to re-run.
-- Anyone signed in can report; they see their own reports. Managers and the Superadmin see all and mark them fixed.
create table if not exists problems (
  id         uuid primary key default gen_random_uuid(),
  by         uuid not null references staff(id) default auth.uid(),
  screen     text,                       -- which screen they were on
  note       text not null,
  photo_id   uuid,                       -- optional screenshot or photo
  status     text not null default 'open',   -- open | fixed
  reply      text,
  fixed_by   uuid references staff(id),
  fixed_at   timestamptz,
  created_at timestamptz not null default now()
);
alter table problems enable row level security;
drop policy if exists "read" on problems;
drop policy if exists "add" on problems;
drop policy if exists "fix" on problems;
create policy "read" on problems for select to authenticated using (by = auth.uid() or my_level() >= 3);
create policy "add"  on problems for insert to authenticated with check (is_active() and by = auth.uid());
create policy "fix"  on problems for update to authenticated using (my_level() >= 3) with check (my_level() >= 3);
grant select, insert, update on problems to authenticated;
grant all on problems to service_role;
select 'problems table ready' as result;

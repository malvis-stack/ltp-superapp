-- LTP Factory Superapp — audit round 3: who may save what. Run once. Safe to re-run.

-- 1. Settings → Machines & lists is open to Supervisors in the app, but only Managers could save it.
--    Supervisors may now save exactly those settings; everything else in app_config stays Manager+.
drop policy if exists "write" on app_config;
create policy "write" on app_config for all to authenticated
  using (my_level() >= 3 or (my_level() >= 2 and key = any (array['lorries','importOutlets','importFields','washers','programs',
         'washItems','comboItems','dryers','attOutlets','pumps','lpgFields','washerKg','dryMins','dryWarn','lpgKg'])))
  with check (my_level() >= 3 or (my_level() >= 2 and key = any (array['lorries','importOutlets','importFields','washers','programs',
         'washItems','comboItems','dryers','attOutlets','pumps','lpgFields','washerKg','dryMins','dryWarn','lpgKg'])));

-- 2. Shared work on the floor: anyone on shift may finish a dryer load someone else started, and re-tick a
--    sorting check or checklist item someone else ticked. Before, the database quietly refused it, so the load
--    came back as "running" (and kept ringing). Who first saved it never changes, and every change made after
--    the first save is still recorded in edit_history with the name of whoever made it.
drop policy if exists "fix" on dryer_loads;
create policy "fix" on dryer_loads for update to authenticated using (is_active()) with check (is_active());
drop policy if exists "fix" on checks;
create policy "fix" on checks for update to authenticated using (is_active()) with check (is_active());

select 'shared work rules ready' as result;

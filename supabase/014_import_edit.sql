-- LTP Factory Superapp — Import corrections by the floor team. Run once in Supabase → SQL Editor. Safe to re-run.
-- Import is shared work: whoever is on the lorry can fix or undo a wrong Import row, not only the person who keyed it.
-- Every change is still logged in edit_history with the name of who changed it (005_amendments.sql).
-- Other departments keep the old rule: your own rows, or Supervisor and above.
drop policy if exists "fix" on entries;
create policy "fix" on entries for update to authenticated
  using (is_active() and (by = auth.uid() or my_level() >= 2 or dept = 'imp'))
  with check (is_active());
select 'Import rows can now be fixed by any active staff' as result;

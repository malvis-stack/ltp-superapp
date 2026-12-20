-- 015: keep photos in the app for a week.
-- Settings → Storage & clean-up now clears EVERY kind of photo (task, packing,
-- DO, problem) once it is older than 7 days and already copied to Google Drive.
-- This adds the figures that screen needs: photos still in the app, by day and kind.
-- Safe to run more than once. Run it in Supabase → SQL Editor.

create or replace function storage_week() returns jsonb
language sql stable security definer set search_path = public, storage as $$
  select case when my_level() >= 4 then jsonb_build_object(
    'total', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where bucket_id = 'photos'),
    'manuals', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects
                where bucket_id = 'photos' and name like 'manuals/%'),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('d', photo_date, 'k', kind, 'n', n, 'bytes', b, 'saved', s, 'sb', sb)
                                       order by photo_date, kind), '[]'::jsonb) from (
        select p.photo_date, p.kind, count(*) as n,
               coalesce(sum((o.metadata->>'size')::bigint), 0) as b,
               count(*) filter (where p.drive_status = 'saved') as s,
               coalesce(sum((o.metadata->>'size')::bigint) filter (where p.drive_status = 'saved'), 0) as sb
        from photos p join storage.objects o on o.bucket_id = 'photos' and o.name = p.id::text || '.jpg'
        where not p.cleared group by 1, 2) y)
  ) end
$$;
grant execute on function storage_week() to authenticated;

select 'photo clean-up by week ready' as result;

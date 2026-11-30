-- LTP Factory Superapp — table access for signed-in users. Run after 005_amendments.sql. Safe to re-run.
-- New Supabase projects don't open tables to the app by default. Signed-in users get table access here;
-- the Row Level Security rules in 002/005 still decide exactly which rows each person can see or change.
-- People who are not signed in get nothing except the login name list and pin_login (granted in 002/004).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on staff_secret from anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

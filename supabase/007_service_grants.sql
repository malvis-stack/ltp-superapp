-- LTP Factory Superapp — let the server functions (staff-admin, later the DO reader and Drive sync) use the tables.
-- Run after 006_grants.sql. Safe to re-run. service_role never reaches phones; it only runs on Supabase.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- Newer Supabase projects need explicit grants for the server-side (service_role) key,
-- which the teacher edge function uses to create student accounts.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
grant usage, select on all sequences in schema public to authenticated;

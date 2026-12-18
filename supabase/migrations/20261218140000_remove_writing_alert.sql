-- RGN_IELTS · remove the writing email alert (added in 20261218130000_writing_alert).
-- The teacher marks every writing personally, so no alert or automatic marking is wanted.
-- Removes the trigger, its function, the alert_sent_at column, and the pg_net extension,
-- which nothing else in the project uses. The extension is only dropped if that is still true.

drop trigger if exists writing_submitted_alert on public.writing;
drop function if exists public.writing_submitted_alert();
alter table public.writing drop column if exists alert_sent_at;

do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname not in ('net', 'extensions', 'pg_catalog', 'information_schema')
      and p.prosrc ilike '%net.http_%'
  ) and not exists (
    select 1 from information_schema.tables
    where table_schema = 'supabase_functions' and table_name = 'hooks'
  ) then
    drop extension if exists pg_net;
  end if;
end $$;

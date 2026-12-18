-- RGN_IELTS · email the teacher when a student submits a writing (Task 1 report or Task 2 essay).
-- A trigger on public.writing calls the "writing-alert" edge function, which reads the row itself
-- and sends the email through Resend. The call is queued by pg_net and runs after the student's
-- save has finished, so a slow or failing email never blocks or breaks a submission.

create extension if not exists pg_net with schema extensions;

-- when the alert for the current submission went out (stops duplicate emails)
alter table public.writing add column if not exists alert_sent_at timestamptz;

create or replace function public.writing_submitted_alert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.submitted_at is not null
     and (tg_op = 'INSERT' or old.submitted_at is null or old.submitted_at is distinct from new.submitted_at) then
    begin
      perform net.http_post(
        url := 'https://qgacxnpensibnlckvjyb.supabase.co/functions/v1/writing-alert',
        body := jsonb_build_object('id', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        timeout_milliseconds := 10000
      );
    exception when others then
      raise warning 'writing alert not queued: %', sqlerrm;  -- never stop the submission
    end;
  end if;
  return null;
end $$;

revoke all on function public.writing_submitted_alert() from public, anon, authenticated;

drop trigger if exists writing_submitted_alert on public.writing;
create trigger writing_submitted_alert
  after insert or update of submitted_at on public.writing
  for each row execute function public.writing_submitted_alert();

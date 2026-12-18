-- RGN_IELTS · problem reports: students flag a problem (with the page, exercise and their answers);
-- the teacher sees them in the teacher area, marks them fixed and can reply.

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page text not null default '',
  unit int,
  section text,
  ex text,
  context jsonb not null default '{}'::jsonb,
  message text not null check (char_length(message) between 3 and 2000),
  image text,
  status text not null default 'open' check (status in ('open', 'fixed')),
  reply text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists reports_status_idx on public.reports (status, created_at desc);
create index if not exists reports_student_idx on public.reports (student_id, created_at desc);
alter table public.reports enable row level security;

-- at most 20 reports a day per student
create or replace function public.reports_today()
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.reports where student_id = auth.uid() and created_at > now() - interval '1 day'
$$;

drop policy if exists reports_teacher on public.reports;
create policy reports_teacher on public.reports for all to authenticated
  using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists reports_student_read on public.reports;
create policy reports_student_read on public.reports for select to authenticated
  using (student_id = auth.uid());
drop policy if exists reports_student_add on public.reports;
create policy reports_student_add on public.reports for insert to authenticated
  with check (student_id = auth.uid() and status = 'open' and reply is null and resolved_at is null
              and exists (select 1 from public.students s where s.user_id = auth.uid() and s.active)
              and public.reports_today() < 20);

revoke all on public.reports from anon;
grant select, insert, update, delete on public.reports to authenticated;
revoke all on function public.reports_today() from public, anon;
grant execute on function public.reports_today() to authenticated;

-- screenshots: private bucket, paths are <student id>/<file>; students add to their own folder, the teacher reads
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reports', 'reports', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists rgn_reports_teacher on storage.objects;
create policy rgn_reports_teacher on storage.objects for all to authenticated
  using (bucket_id = 'reports' and public.is_teacher())
  with check (bucket_id = 'reports' and public.is_teacher());
drop policy if exists rgn_reports_student_add on storage.objects;
create policy rgn_reports_student_add on storage.objects for insert to authenticated
  with check (bucket_id = 'reports' and (storage.foldername(name))[1] = auth.uid()::text);

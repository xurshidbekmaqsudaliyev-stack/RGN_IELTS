-- RGN_IELTS · extra homework with uploaded files (interactive HTML tests, audio, PDFs, documents).

-- 1. Assignments can be unit homework (as before) or extra homework built from files.
alter table public.assignments add column if not exists kind text not null default 'unit';
alter table public.assignments add column if not exists note text not null default '';
alter table public.assignments add column if not exists files jsonb not null default '[]'::jsonb;
alter table public.assignments alter column unit drop not null;
alter table public.assignments drop constraint if exists assignments_unit_check;
alter table public.assignments drop constraint if exists assignments_kind_check;
alter table public.assignments add constraint assignments_kind_check check (
  (kind = 'unit' and unit between 1 and 21) or (kind = 'extra' and unit is null));

-- 2. A student records progress on an extra homework file: the score from an interactive
--    test, or "done" (0 / 0) for a document or audio. The first row is the recorded score.
create or replace function public.record_extra(p_assignment uuid, p_key text, p_score int default 0, p_total int default 0)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.assignments;
  f record;
begin
  if not exists (select 1 from public.students where user_id = auth.uid() and active) then
    raise exception 'Only students can record homework';
  end if;
  select * into a from public.assignments
   where id = p_assignment and group_id = public.my_group() and kind = 'extra';
  if not found then raise exception 'Homework not found'; end if;
  if not (p_key = any (a.reqs)) then raise exception 'Unknown homework item'; end if;
  if not a.allow_late and now() > a.due_at then raise exception 'The deadline has passed'; end if;
  p_total := greatest(0, least(coalesce(p_total, 0), 500));
  p_score := greatest(0, least(coalesce(p_score, 0), p_total));
  insert into public.attempts (student_id, assignment_id, unit, ex, score, total)
  values (auth.uid(), a.id, 0, p_key, p_score, p_total);
  select t.score, t.total, t.created_at into f from public.attempts t
   where t.student_id = auth.uid() and t.assignment_id = a.id and t.ex = p_key
   order by t.created_at limit 1;
  return jsonb_build_object('score', f.score, 'total', f.total, 'first_at', f.created_at);
end $$;
revoke all on function public.record_extra(uuid, text, int, int) from public, anon;
grant execute on function public.record_extra(uuid, text, int, int) to authenticated;

-- 3. Private file storage. Paths are <group id>/<homework id>/<file>.
--    The teacher manages everything; a student can only read their own group's files.
insert into storage.buckets (id, name, public, file_size_limit)
values ('homework', 'homework', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists rgn_homework_teacher on storage.objects;
create policy rgn_homework_teacher on storage.objects for all to authenticated
  using (bucket_id = 'homework' and public.is_teacher())
  with check (bucket_id = 'homework' and public.is_teacher());

drop policy if exists rgn_homework_student on storage.objects;
create policy rgn_homework_student on storage.objects for select to authenticated
  using (bucket_id = 'homework' and (storage.foldername(name))[1] = public.my_group()::text);

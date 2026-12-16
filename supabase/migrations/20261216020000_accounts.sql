-- RGN_IELTS · accounts, groups, homework and results.
-- Security: every table has row-level security. Students can only read their own
-- data and their own group's homework. Teachers (listed in public.teachers) can read
-- and manage everything. Student accounts are created by the "teacher" edge function.

create table if not exists public.teachers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.students (
  user_id uuid primary key references auth.users (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete restrict,
  display_name text not null,
  username text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists students_group_idx on public.students (group_id);

create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  unit int not null check (unit between 1 and 21),
  sections text[] not null default '{}',
  title text not null default '',
  due_at timestamptz not null,
  allow_late boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists assignments_group_idx on public.assignments (group_id, due_at);

-- one row per check; the first row per (student, assignment, ex) is the recorded score
create table if not exists public.attempts (
  id bigint generated always as identity primary key,
  student_id uuid not null references auth.users (id) on delete cascade,
  assignment_id uuid references public.assignments (id) on delete set null,
  unit int not null,
  ex text not null,
  responses jsonb not null default '{}'::jsonb,
  results jsonb not null default '{}'::jsonb,
  score int not null default 0,
  total int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists attempts_student_idx on public.attempts (student_id, unit, ex, created_at);
create index if not exists attempts_assignment_idx on public.attempts (assignment_id);

create table if not exists public.writing (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users (id) on delete cascade,
  assignment_id uuid references public.assignments (id) on delete set null,
  unit int not null,
  task text not null check (task in ('task1', 'task2')),
  body text not null default '',
  words int not null default 0,
  submitted_at timestamptz,
  marks jsonb not null default '{}'::jsonb,
  comment text not null default '',
  marked_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (student_id, assignment_id, task)
);

-- helpers -----------------------------------------------------------------
create or replace function public.is_teacher()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.teachers where user_id = auth.uid())
$$;

create or replace function public.my_group()
returns uuid language sql stable security definer set search_path = public as $$
  select group_id from public.students where user_id = auth.uid() and active
$$;

-- row-level security ------------------------------------------------------
alter table public.teachers    enable row level security;
alter table public.groups      enable row level security;
alter table public.students    enable row level security;
alter table public.assignments enable row level security;
alter table public.attempts    enable row level security;
alter table public.writing     enable row level security;

drop policy if exists teachers_self on public.teachers;
create policy teachers_self on public.teachers for select using (user_id = auth.uid());

drop policy if exists groups_teacher on public.groups;
create policy groups_teacher on public.groups for all using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists groups_member on public.groups;
create policy groups_member on public.groups for select using (id = public.my_group());

drop policy if exists students_teacher on public.students;
create policy students_teacher on public.students for all using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists students_self on public.students;
create policy students_self on public.students for select using (user_id = auth.uid());

drop policy if exists assignments_teacher on public.assignments;
create policy assignments_teacher on public.assignments for all using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists assignments_member on public.assignments;
create policy assignments_member on public.assignments for select using (group_id = public.my_group());

drop policy if exists attempts_teacher on public.attempts;
create policy attempts_teacher on public.attempts for select using (public.is_teacher());
drop policy if exists attempts_self on public.attempts;
create policy attempts_self on public.attempts for select using (student_id = auth.uid());

drop policy if exists writing_teacher on public.writing;
create policy writing_teacher on public.writing for all using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists writing_self_read on public.writing;
create policy writing_self_read on public.writing for select using (student_id = auth.uid());
drop policy if exists writing_self_draft on public.writing;
create policy writing_self_draft on public.writing for insert with check (student_id = auth.uid() and submitted_at is null and marks = '{}'::jsonb);
drop policy if exists writing_self_update on public.writing;
create policy writing_self_update on public.writing for update
  using (student_id = auth.uid() and submitted_at is null)
  with check (student_id = auth.uid() and marks = '{}'::jsonb and marked_at is null);

grant select, insert, update, delete on public.groups, public.students, public.assignments, public.writing to authenticated;
grant select on public.teachers, public.attempts to authenticated;
revoke all on public.teachers, public.groups, public.students, public.assignments, public.attempts, public.writing from anon;

-- checking answers while logged in also records the attempt -------------------
create or replace function public.submit_answers(p_unit int, p_ex text, p_responses jsonb, p_assignment uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  res jsonb;
  a public.assignments;
begin
  res := public.check_answers(p_unit, p_ex, p_responses);
  if auth.uid() is not null and exists (select 1 from public.students where user_id = auth.uid() and active) then
    if p_assignment is not null then
      select * into a from public.assignments where id = p_assignment and group_id = public.my_group();
      if not found then p_assignment := null; end if;
    end if;
    insert into public.attempts (student_id, assignment_id, unit, ex, responses, results, score, total)
    values (auth.uid(), p_assignment, p_unit, p_ex, coalesce(p_responses, '{}'::jsonb),
            coalesce(res -> 'items', '{}'::jsonb), coalesce((res ->> 'score')::int, 0), coalesce((res ->> 'total')::int, 0));
  end if;
  return res;
end $$;
revoke all on function public.submit_answers(int, text, jsonb, uuid) from public;
grant execute on function public.submit_answers(int, text, jsonb, uuid) to anon, authenticated;

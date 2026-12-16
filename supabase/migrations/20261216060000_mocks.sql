-- RGN_IELTS · mock exams, step 1: scheduling, content (teacher only) and student bookings.

-- What students may see: when and where a mock is.
create table if not exists public.mocks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_at timestamptz not null,
  room text not null default '',
  notes text not null default '',
  status text not null default 'scheduled' check (status in ('scheduled', 'running', 'finished', 'released')),
  created_at timestamptz not null default now()
);

-- What only the teacher may see before the exam: test files and writing prompts.
create table if not exists public.mock_content (
  mock_id uuid primary key references public.mocks(id) on delete cascade,
  files jsonb not null default '{}'::jsonb,     -- {listening:{path,name,size,audio_inside}, audio:{…}, reading:{…}, t1img:{…}}
  writing jsonb not null default '{}'::jsonb,   -- {t1: "prompt", t2: "prompt"}
  updated_at timestamptz not null default now()
);

create table if not exists public.mock_bookings (
  id uuid primary key default gen_random_uuid(),
  mock_id uuid not null references public.mocks(id) on delete cascade,
  student_id uuid not null references public.students(user_id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 80),
  created_at timestamptz not null default now(),
  unique (mock_id, student_id)
);
create index if not exists mock_bookings_mock on public.mock_bookings(mock_id);

alter table public.mocks enable row level security;
alter table public.mock_content enable row level security;
alter table public.mock_bookings enable row level security;

-- a mock that can still be booked or cancelled
create or replace function public.mock_open(p_mock uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mocks where id = p_mock and status = 'scheduled' and starts_at > now())
$$;
create or replace function public.is_active_student()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.students where user_id = auth.uid() and active)
$$;

drop policy if exists mocks_teacher on public.mocks;
create policy mocks_teacher on public.mocks for all using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists mocks_students on public.mocks;
create policy mocks_students on public.mocks for select using (public.is_active_student());

drop policy if exists mock_content_teacher on public.mock_content;
create policy mock_content_teacher on public.mock_content for all using (public.is_teacher()) with check (public.is_teacher());

drop policy if exists bookings_teacher on public.mock_bookings;
create policy bookings_teacher on public.mock_bookings for all using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists bookings_self_read on public.mock_bookings;
create policy bookings_self_read on public.mock_bookings for select using (student_id = auth.uid());
drop policy if exists bookings_self_insert on public.mock_bookings;
create policy bookings_self_insert on public.mock_bookings for insert
  with check (student_id = auth.uid() and public.is_active_student() and public.mock_open(mock_id));
drop policy if exists bookings_self_update on public.mock_bookings;
create policy bookings_self_update on public.mock_bookings for update
  using (student_id = auth.uid() and public.mock_open(mock_id))
  with check (student_id = auth.uid() and public.mock_open(mock_id));
drop policy if exists bookings_self_delete on public.mock_bookings;
create policy bookings_self_delete on public.mock_bookings for delete
  using (student_id = auth.uid() and public.mock_open(mock_id));

grant select, insert, update, delete on public.mocks, public.mock_content, public.mock_bookings to authenticated;
grant all on public.mocks, public.mock_content, public.mock_bookings to service_role;
revoke all on function public.mock_open(uuid) from public, anon;
revoke all on function public.is_active_student() from public, anon;
grant execute on function public.mock_open(uuid), public.is_active_student() to authenticated;

-- Private storage for mock test files: teacher only (students get the content during the exam, in step 2).
insert into storage.buckets (id, name, public, file_size_limit)
values ('mocks', 'mocks', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;
drop policy if exists rgn_mocks_teacher on storage.objects;
create policy rgn_mocks_teacher on storage.objects for all to authenticated
  using (bucket_id = 'mocks' and public.is_teacher())
  with check (bucket_id = 'mocks' and public.is_teacher());

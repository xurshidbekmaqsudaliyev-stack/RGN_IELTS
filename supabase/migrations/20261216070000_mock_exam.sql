-- RGN_IELTS · mock exams, step 2: running the exam (Listening → Reading → Writing), hidden keys, timed access.

alter table public.mocks add column if not exists started_at timestamptz;
alter table public.mocks add column if not exists listening_secs int not null default 1920;  -- audio + 2 min to check
alter table public.mocks add column if not exists reading_secs int not null default 3600;
alter table public.mocks add column if not exists writing_secs int not null default 3600;

-- Answer keys for a mock: the teacher only. Students never read this table.
create table if not exists public.mock_keys (
  mock_id uuid not null references public.mocks(id) on delete cascade,
  section text not null check (section in ('listening', 'reading')),
  item int not null,
  accept text[] not null,
  primary key (mock_id, section, item)
);
alter table public.mock_keys enable row level security;
drop policy if exists mock_keys_teacher on public.mock_keys;
create policy mock_keys_teacher on public.mock_keys for all using (public.is_teacher()) with check (public.is_teacher());

-- One row per student per mock: answers, extra time, and what the teacher sees live.
create table if not exists public.mock_attempts (
  mock_id uuid not null references public.mocks(id) on delete cascade,
  student_id uuid not null references public.students(user_id) on delete cascade,
  joined_at timestamptz not null default now(),
  ready_at timestamptz,
  last_seen timestamptz not null default now(),
  leaves int not null default 0,
  extra jsonb not null default '{}'::jsonb,      -- extra seconds per section, e.g. {"reading": 300}
  answers jsonb not null default '{}'::jsonb,    -- {"listening": {"1": "…"}, "reading": {…}}
  saved_at jsonb not null default '{}'::jsonb,   -- last save time per section
  primary key (mock_id, student_id)
);
alter table public.mock_attempts enable row level security;
drop policy if exists mock_attempts_teacher on public.mock_attempts;
create policy mock_attempts_teacher on public.mock_attempts for all using (public.is_teacher()) with check (public.is_teacher());

grant select, insert, update, delete on public.mock_keys, public.mock_attempts to authenticated;
grant all on public.mock_keys, public.mock_attempts to service_role;

-- Where a student is in the exam right now. Each section can be lengthened for one student (extra time).
create or replace function public.mock_timeline(p_mock uuid, p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m public.mocks; ex jsonb := '{}'::jsonb; lend timestamptz; rend timestamptz; wend timestamptz; sec text;
begin
  select * into m from public.mocks where id = p_mock;
  if not found then return null; end if;
  select coalesce(extra, '{}'::jsonb) into ex from public.mock_attempts where mock_id = p_mock and student_id = p_student;
  ex := coalesce(ex, '{}'::jsonb);
  if m.started_at is null or m.status = 'scheduled' then
    return jsonb_build_object('section', 'waiting', 'status', m.status);
  end if;
  lend := m.started_at + make_interval(secs => m.listening_secs + coalesce((ex->>'listening')::int, 0));
  rend := lend + make_interval(secs => m.reading_secs + coalesce((ex->>'reading')::int, 0));
  wend := rend + make_interval(secs => m.writing_secs + coalesce((ex->>'writing')::int, 0));
  sec := case when m.status in ('finished', 'released') then 'done'
              when now() < lend then 'listening' when now() < rend then 'reading' when now() < wend then 'writing' else 'done' end;
  return jsonb_build_object('section', sec, 'status', m.status, 'started_at', m.started_at,
    'listening_end', lend, 'reading_end', rend, 'writing_end', wend);
end $$;

create or replace function public.mock_booked(p_mock uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mock_bookings b join public.students s on s.user_id = b.student_id
                 where b.mock_id = p_mock and b.student_id = auth.uid() and s.active)
$$;

-- Student: join / poll. Returns the timeline, the server time and the saved answers for the open section.
create or replace function public.mock_state(p_mock uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.mocks; b public.mock_bookings; a public.mock_attempts; tl jsonb; f jsonb;
begin
  if not public.mock_booked(p_mock) then raise exception 'You have not booked this mock'; end if;
  select * into m from public.mocks where id = p_mock;
  select * into b from public.mock_bookings where mock_id = p_mock and student_id = auth.uid();
  insert into public.mock_attempts (mock_id, student_id) values (p_mock, auth.uid()) on conflict do nothing;
  update public.mock_attempts set last_seen = now() where mock_id = p_mock and student_id = auth.uid() returning * into a;
  tl := public.mock_timeline(p_mock, auth.uid());
  select coalesce(files, '{}'::jsonb) into f from public.mock_content where mock_id = p_mock;
  f := coalesce(f, '{}'::jsonb);
  return tl || jsonb_build_object(
    'file', case tl->>'section' when 'listening' then f->'listening'->>'serve' when 'reading' then f->'reading'->>'serve'
                                when 'writing' then f->'t1img'->>'serve' else null end,
    'audio', case when tl->>'section' = 'listening' then coalesce(f->'audio'->'tracks', '[]'::jsonb) else '[]'::jsonb end,
    'now', now(), 'title', m.title, 'room', m.room, 'starts_at', m.starts_at, 'full_name', b.full_name,
    'listening_secs', m.listening_secs, 'reading_secs', m.reading_secs, 'writing_secs', m.writing_secs,
    'ready', a.ready_at is not null,
    'answers', case when tl->>'section' in ('listening', 'reading') then coalesce(a.answers->(tl->>'section'), '{}'::jsonb) else '{}'::jsonb end);
end $$;

create or replace function public.mock_ready(p_mock uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.mock_booked(p_mock) then raise exception 'You have not booked this mock'; end if;
  insert into public.mock_attempts (mock_id, student_id, ready_at) values (p_mock, auth.uid(), now())
  on conflict (mock_id, student_id) do update set ready_at = coalesce(public.mock_attempts.ready_at, now()), last_seen = now();
end $$;

-- Student: save answers. Accepted only while that section is open (plus a short grace period for the last save).
create or replace function public.mock_save(p_mock uuid, p_section text, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare tl jsonb; endt timestamptz; startt timestamptz;
begin
  if not public.mock_booked(p_mock) then raise exception 'You have not booked this mock'; end if;
  if p_section not in ('listening', 'reading') then raise exception 'Unknown section'; end if;
  if jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 20000 then raise exception 'Bad answers'; end if;
  tl := public.mock_timeline(p_mock, auth.uid());
  if tl->>'status' <> 'running' then raise exception 'The mock is not running'; end if;
  startt := case p_section when 'listening' then (tl->>'started_at')::timestamptz else (tl->>'listening_end')::timestamptz end;
  endt := case p_section when 'listening' then (tl->>'listening_end')::timestamptz else (tl->>'reading_end')::timestamptz end;
  if now() < startt - interval '5 seconds' or now() > endt + interval '30 seconds' then raise exception 'This section is closed'; end if;
  update public.mock_attempts
     set answers = answers || jsonb_build_object(p_section, p_answers),
         saved_at = saved_at || jsonb_build_object(p_section, now()), last_seen = now()
   where mock_id = p_mock and student_id = auth.uid();
  return jsonb_build_object('ok', true, 'saved_at', now());
end $$;

-- Student: heartbeat; p_left = how many times they left the exam screen since the last ping.
create or replace function public.mock_ping(p_mock uuid, p_left int default 0)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.mock_attempts set last_seen = now(), leaves = leaves + greatest(0, least(coalesce(p_left, 0), 50))
   where mock_id = p_mock and student_id = auth.uid();
end $$;

-- Teacher: start for everyone (server time) / finish.
create or replace function public.mock_start(p_mock uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.mocks;
begin
  if not public.is_teacher() then raise exception 'Only the teacher can start a mock'; end if;
  update public.mocks set status = 'running', started_at = now() where id = p_mock and status = 'scheduled' returning * into m;
  if not found then raise exception 'This mock cannot be started (already started or finished)'; end if;
  return jsonb_build_object('started_at', m.started_at);
end $$;

create or replace function public.mock_finish(p_mock uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception 'Only the teacher can finish a mock'; end if;
  update public.mocks set status = 'finished' where id = p_mock and status = 'running';
end $$;

create or replace function public.mock_server_now()
returns timestamptz language sql stable as $$ select now() $$;

-- Teacher: raw scores per student and section, with each item's result.
create or replace function public.mock_score(p_mock uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not public.is_teacher() then raise exception 'Only the teacher can see scores'; end if;
  with k as (select section, item, accept from public.mock_keys where mock_id = p_mock),
  a as (select student_id, answers from public.mock_attempts where mock_id = p_mock),
  r as (
    select a.student_id, k.section, k.item,
           coalesce(a.answers->k.section->>(k.item::text), '') as given,
           exists (select 1 from unnest(k.accept) x where public.rgn_norm(x) = public.rgn_norm(a.answers->k.section->>(k.item::text))) as ok,
           k.accept[1] as show
    from a cross join k)
  select coalesce(jsonb_agg(s), '[]'::jsonb) into out from (
    select student_id, section, count(*) as total, count(*) filter (where ok) as raw,
           jsonb_agg(jsonb_build_object('item', item, 'given', given, 'ok', ok, 'show', show) order by item) as items
    from r group by student_id, section) s;
  return out;
end $$;

-- Test files are served to a student only while their section is open.
-- Paths: <mock>/serve/listening.html · audio.<ext> · reading.html · t1img.<ext>; <mock>/raw/… is never served.
create or replace function public.mock_file_ok(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare mid uuid; kind text; tl jsonb;
begin
  if split_part(p_name, '/', 1) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or split_part(p_name, '/', 2) <> 'serve' then
    return false;
  end if;
  mid := split_part(p_name, '/', 1)::uuid;
  kind := split_part(split_part(p_name, '/', 3), '.', 1);
  if not public.mock_booked(mid) then return false; end if;
  tl := public.mock_timeline(mid, auth.uid());
  if tl->>'status' <> 'running' then return false; end if;
  return case
    when kind = 'listening' or kind ~ '^audio(-[0-9]+)?$' then tl->>'section' = 'listening'
    when kind = 'reading' then tl->>'section' = 'reading'
    when kind = 't1img' then tl->>'section' = 'writing'
    else false end;
end $$;

drop policy if exists rgn_mocks_student on storage.objects;
create policy rgn_mocks_student on storage.objects for select to authenticated
  using (bucket_id = 'mocks' and public.mock_file_ok(name));

revoke all on function public.mock_timeline(uuid, uuid), public.mock_booked(uuid), public.mock_state(uuid), public.mock_ready(uuid),
  public.mock_save(uuid, text, jsonb), public.mock_ping(uuid, int), public.mock_start(uuid), public.mock_finish(uuid),
  public.mock_score(uuid), public.mock_file_ok(text), public.mock_server_now() from public, anon;
grant execute on function public.mock_timeline(uuid, uuid), public.mock_booked(uuid), public.mock_state(uuid), public.mock_ready(uuid),
  public.mock_save(uuid, text, jsonb), public.mock_ping(uuid, int), public.mock_start(uuid), public.mock_finish(uuid),
  public.mock_score(uuid), public.mock_file_ok(text), public.mock_server_now() to authenticated;

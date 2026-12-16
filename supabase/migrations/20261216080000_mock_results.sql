-- RGN_IELTS · mock exams, step 3: writing, marking, released results.

alter table public.mocks add column if not exists finished_at timestamptz;
-- Teacher's marks per student: {"t1":{"ta":6,"cc":6,"lr":6,"gra":6},"t2":{…},"speaking":6.5,"comment":"…",
--   "bands":{"listening":6.5,"reading":7,"writing":6,"speaking":6.5,"overall":6.5}, "l_raw":…, "r_raw":…}
alter table public.mock_attempts add column if not exists marks jsonb not null default '{}'::jsonb;

-- During Writing the student also gets the two prompts and their saved texts.
create or replace function public.mock_state(p_mock uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.mocks; b public.mock_bookings; a public.mock_attempts; tl jsonb; f jsonb; w jsonb;
begin
  if not public.mock_booked(p_mock) then raise exception 'You have not booked this mock'; end if;
  select * into m from public.mocks where id = p_mock;
  select * into b from public.mock_bookings where mock_id = p_mock and student_id = auth.uid();
  insert into public.mock_attempts (mock_id, student_id) values (p_mock, auth.uid()) on conflict do nothing;
  update public.mock_attempts set last_seen = now() where mock_id = p_mock and student_id = auth.uid() returning * into a;
  tl := public.mock_timeline(p_mock, auth.uid());
  select coalesce(files, '{}'::jsonb), coalesce(writing, '{}'::jsonb) into f, w from public.mock_content where mock_id = p_mock;
  f := coalesce(f, '{}'::jsonb); w := coalesce(w, '{}'::jsonb);
  return tl || jsonb_build_object(
    'file', case tl->>'section' when 'listening' then f->'listening'->>'serve' when 'reading' then f->'reading'->>'serve'
                                when 'writing' then f->'t1img'->>'serve' else null end,
    'audio', case when tl->>'section' = 'listening' then coalesce(f->'audio'->'tracks', '[]'::jsonb) else '[]'::jsonb end,
    'prompts', case when tl->>'section' = 'writing' then jsonb_build_object('t1', w->>'t1', 't2', w->>'t2') else null end,
    'now', now(), 'title', m.title, 'room', m.room, 'starts_at', m.starts_at, 'full_name', b.full_name,
    'listening_secs', m.listening_secs, 'reading_secs', m.reading_secs, 'writing_secs', m.writing_secs,
    'ready', a.ready_at is not null,
    'answers', case when tl->>'section' in ('listening', 'reading', 'writing') then coalesce(a.answers->(tl->>'section'), '{}'::jsonb) else '{}'::jsonb end);
end $$;

-- Save answers for the open section (writing = {"t1": "...", "t2": "..."}). If the teacher presses Finish,
-- saves sent within 30 seconds of that moment still count, as if made at that moment.
create or replace function public.mock_save(p_mock uuid, p_section text, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare tl jsonb; m public.mocks; endt timestamptz; startt timestamptz; te timestamptz;
begin
  if not public.mock_booked(p_mock) then raise exception 'You have not booked this mock'; end if;
  if p_section not in ('listening', 'reading', 'writing') then raise exception 'Unknown section'; end if;
  if jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > case when p_section = 'writing' then 60000 else 20000 end then
    raise exception 'Bad answers';
  end if;
  select * into m from public.mocks where id = p_mock;
  te := case when m.status = 'running' then now()
             when m.status = 'finished' and m.finished_at is not null and now() < m.finished_at + interval '30 seconds' then m.finished_at
             else null end;
  if te is null then raise exception 'The mock is not running'; end if;
  tl := public.mock_timeline(p_mock, auth.uid());
  startt := case p_section when 'listening' then (tl->>'started_at')::timestamptz when 'reading' then (tl->>'listening_end')::timestamptz else (tl->>'reading_end')::timestamptz end;
  endt := case p_section when 'listening' then (tl->>'listening_end')::timestamptz when 'reading' then (tl->>'reading_end')::timestamptz else (tl->>'writing_end')::timestamptz end;
  if te < startt - interval '5 seconds' or now() > endt + interval '30 seconds' or te > endt + interval '30 seconds' then raise exception 'This section is closed'; end if;
  update public.mock_attempts
     set answers = answers || jsonb_build_object(p_section, p_answers),
         saved_at = saved_at || jsonb_build_object(p_section, now()), last_seen = now()
   where mock_id = p_mock and student_id = auth.uid();
  return jsonb_build_object('ok', true, 'saved_at', now());
end $$;

create or replace function public.mock_finish(p_mock uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception 'Only the teacher can finish a mock'; end if;
  update public.mocks set status = 'finished', finished_at = now() where id = p_mock and status = 'running';
end $$;

-- Teacher: release results to students (or take them back to keep marking).
create or replace function public.mock_release(p_mock uuid, p_release boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception 'Only the teacher can release results'; end if;
  if p_release then
    update public.mocks set status = 'released', finished_at = coalesce(finished_at, now()) where id = p_mock and status in ('running', 'finished');
  else
    update public.mocks set status = 'finished' where id = p_mock and status = 'released';
  end if;
  if not found then raise exception 'This mock cannot be changed now'; end if;
end $$;

-- Student: own results from released mocks only — bands, writing marks and the answers with the correct ones.
create or replace function public.mock_my_results()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  select coalesce(jsonb_agg(x order by x->>'starts_at'), '[]'::jsonb) into out from (
    select jsonb_build_object(
      'mock_id', m.id, 'title', m.title, 'starts_at', m.starts_at, 'room', m.room, 'full_name', b.full_name,
      'sat', a.student_id is not null,
      'marks', coalesce(a.marks, '{}'::jsonb),
      'writing', coalesce(a.answers->'writing', '{}'::jsonb),
      'prompts', jsonb_build_object('t1', c.writing->>'t1', 't2', c.writing->>'t2'),
      'items', (select coalesce(jsonb_object_agg(sec, its), '{}'::jsonb) from (
          select k.section as sec, jsonb_agg(jsonb_build_object('item', k.item, 'given', coalesce(a.answers->k.section->>(k.item::text), ''),
                   'ok', exists (select 1 from unnest(k.accept) v where public.rgn_norm(v) = public.rgn_norm(a.answers->k.section->>(k.item::text))),
                   'show', array_to_string(k.accept, ' / ')) order by k.item) as its
          from public.mock_keys k where k.mock_id = m.id group by k.section) q)
    ) as x
    from public.mock_bookings b
    join public.mocks m on m.id = b.mock_id and m.status = 'released'
    left join public.mock_attempts a on a.mock_id = m.id and a.student_id = b.student_id
    left join public.mock_content c on c.mock_id = m.id
    where b.student_id = auth.uid()) s;
  return out;
end $$;

-- Bookings of a released mock can't be removed by the student any more (keeps their results).
-- (Booking changes are already limited to mocks that are still open, see step 1.)

revoke all on function public.mock_release(uuid, boolean), public.mock_my_results() from public, anon;
grant execute on function public.mock_state(uuid), public.mock_save(uuid, text, jsonb), public.mock_finish(uuid),
  public.mock_release(uuid, boolean), public.mock_my_results() to authenticated;

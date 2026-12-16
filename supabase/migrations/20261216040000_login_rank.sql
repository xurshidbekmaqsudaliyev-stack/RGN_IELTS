-- RGN_IELTS · login required for checking answers; homework requirements; class rank.

-- 1. Only logged-in users can check answers (the site now requires logging in).
revoke execute on function public.check_answers(int, text, jsonb) from anon;
revoke execute on function public.submit_answers(int, text, jsonb, uuid) from anon;
grant execute on function public.check_answers(int, text, jsonb) to authenticated;
grant execute on function public.submit_answers(int, text, jsonb, uuid) to authenticated;

-- 2. What each homework requires: exercise ids, plus 'w:task1' / 'w:task2' for writing.
alter table public.assignments add column if not exists reqs text[] not null default '{}';

-- 3. Class rank: share of homework completed, then average first-attempt score.
--    Students see their own group; the teacher passes a group id.
create or replace function public.class_rank(p_group uuid default null)
returns table (rank bigint, name text, done bigint, total bigint, pct numeric, avg_score numeric, is_me boolean)
language sql stable security definer set search_path = public as $$
  with g as (
    select case when public.is_teacher() then p_group else public.my_group() end as gid
  ),
  a as (select id, reqs from public.assignments where group_id = (select gid from g)),
  req as (select a.id as aid, unnest(a.reqs) as k from a),
  st as (select user_id, display_name from public.students where group_id = (select gid from g) and active),
  tot as (select count(*) as n from req),
  dn as (
    select s.user_id, count(r.k) as n
    from st s
    left join req r on
      (r.k not like 'w:%' and exists (select 1 from public.attempts t
         where t.student_id = s.user_id and t.assignment_id = r.aid and t.ex = r.k))
      or (r.k like 'w:%' and exists (select 1 from public.writing w
         where w.student_id = s.user_id and w.assignment_id = r.aid and w.task = substr(r.k, 3) and w.submitted_at is not null))
    group by s.user_id
  ),
  firsts as (
    select distinct on (t.student_id, t.assignment_id, t.ex) t.student_id, t.score, t.total
    from public.attempts t join a on a.id = t.assignment_id
    where t.total > 0
    order by t.student_id, t.assignment_id, t.ex, t.created_at
  ),
  sc as (select student_id, avg(score::numeric / total) as v from firsts group by student_id)
  select rank() over (order by
           case when (select n from tot) = 0 then 0 else coalesce(dn.n, 0)::numeric / (select n from tot) end desc,
           coalesce(sc.v, 0) desc),
         s.display_name,
         coalesce(dn.n, 0),
         (select n from tot),
         round(case when (select n from tot) = 0 then 0 else 100.0 * coalesce(dn.n, 0) / (select n from tot) end, 0),
         round(100 * coalesce(sc.v, 0), 0),
         s.user_id = auth.uid()
  from st s
  left join dn on dn.user_id = s.user_id
  left join sc on sc.student_id = s.user_id
  where (select gid from g) is not null
  order by 1, 2
$$;
revoke all on function public.class_rank(uuid) from public, anon;
grant execute on function public.class_rank(uuid) to authenticated;

-- Weekly class rank for the new student pages.
-- A week runs Monday 00:00 to Sunday 23:59 Tashkent time, and everyone starts again from 0.
-- Points come from work done in that week on the group homework:
--   each exercise: first attempt only, 10 points for a full score (a share of 10 for less, rounded),
--   each essay sent to the teacher: 10 points,
--   anything sent after the homework deadline: half points.
-- p_weeks_ago 0 is this week, 1 is last week (for the winner). Teachers pass p_group.
-- When the group setting rank is false, students get no rows (the teacher still does).

create or replace function public.weekly_rank(p_weeks_ago int default 0, p_group uuid default null)
returns table (rank bigint, name text, points int, is_me boolean, week_start timestamptz, week_end timestamptz)
language sql stable security definer set search_path = public as $$
  with g as (
    select case when public.is_teacher() then p_group else public.my_group() end as gid
  ),
  shown as (
    select public.is_teacher() or coalesce((select gr.settings ->> 'rank' from public.groups gr where gr.id = (select gid from g)), 'true') <> 'false' as ok
  ),
  w as (
    select ((date_trunc('week', now() at time zone 'Asia/Tashkent') - make_interval(weeks => least(greatest(coalesce(p_weeks_ago, 0), 0), 52))) at time zone 'Asia/Tashkent') as s
  ),
  wk as (select s, s + interval '7 days' as e from w),
  a as (select id, due_at from public.assignments where group_id = (select gid from g)),
  st as (select user_id, display_name from public.students where group_id = (select gid from g) and active),
  firsts as (
    select distinct on (t.student_id, t.assignment_id, t.ex) t.student_id, t.assignment_id, t.score, t.total, t.created_at
    from public.attempts t join a on a.id = t.assignment_id
    where t.total > 0
    order by t.student_id, t.assignment_id, t.ex, t.created_at
  ),
  ex_pts as (
    select f.student_id, round(10.0 * f.score / f.total) * (case when f.created_at > a.due_at then 0.5 else 1 end) as p
    from firsts f join a on a.id = f.assignment_id cross join wk
    where f.created_at >= wk.s and f.created_at < wk.e
  ),
  wr_pts as (
    select x.student_id, 10 * (case when x.submitted_at > a.due_at then 0.5 else 1 end)::numeric as p
    from public.writing x join a on a.id = x.assignment_id cross join wk
    where x.submitted_at is not null and x.submitted_at >= wk.s and x.submitted_at < wk.e
  ),
  pts as (
    select student_id, round(sum(p))::int as p from (select student_id, p from ex_pts union all select student_id, p from wr_pts) z group by student_id
  )
  select rank() over (order by coalesce(pts.p, 0) desc),
         s.display_name,
         coalesce(pts.p, 0),
         s.user_id = auth.uid(),
         (select s from wk),
         (select e from wk)
  from st s
  left join pts on pts.student_id = s.user_id
  where (select gid from g) is not null and (select ok from shown)
  order by 1, 2
$$;
revoke all on function public.weekly_rank(int, uuid) from public, anon;
grant execute on function public.weekly_rank(int, uuid) to authenticated;

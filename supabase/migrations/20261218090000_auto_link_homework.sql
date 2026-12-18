-- RGN_IELTS · answers given on a unit page opened from the menu (not from the homework card)
-- now count for that unit homework.

-- 1. submit_answers: with no homework given, use the newest homework for this unit in the student group.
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
    if p_assignment is null then
      select id into p_assignment from public.assignments
       where group_id = public.my_group() and kind = 'unit' and unit = p_unit and created_at <= now()
       order by created_at desc limit 1;
    end if;
    insert into public.attempts (student_id, assignment_id, unit, ex, responses, results, score, total)
    values (auth.uid(), p_assignment, p_unit, p_ex, coalesce(p_responses, '{}'::jsonb),
            coalesce(res -> 'items', '{}'::jsonb), coalesce((res ->> 'score')::int, 0), coalesce((res ->> 'total')::int, 0));
  end if;
  return res;
end $$;

-- 2. Earlier answers saved without a homework link: link each to the newest homework for the same unit
--    in the student group that already existed when the answer was given.
update public.attempts t
   set assignment_id = x.aid
  from (
    select t2.id as tid,
           (select a.id from public.assignments a
             where a.group_id = s.group_id and a.kind = 'unit' and a.unit = t2.unit and a.created_at <= t2.created_at
             order by a.created_at desc limit 1) as aid
      from public.attempts t2 join public.students s on s.user_id = t2.student_id
     where t2.assignment_id is null
  ) x
 where t.id = x.tid and x.aid is not null;

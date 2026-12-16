-- Answer keys live only in the database. Visitors cannot read this table;
-- they can only send their answers to check_answers(), which marks them and
-- returns the correct answers for the exercise they submitted.
create table if not exists public.answer_keys (
  unit   int  not null,
  ex     text not null,
  item   text not null,
  accept text[] not null default '{}',
  show   text not null default '',
  note   text not null default '',
  kind   text not null default 'auto' check (kind in ('auto', 'model')),
  extra  jsonb not null default '{}'::jsonb,
  primary key (unit, ex, item)
);
alter table public.answer_keys enable row level security;
revoke all on public.answer_keys from anon, authenticated;

create or replace function public.rgn_norm(t text)
returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(
           lower(btrim(translate(coalesce(t, ''), '’‘“”–—', '''''""--'))),
           '\s+', ' ', 'g'), '[.!? ]+$', ''))
$$;

create or replace function public.check_answers(p_unit int, p_ex text, p_responses jsonb)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  with marked as (
    select k.item, k.kind, k.show, k.note, k.extra,
           case when k.kind = 'auto'
                then public.rgn_norm(p_responses ->> k.item) = any (k.accept)
           end as ok
    from public.answer_keys k
    where k.unit = p_unit and k.ex = p_ex
  )
  select jsonb_build_object(
    'items', coalesce(jsonb_object_agg(item, jsonb_build_object(
               'ok', ok, 'show', show, 'note', note, 'extra', extra)), '{}'::jsonb),
    'score', count(*) filter (where ok),
    'total', count(*) filter (where kind = 'auto'))
  from marked
$$;

revoke all on function public.check_answers(int, text, jsonb) from public;
grant execute on function public.check_answers(int, text, jsonb) to anon, authenticated;

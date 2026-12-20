-- RGN_IELTS · stricter checking of rewrite sentences (1E upgrade sentences and 8B rewrite the sentences).
-- Before, a sentence passed if it contained the target phrase and was long enough, so grammar
-- mistakes around the phrase were marked correct (reported by a student on Unit 6, 8B).
-- Now, besides the phrase, each sentence is checked for:
--   need  : the full structure being taught must be there (e.g. It goes without saying that)
--   deny  : known mistakes with the phrase (e.g. make fall behind, the ultimately)
--   drop  : old wording that the phrase replaces must not stay (e.g. In the end ... Ultimately)
--   spell : a word that is not English (two words run together count too), with a suggestion
--           from the original sentence or the model; and the same word written twice
-- The checks for each sentence live in answer_keys.extra under chk (loaded with the keys) and are
-- never sent to students. A sentence with no chk gets the general checks only.

-- the answer in lower case with accents folded, punctuation turned into spaces, padded with spaces
create or replace function public.rgn_flat(t text)
returns text language sql immutable as $$
  select ' ' || btrim(regexp_replace(
           translate(lower(coalesce(t, '')), 'ïíìîéèêëáàâäåóòôöúùûüçñ’‘', 'iiiieeeeaaaaaoooouuuucn' || chr(39) || chr(39)),
           '[^a-z0-9' || chr(39) || '-]+', ' ', 'g')) || ' '
$$;

-- words of a text as written (no stemming), for spelling
create or replace function public.rgn_words(t text)
returns text[] language sql immutable as $$
  select coalesce(array_agg(m[1] order by ord), '{}')
  from regexp_matches(translate(lower(coalesce(t, '')), 'ïíìîéèêëáàâäåóòôöúùûüçñ', 'iiiieeeeaaaaaoooouuuucn'),
                      '([a-z]+)', 'g') with ordinality as x(m, ord)
$$;

-- edit distance between two short words; two swapped letters count as one mistake
create or replace function public.rgn_lev(a text, b text)
returns int language plpgsql immutable as $$
declare pp int[]; prev int[]; cur int[]; i int; j int; c int; v int; la int := length(a); lb int := length(b);
begin
  if a = b then return 0; end if;
  if la = 0 then return lb; end if;
  if lb = 0 then return la; end if;
  prev := array(select generate_series(0, lb));
  pp := prev;
  for i in 1 .. la loop
    cur := array[i];
    for j in 1 .. lb loop
      c := 1;
      if substr(a, i, 1) = substr(b, j, 1) then c := 0; end if;
      v := least(prev[j + 1] + 1, cur[j] + 1, prev[j] + c);
      if i > 1 and j > 1 and substr(a, i, 1) = substr(b, j - 1, 1) and substr(a, i - 1, 1) = substr(b, j, 1) then
        v := least(v, pp[j - 1] + 1);
      end if;
      cur := cur || v;
    end loop;
    pp := prev; prev := cur;
  end loop;
  return prev[lb + 1];
end $$;

-- British and American spellings count as the same word
create or replace function public.rgn_us(w text)
returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(w,
    'is(e|es|ed|ing|ation|ations)$', 'iz\1'), 'ys(e|es|ed|ing)$', 'yz\1'), 'our(s|ed|ing|ite|ites)?$', 'or\1'),
    'tre(s)?$', 'ter\1'), 'll(ed|ing|er|ers)$', 'l\1')
$$;

-- English word list for the spelling check (about 110 thousand words, British and American spellings).
-- It is loaded with the answer keys from the private repository; until it is loaded, spelling is not checked.
create table if not exists public.rgn_dict (word text primary key);
alter table public.rgn_dict enable row level security;
revoke all on public.rgn_dict from anon, authenticated;

-- a word that is not English: returns written|suggestion (suggestion may be empty), or null.
-- Words of the original sentence and the model always count, as do their other forms.
create or replace function public.rgn_spell(resp text, vocab text)
returns text language plpgsql stable security definer set search_path = public as $$
declare wd text; v text; vw text[]; lim int; best text;
begin
  if (select count(*) from (select 1 from public.rgn_dict limit 1000) d) < 1000 then return null; end if;
  vw := array(select distinct x from unnest(public.rgn_words(vocab)) x where length(x) >= 3);
  foreach wd in array public.rgn_words(resp) loop
    continue when length(wd) < 4 or wd = any (vw);
    continue when exists (select 1 from public.rgn_dict d where d.word = wd or d.word = public.rgn_us(wd));
    continue when exists (select 1 from unnest(vw) y where public.rgn_stem(y) = public.rgn_stem(wd) or public.rgn_us(y) = public.rgn_us(wd));
    best := null;
    foreach v in array vw loop
      lim := 1;
      if length(v) >= 8 then lim := 2; end if;
      if length(v) >= 4 and abs(length(v) - length(wd)) <= 2 and public.rgn_lev(wd, v) <= lim then best := v; exit; end if;
    end loop;
    return wd || '|' || coalesce(best, '');
  end loop;
  return null;
end $$;

-- mark one open answer, with the extra checks for that sentence (chk); returns ok and, when wrong, why
create or replace function public.rgn_open_mark(p_ex text, resp text, accept text[], model text, chk jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare base jsonb; s text; e jsonb; sp text; use_ text;
begin
  base := public.rgn_open_mark(p_ex, resp, accept, model);
  if p_ex = '6A' or not coalesce((base ->> 'ok')::boolean, false) then return base; end if;
  chk := coalesce(chk, '{}'::jsonb);
  s := public.rgn_flat(resp);
  use_ := regexp_replace(accept[1], '^["“]|["”]$', '', 'g');
  for e in select * from jsonb_array_elements(coalesce(chk -> 'need', '[]'::jsonb)) loop
    if s !~ (e ->> 0) then return jsonb_build_object('ok', false, 'why', e ->> 1); end if;
  end loop;
  for e in select * from jsonb_array_elements(coalesce(chk -> 'deny', '[]'::jsonb)) loop
    if s ~ (e ->> 0) then return jsonb_build_object('ok', false, 'why', e ->> 1); end if;
  end loop;
  for e in select * from jsonb_array_elements(coalesce(chk -> 'drop', '[]'::jsonb)) loop
    if s ~ (' ' || (e ->> 0) || ' ') then
      return jsonb_build_object('ok', false, 'why', 'Leave out “' || (e ->> 0) || '”: “' || use_ || '” replaces it.');
    end if;
  end loop;
  sp := substring(s from ' ([a-z]+) \1 ');
  if sp is not null and sp not in ('that', 'had') then
    return jsonb_build_object('ok', false, 'why', 'You wrote “' || sp || '” twice.');
  end if;
  sp := public.rgn_spell(resp, coalesce(chk ->> 'p', '') || ' ' || coalesce(model, '') || ' ' || array_to_string(accept, ' '));
  if sp is not null and split_part(sp, '|', 2) = '' then
    return jsonb_build_object('ok', false, 'why', 'Check the spelling of “' || split_part(sp, '|', 1) || '”.');
  end if;
  if sp is not null then
    return jsonb_build_object('ok', false, 'why', 'Check the spelling of “' || split_part(sp, '|', 1) || '” (did you mean “' || split_part(sp, '|', 2) || '”?).');
  end if;
  return base;
end $$;

create or replace function public.check_answers(p_unit int, p_ex text, p_responses jsonb)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  with marked as (
    select k.item, k.kind, k.show, k.note, k.extra - 'chk' as extra,
           case when k.kind = 'model' and cardinality(k.accept) > 0
                then public.rgn_open_mark(p_ex, p_responses ->> k.item, k.accept, k.show, k.extra -> 'chk') end as om,
           case when k.kind = 'auto'
                then public.rgn_norm(p_responses ->> k.item) = any (k.accept)
           end as auto_ok
    from public.answer_keys k
    where k.unit = p_unit and k.ex = p_ex
  ),
  m2 as (select *, coalesce(auto_ok, (om ->> 'ok')::boolean) as ok from marked)
  select jsonb_build_object(
    'items', coalesce(jsonb_object_agg(item, jsonb_build_object(
               'ok', ok, 'show', show, 'note', note, 'extra', extra, 'why', om ->> 'why', 'open', om is not null)), '{}'::jsonb),
    'score', count(*) filter (where ok),
    'total', count(*) filter (where kind = 'auto' or om is not null))
  from m2
$$;
revoke all on function public.check_answers(int, text, jsonb) from public, anon;
grant execute on function public.check_answers(int, text, jsonb) to authenticated;
grant execute on function public.rgn_flat(text), public.rgn_words(text), public.rgn_lev(text, text), public.rgn_us(text) to authenticated;
revoke all on function public.rgn_spell(text, text), public.rgn_open_mark(text, text, text[], text, jsonb) from public, anon, authenticated;

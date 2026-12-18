-- RGN_IELTS · open answers (1E upgrade sentences, 6A notice the language, 8B rewrite the sentences)
-- are now checked and given feedback instead of only showing the model answer.
-- 6A: the answer must be the word or phrase itself (a few extra words allowed).
-- 1E and 8B: the answer must be a full sentence that uses the target word or chunk.
-- Word forms are compared loosely: fell = fall, teaching = teach, his / her / their = any possessive.

create or replace function public.rgn_stem(w text)
returns text language sql immutable as $$
  select regexp_replace(regexp_replace(
    coalesce(
      (select b from (values
        ('fell','fall'),('fallen','fall'),('took','take'),('taken','take'),('kept','keep'),('got','get'),('gotten','get'),
        ('went','go'),('gone','go'),('made','make'),('gave','give'),('given','give'),('brought','bring'),('thought','think'),
        ('taught','teach'),('left','leave'),('held','hold'),('ran','run'),('came','come'),('drew','draw'),('drawn','draw'),
        ('fed','feed'),('built','build'),('paid','pay'),('lost','lose'),('met','meet'),('stood','stand'),('spent','spend'),
        ('caught','catch'),('bought','buy'),('sold','sell'),('told','tell'),('said','say'),('saw','see'),('seen','see'),
        ('was','be'),('were','be'),('is','be'),('are','be'),('been','be'),('being','be'),('am','be'),
        ('has','have'),('had','have'),('having','have'),('did','do'),('does','do'),('done','do'),
        ('wrote','write'),('written','write'),('spoke','speak'),('spoken','speak'),('broke','break'),('broken','break'),
        ('chose','choose'),('chosen','choose'),('grew','grow'),('grown','grow'),('knew','know'),('known','know'),
        ('led','lead'),('meant','mean'),('sought','seek'),('struck','strike'),('understood','understand'),('won','win'),
        ('children','child'),('people','person'),('men','man'),('women','woman'),
        ('my','~p'),('your','~p'),('his','~p'),('her','~p'),('its','~p'),('our','~p'),('their','~p')) v(a, b)
       where a = w),
      case
        when length(w) <= 3 or w ~ 'ss$' then w
        when w ~ 'ied$' then regexp_replace(w, 'ied$', 'y')
        when w ~ 'ies$' then regexp_replace(w, 'ies$', 'y')
        when w ~ 'ing$' and length(w) > 5 then regexp_replace(w, 'ing$', '')
        when w ~ 'ed$' and length(w) > 4 then regexp_replace(w, 'ed$', '')
        when w ~ 'es$' and length(w) > 4 then regexp_replace(w, 'es$', '')
        when w ~ 's$' then regexp_replace(w, 's$', '')
        else w
      end),
    '(.)e$', '\1'), '([bcdfgklmnprtvz])\1$', '\1')
$$;

-- words of a text, lower case, accents and apostrophes removed, each reduced to its stem
create or replace function public.rgn_tokens(t text)
returns text[] language sql immutable as $$
  select coalesce(array_agg(public.rgn_stem(m[1]) order by ord), '{}')
  from regexp_matches(
         translate(lower(regexp_replace(coalesce(t, ''), '(one|someone|somebody)[’'']s\M', 'their', 'gi')),
                   'ïíìîéèêëáàâäåóòôöúùûüçñ’''', 'iiiieeeeaaaaaoooouuuucn  '),
         '([a-z0-9]+)', 'g') with ordinality as x(m, ord)
$$;

-- does the phrase occur in the answer? … and something / someone stand for up to six words; words in brackets are optional
create or replace function public.rgn_phrase_in(resp text, phrase text)
returns boolean language plpgsql immutable as $$
declare r text; p text := ''; t text; ph text;
begin
  ph := regexp_replace(coalesce(phrase, ''), '\([^)]*\)', ' xopt ', 'g');
  ph := regexp_replace(ph, '…|\.\.\.', ' xwild ', 'g');
  ph := regexp_replace(ph, '\m(something|someone|somebody|sth|sb)\M', ' xwild ', 'gi');
  r := ' ' || array_to_string(public.rgn_tokens(resp), ' ') || ' ';
  foreach t in array public.rgn_tokens(ph) loop
    if t = 'xwild' then p := p || '(\S+ ){0,6}';
    elsif t = 'xopt' then p := p || '(\S+ ){0,3}';
    else p := p || t || ' '; end if;
  end loop;
  if p !~ '[a-z0-9~]+ ' then return false; end if;
  return r ~ (' ' || p);
end $$;

-- mark one open answer; returns ok and, when wrong, a short reason
create or replace function public.rgn_open_mark(p_ex text, resp text, accept text[], model text)
returns jsonb language plpgsql immutable as $$
declare a text; n int; m int; hit text := null; core int; extra_words int;
begin
  if coalesce(btrim(resp), '') = '' then return jsonb_build_object('ok', false, 'why', 'No answer.'); end if;
  n := coalesce(array_length(public.rgn_tokens(resp), 1), 0);
  foreach a in array accept loop
    if public.rgn_phrase_in(resp, a) then hit := a; exit; end if;
  end loop;
  if p_ex = '6A' then
    if hit is null then return jsonb_build_object('ok', false, 'why', ''); end if;
    core := coalesce(array_length(public.rgn_tokens(regexp_replace(regexp_replace(hit, '\([^)]*\)', ' ', 'g'), '…|\.\.\.', ' ', 'g')), 1), 1);
    extra_words := 4;
    if hit ~ '…|\.\.\.' then extra_words := 10; end if;
    if n > core + extra_words then
      return jsonb_build_object('ok', false, 'why', 'Write only the word or phrase from the essay.');
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if hit is null then
    return jsonb_build_object('ok', false, 'why', 'Your sentence needs to use “' || regexp_replace(accept[1], '^["“]|["”]$', '', 'g') || '”.');
  end if;
  m := coalesce(array_length(public.rgn_tokens(model), 1), 4);
  if n < least(m, greatest(3, ceil(m * 0.5)::int)) then
    return jsonb_build_object('ok', false, 'why', 'Write the whole sentence.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.check_answers(p_unit int, p_ex text, p_responses jsonb)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  with marked as (
    select k.item, k.kind, k.show, k.note, k.extra,
           case when k.kind = 'model' and cardinality(k.accept) > 0
                then public.rgn_open_mark(p_ex, p_responses ->> k.item, k.accept, k.show) end as om,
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
grant execute on function public.rgn_stem(text), public.rgn_tokens(text), public.rgn_phrase_in(text, text), public.rgn_open_mark(text, text, text[], text) to authenticated;

-- Numbers in answers: as in IELTS, a number may be written in figures or in words.
-- two billion = 2 billion = 2,000,000,000 = 2bn ; sixty-four = 64 ; one hundred and five = 105
-- rgn_num turns every number in a text into plain figures, so both the answer and the key are compared that way.
-- Only adds matches where the numbers are the same; every answer accepted before is still accepted.

create or replace function public.rgn_num(t text)
returns text
language plpgsql immutable
set search_path = public
as $$
declare
  small constant jsonb := '{"zero":0,"one":1,"two":2,"three":3,"four":4,"five":5,"six":6,"seven":7,"eight":8,"nine":9,"ten":10,
    "eleven":11,"twelve":12,"thirteen":13,"fourteen":14,"fifteen":15,"sixteen":16,"seventeen":17,"eighteen":18,"nineteen":19,
    "twenty":20,"thirty":30,"forty":40,"fifty":50,"sixty":60,"seventy":70,"eighty":80,"ninety":90}';
  scale constant jsonb := '{"thousand":1000,"million":1000000,"billion":1000000000,"bn":1000000000,"trillion":1000000000000}';
  s text; prev text; w text[]; n int; i int := 1; tok text; outw text[] := '{}';
  total numeric; cur numeric; digits boolean; got boolean; v numeric; vs text;
begin
  if t is null then return null; end if;
  s := lower(t);
  -- 2,000,000 -> 2000000 (one comma at a time, from the left)
  loop prev := s; s := regexp_replace(s, '(\d),(\d{3})(?!\d)', '\1\2'); exit when s = prev; end loop;
  -- 2bn, 2billion -> 2 bn, 2 billion
  s := regexp_replace(s, '(\d)(thousand|million|billion|trillion|bn)\M', '\1 \2', 'g');
  w := regexp_split_to_array(btrim(regexp_replace(s, '[\s-]+', ' ', 'g')), ' ');
  n := coalesce(array_length(w, 1), 0);
  while i <= n loop
    tok := w[i];
    if tok ~ '^\d+(\.\d+)?$' or small ? tok then
      total := 0; cur := 0; digits := false; got := false;
      while i <= n loop
        tok := w[i];
        if tok ~ '^\d+(\.\d+)?$' then
          exit when got;                          -- two numbers in a row stay two numbers
          cur := tok::numeric; digits := true; got := true;
        elsif small ? tok then
          exit when digits and cur <> 0;
          -- twenty five, one hundred five: yes ; nineteen seventy: no, those stay two numbers
          exit when got and not (cur % 100 = 0 or (cur % 100 >= 20 and cur % 10 = 0 and (small ->> tok)::numeric < 10));
          cur := cur + (small ->> tok)::numeric; got := true;
        elsif tok = 'hundred' and got then
          cur := (case when cur = 0 then 1 else cur end) * 100;
        elsif scale ? tok and got then
          total := total + (case when cur = 0 then 1 else cur end) * (scale ->> tok)::numeric; cur := 0; digits := false;
        elsif tok = 'and' and got and i < n and small ? w[i + 1] then
          null;                                   -- one hundred and five
        else
          exit;
        end if;
        i := i + 1;
      end loop;
      v := total + cur;
      vs := v::text;
      if vs like '%.%' then vs := rtrim(rtrim(vs, '0'), '.'); end if;
      outw := outw || vs;
    else
      outw := outw || tok;
      i := i + 1;
    end if;
  end loop;
  return array_to_string(outw, ' ');
end
$$;
revoke all on function public.rgn_num(text) from public, anon;
grant execute on function public.rgn_num(text) to authenticated;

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
                     or (public.rgn_norm(p_responses ->> k.item) ~ '\d|\m(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|bn|zero)\M'
                         and public.rgn_num(public.rgn_norm(p_responses ->> k.item)) = any (array(select public.rgn_num(x) from unnest(k.accept) x)))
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

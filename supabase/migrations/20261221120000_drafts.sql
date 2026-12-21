-- Batch E: the work of each student on a unit is kept on the server, so it opens on any device.
-- One row per student per page (key = unit01 to unit21). Students read only their own rows, the teacher reads all.
-- Writing goes only through save_draft, which refuses to overwrite a newer copy saved from another device.

create table if not exists public.drafts (
  student_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9:_-]{1,120}$'),
  data jsonb not null default '{}'::jsonb check (octet_length(data::text) <= 600000),
  rev bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (student_id, key)
);

alter table public.drafts enable row level security;
revoke all on public.drafts from anon;
revoke insert, update, delete on public.drafts from authenticated;
grant select on public.drafts to authenticated;

drop policy if exists drafts_read on public.drafts;
create policy drafts_read on public.drafts for select to authenticated
  using (student_id = auth.uid() or public.is_teacher());

-- Save a draft. p_rev is the version this device last saw (0 for none).
-- Returns the new version, or -1 when another device saved first: the page then reads that copy, combines it and tries again.
create or replace function public.save_draft(p_key text, p_data jsonb, p_rev bigint)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  cur bigint;
begin
  if auth.uid() is null or not exists (select 1 from public.students where user_id = auth.uid() and active) then
    raise exception 'Only students save drafts';
  end if;
  if p_key is null or p_key !~ '^[a-z0-9:_-]{1,120}$' then
    raise exception 'Bad draft key';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 600000 then
    raise exception 'Draft is too large';
  end if;
  select rev into cur from public.drafts where student_id = auth.uid() and key = p_key for update;
  if not found then
    if coalesce(p_rev, 0) <> 0 then
      return -1;
    end if;
    insert into public.drafts (student_id, key, data, rev) values (auth.uid(), p_key, p_data, 1)
      on conflict (student_id, key) do nothing;
    if not found then
      return -1;
    end if;
    return 1;
  end if;
  if cur <> coalesce(p_rev, 0) then
    return -1;
  end if;
  update public.drafts set data = p_data, rev = cur + 1, updated_at = now()
   where student_id = auth.uid() and key = p_key;
  return cur + 1;
end $$;

revoke all on function public.save_draft(text, jsonb, bigint) from public, anon;
grant execute on function public.save_draft(text, jsonb, bigint) to authenticated;

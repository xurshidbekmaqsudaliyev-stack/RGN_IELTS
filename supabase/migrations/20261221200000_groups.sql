-- Groups: lesson schedule, group settings, archive, and announcements for students.
-- Nothing here changes existing homework, attempts, writing or drafts.

-- groups: schedule, settings and archive ------------------------------------
alter table public.groups add column if not exists days int[] not null default '{}';
alter table public.groups add column if not exists lesson_time time;
alter table public.groups add column if not exists settings jsonb not null default '{}'::jsonb;
alter table public.groups add column if not exists archived_at timestamptz;

alter table public.groups drop constraint if exists groups_days_ok;
alter table public.groups add constraint groups_days_ok check (days <@ array[1, 2, 3, 4, 5, 6, 7] and cardinality(days) <= 7);
alter table public.groups drop constraint if exists groups_settings_ok;
alter table public.groups add constraint groups_settings_ok check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 2000);
alter table public.groups drop constraint if exists groups_name_ok;
alter table public.groups add constraint groups_name_ok check (char_length(btrim(name)) between 1 and 60);

-- announcements ---------------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1500),
  important boolean not null default false,
  show_until timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists announcements_group_idx on public.announcements (group_id, show_until);

alter table public.announcements enable row level security;
revoke all on public.announcements from anon;
grant select, insert, update, delete on public.announcements to authenticated;
drop policy if exists announcements_teacher on public.announcements;
create policy announcements_teacher on public.announcements for all using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists announcements_member on public.announcements;
create policy announcements_member on public.announcements for select using (group_id = public.my_group() and show_until > now());

-- who has seen an announcement (acked = tapped Got it) ---------------------
create table if not exists public.announcement_seen (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  seen_at timestamptz not null default now(),
  acked boolean not null default false,
  primary key (announcement_id, student_id)
);

alter table public.announcement_seen enable row level security;
revoke all on public.announcement_seen from anon;
revoke all on public.announcement_seen from authenticated;
grant select on public.announcement_seen to authenticated;
drop policy if exists announcement_seen_read on public.announcement_seen;
create policy announcement_seen_read on public.announcement_seen for select using (student_id = auth.uid() or public.is_teacher());

-- students record that they saw an announcement of their own group, nothing else
create or replace function public.mark_seen(p_id uuid, p_ack boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if not exists (
    select 1 from public.announcements a
    where a.id = p_id and a.group_id = public.my_group()
  ) then
    return;
  end if;
  insert into public.announcement_seen (announcement_id, student_id, acked)
  values (p_id, auth.uid(), coalesce(p_ack, false))
  on conflict (announcement_id, student_id)
  do update set acked = public.announcement_seen.acked or excluded.acked;
end;
$$;
revoke all on function public.mark_seen(uuid, boolean) from public;
revoke all on function public.mark_seen(uuid, boolean) from anon;
grant execute on function public.mark_seen(uuid, boolean) to authenticated;

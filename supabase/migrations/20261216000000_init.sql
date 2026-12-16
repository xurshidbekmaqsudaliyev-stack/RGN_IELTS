-- RGN_IELTS: initial migration. Creates a small table used to confirm the deployment pipeline works.
create table if not exists public.app_meta (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_meta enable row level security;
insert into public.app_meta (key, value) values ('schema_version', '0')
  on conflict (key) do update set value = excluded.value, updated_at = now();

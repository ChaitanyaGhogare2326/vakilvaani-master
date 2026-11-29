-- VakilVaani hosted data baseline. Apply with Supabase CLI or the SQL editor.
-- Client-supplied role metadata is recorded as a request only. New accounts always begin as citizens;
-- an administrator must verify an advocate and promote profiles.role outside the client app.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  phone text,
  requested_role text not null default 'citizen' check (requested_role in ('citizen', 'advocate')),
  role text not null default 'citizen' check (role in ('citizen', 'advocate')),
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

create policy "profile: read own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profile: edit own display name" on public.profiles
  for update to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create or replace function public.provision_vakilvaani_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, phone, requested_role, role, verification_status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    new.phone,
    case when new.raw_user_meta_data ->> 'requested_role' = 'advocate' then 'advocate' else 'citizen' end,
    'citizen',
    case when new.phone_confirmed_at is not null and coalesce(new.raw_user_meta_data ->> 'requested_role', 'citizen') = 'citizen' then 'verified' else 'pending' end
  )
  on conflict (id) do update set
    phone = excluded.phone,
    display_name = case when public.profiles.display_name = '' then excluded.display_name else public.profiles.display_name end,
    verification_status = case
      when public.profiles.requested_role = 'citizen' and new.phone_confirmed_at is not null then 'verified'
      else public.profiles.verification_status
    end,
    updated_at = now();
  return new;
end;
$$;

revoke all on function public.provision_vakilvaani_profile() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_vakilvaani on auth.users;
create trigger on_auth_user_created_vakilvaani
after insert or update of phone_confirmed_at on auth.users
for each row execute procedure public.provision_vakilvaani_profile();

create table if not exists public.user_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1 check (schema_version = 1),
  updated_at timestamptz not null default now(),
  constraint workspace_payload_size check (octet_length(data::text) <= 4000000)
);

alter table public.user_workspaces enable row level security;
revoke all on public.user_workspaces from anon, authenticated;
grant select, insert, update, delete on public.user_workspaces to authenticated;
create policy "workspace: read own" on public.user_workspaces
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "workspace: create own" on public.user_workspaces
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "workspace: update own" on public.user_workspaces
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "workspace: delete own" on public.user_workspaces
  for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.is_verified_advocate(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = target_user_id and p.role = 'advocate' and p.verification_status = 'verified'
  );
$$;
revoke all on function public.is_verified_advocate(uuid) from public, anon;
grant execute on function public.is_verified_advocate(uuid) to authenticated;

-- Admin-managed directory; never trust self-reported role metadata as advocate verification.
create table if not exists public.advocate_directory (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null,
  district text not null,
  languages text[] not null default array['mr', 'hi', 'en'],
  accepting_clients boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.advocate_directory enable row level security;
revoke all on public.advocate_directory from anon, authenticated;
grant select on public.advocate_directory to authenticated;
create policy "directory: signed-in users see listed verified advocates" on public.advocate_directory
  for select to authenticated using (
    accepting_clients and (select public.is_verified_advocate(user_id))
  );

create table if not exists public.brief_shares (
  id uuid primary key default gen_random_uuid(),
  citizen_user_id uuid not null references auth.users(id) on delete cascade,
  advocate_user_id uuid not null references auth.users(id) on delete cascade,
  body jsonb not null,
  consent_at timestamptz not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint brief_payload_size check (octet_length(body::text) <= 1000000),
  constraint distinct_share_members check (citizen_user_id <> advocate_user_id)
);

create index if not exists brief_shares_citizen_idx on public.brief_shares (citizen_user_id, created_at desc);
create index if not exists brief_shares_advocate_idx on public.brief_shares (advocate_user_id, created_at desc);
alter table public.brief_shares enable row level security;
revoke all on public.brief_shares from anon, authenticated;
grant select, insert, delete on public.brief_shares to authenticated;
grant update (read_at) on public.brief_shares to authenticated;
create policy "brief: citizen reads own" on public.brief_shares
  for select to authenticated using ((select auth.uid()) = citizen_user_id);
create policy "brief: assigned advocate reads after verification" on public.brief_shares
  for select to authenticated using (
    (select auth.uid()) = advocate_user_id and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'advocate' and p.verification_status = 'verified'
    )
  );
create policy "brief: assigned advocate marks read" on public.brief_shares
  for update to authenticated using (
    (select auth.uid()) = advocate_user_id and
    (select public.is_verified_advocate((select auth.uid())))
  ) with check (
    (select auth.uid()) = advocate_user_id and
    (select public.is_verified_advocate((select auth.uid())))
  );
create policy "brief: citizen shares with verified advocate after consent" on public.brief_shares
  for insert to authenticated with check (
    (select auth.uid()) = citizen_user_id and consent_at is not null and
    (select public.is_verified_advocate(advocate_user_id))
  );
create policy "brief: citizen can revoke own share" on public.brief_shares
  for delete to authenticated using ((select auth.uid()) = citizen_user_id);
create policy "brief: assigned advocate can clear received share" on public.brief_shares
  for delete to authenticated using ((select auth.uid()) = advocate_user_id);

-- Private bucket for source files when file uploads are moved off-device.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('legal-documents', 'legal-documents', false, 20971520, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 20971520,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

create policy "private document: upload to own folder" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'legal-documents' and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
create policy "private document: read own folder" on storage.objects
  for select to authenticated using (
    bucket_id = 'legal-documents' and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
create policy "private document: delete own folder" on storage.objects
  for delete to authenticated using (
    bucket_id = 'legal-documents' and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- Shared per-user AI quota for serverless instances. Only a server holding the service-role key may execute it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.ai_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null check (request_count between 1 and 11)
);
revoke all on private.ai_rate_limits from public, anon, authenticated;
create or replace function public.consume_vakilvaani_ai_limit(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed boolean;
  current_window timestamptz := date_trunc('minute', now());
begin
  insert into private.ai_rate_limits as limits (user_id, window_start, request_count)
  values (p_user_id, current_window, 1)
  on conflict (user_id) do update set
    window_start = case when limits.window_start < current_window then current_window else limits.window_start end,
    request_count = case when limits.window_start < current_window then 1 else least(limits.request_count + 1, 11) end
  returning request_count <= 10 into allowed;
  return allowed;
end;
$$;
revoke all on function public.consume_vakilvaani_ai_limit(uuid) from public, anon, authenticated;
grant execute on function public.consume_vakilvaani_ai_limit(uuid) to service_role;

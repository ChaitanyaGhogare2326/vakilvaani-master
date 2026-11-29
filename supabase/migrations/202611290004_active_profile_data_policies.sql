-- Revoke hosted case-data access from suspended/pending users even while an old JWT remains valid.
-- Account closure remains available through the owner-authenticated server endpoint.

create or replace function public.is_active_vakilvaani_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.verification_status = 'verified'
  );
$$;
revoke all on function public.is_active_vakilvaani_user() from public, anon;
grant execute on function public.is_active_vakilvaani_user() to authenticated;

-- A phone metadata update must not unsuspend an account. Only pending citizens are
-- promoted automatically after phone confirmation; suspension requires admin action.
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
      when public.profiles.verification_status = 'pending'
        and public.profiles.requested_role = 'citizen'
        and new.phone_confirmed_at is not null then 'verified'
      else public.profiles.verification_status
    end,
    updated_at = now();
  return new;
end;
$$;

drop policy if exists "workspace: read own" on public.user_workspaces;
drop policy if exists "workspace: create own" on public.user_workspaces;
drop policy if exists "workspace: update own" on public.user_workspaces;
drop policy if exists "workspace: delete own" on public.user_workspaces;
create policy "workspace: active user reads own" on public.user_workspaces
  for select to authenticated using ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()));
create policy "workspace: active user creates own" on public.user_workspaces
  for insert to authenticated with check ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()));
create policy "workspace: active user updates own" on public.user_workspaces
  for update to authenticated using ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()))
  with check ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()));
create policy "workspace: active user deletes own" on public.user_workspaces
  for delete to authenticated using ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()));

drop policy if exists "account data clear: read own marker" on public.account_data_tombstones;
drop policy if exists "account data clear: write own marker" on public.account_data_tombstones;
drop policy if exists "account data clear: refresh own marker" on public.account_data_tombstones;
create policy "account data clear: active user reads own marker" on public.account_data_tombstones
  for select to authenticated using ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()));
create policy "account data clear: active user writes own marker" on public.account_data_tombstones
  for insert to authenticated with check ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()));
create policy "account data clear: active user refreshes own marker" on public.account_data_tombstones
  for update to authenticated using ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()))
  with check ((select auth.uid()) = user_id and (select public.is_active_vakilvaani_user()));

drop policy if exists "brief: citizen reads own" on public.brief_shares;
drop policy if exists "brief: assigned advocate reads after verification" on public.brief_shares;
drop policy if exists "brief: assigned advocate marks read" on public.brief_shares;
drop policy if exists "brief: citizen shares with verified advocate after consent" on public.brief_shares;
drop policy if exists "brief: citizen can revoke own share" on public.brief_shares;
drop policy if exists "brief: assigned advocate can clear received share" on public.brief_shares;
create policy "brief: active citizen reads own" on public.brief_shares
  for select to authenticated using (
    (select auth.uid()) = citizen_user_id and
    (select public.is_active_vakilvaani_user()) and
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'citizen')
  );
create policy "brief: active verified advocate reads assigned" on public.brief_shares
  for select to authenticated using (
    (select auth.uid()) = advocate_user_id and (select public.is_verified_advocate((select auth.uid())))
  );
create policy "brief: active verified advocate marks read" on public.brief_shares
  for update to authenticated using (
    (select auth.uid()) = advocate_user_id and (select public.is_verified_advocate((select auth.uid())))
  ) with check (
    (select auth.uid()) = advocate_user_id and (select public.is_verified_advocate((select auth.uid())))
  );
create policy "brief: active citizen shares with verified advocate" on public.brief_shares
  for insert to authenticated with check (
    (select auth.uid()) = citizen_user_id and
    (select public.is_active_vakilvaani_user()) and
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'citizen') and
    consent_at is not null and (select public.is_verified_advocate(advocate_user_id))
  );
create policy "brief: active citizen revokes own share" on public.brief_shares
  for delete to authenticated using (
    (select auth.uid()) = citizen_user_id and (select public.is_active_vakilvaani_user())
  );
create policy "brief: verified advocate clears assigned share" on public.brief_shares
  for delete to authenticated using (
    (select auth.uid()) = advocate_user_id and (select public.is_verified_advocate((select auth.uid())))
  );

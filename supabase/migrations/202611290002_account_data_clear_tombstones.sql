-- Prevent a stale browser cache from silently restoring data after the user clears their workspace.
create table if not exists public.account_data_tombstones (
  user_id uuid primary key references auth.users(id) on delete cascade,
  deleted_at timestamptz not null default now()
);

alter table public.account_data_tombstones enable row level security;
revoke all on public.account_data_tombstones from anon, authenticated;
grant select, insert on public.account_data_tombstones to authenticated;
grant update on public.account_data_tombstones to authenticated;

create policy "account data clear: read own marker" on public.account_data_tombstones
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "account data clear: write own marker" on public.account_data_tombstones
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "account data clear: refresh own marker" on public.account_data_tombstones
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

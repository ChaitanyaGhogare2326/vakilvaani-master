-- A still-unexpired JWT must not retain private storage access after its account is suspended or deleted.
drop policy if exists "private document: upload to own folder" on storage.objects;
drop policy if exists "private document: read own folder" on storage.objects;
drop policy if exists "private document: delete own folder" on storage.objects;

create policy "private document: upload to active own folder" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'legal-documents' and
    (storage.foldername(name))[1] = (select auth.uid()::text) and
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.verification_status = 'verified'
    )
  );

create policy "private document: read active own folder" on storage.objects
  for select to authenticated using (
    bucket_id = 'legal-documents' and
    (storage.foldername(name))[1] = (select auth.uid()::text) and
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.verification_status = 'verified'
    )
  );

create policy "private document: delete active own folder" on storage.objects
  for delete to authenticated using (
    bucket_id = 'legal-documents' and
    (storage.foldername(name))[1] = (select auth.uid()::text) and
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.verification_status = 'verified'
    )
  );

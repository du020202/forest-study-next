-- 스캔 보관 버킷 study-scans (비공개). 여러 번 실행해도 된다.
-- 브라우저에서 줄인 WebP/JPEG 만 받는다. 파일 하나 2MB 까지. 경로는 s/ 아래.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-scans', 'study-scans', false, 2097152, array['image/webp','image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 아이가 읽어도 되는 스캔 파일인지 (kid_visible 인 스캔의 본문/썸네일 경로)
create or replace function private.study_scan_visible(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_members where user_id = (select auth.uid()))
     and exists (select 1 from public.study_scans s
                 where s.kid_visible and (s.path = p_name or s.thumb_path = p_name));
$$;
revoke all on function private.study_scan_visible(text) from public, anon;
grant execute on function private.study_scan_visible(text) to authenticated;

drop policy if exists "study scans read"           on storage.objects;
drop policy if exists "study scans parents upload" on storage.objects;
drop policy if exists "study scans parents delete" on storage.objects;

create policy "study scans read" on storage.objects for select to authenticated
  using (bucket_id = 'study-scans'
         and ((select private.is_parent()) or (select private.study_scan_visible(name))));
create policy "study scans parents upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'study-scans' and (select private.is_parent()) and (storage.foldername(name))[1] = 's');
create policy "study scans parents delete" on storage.objects for delete to authenticated
  using (bucket_id = 'study-scans' and (select private.is_parent()));

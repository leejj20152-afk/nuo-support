-- 누오서포트 '내 정보' 증명사진/업체 로고 업로드 정상화
-- migrate-id-photo.sql / migrate-signup-market.sql / migrate-points-purpose.sql 의 profiles 컬럼과
-- id-photos 스토리지 정책만 추려 적용합니다. 함수(get_job_detail, handle_new_user)는 바꾸지 않습니다.
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- 1. 증명사진 / 업체 로고
alter table public.profiles
  add column if not exists id_photo_path text,
  add column if not exists id_photo_kind text not null default 'id_photo';

do $$ begin
  alter table public.profiles
    add constraint profiles_id_photo_path_len
    check (id_photo_path is null or char_length(id_photo_path) <= 300);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_id_photo_kind_valid
    check (id_photo_kind in ('id_photo', 'company_logo'));
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_freelancer_id_photo_only
    check (member_type <> 'freelancer' or id_photo_kind = 'id_photo');
exception when duplicate_object then null;
end $$;

-- 2. 세션 프로필 조회(lib/session.ts PROFILE_COLUMNS)가 한 번에 성공하도록 함께 쓰는 컬럼
alter table public.profiles
  add column if not exists business_number text,
  add column if not exists company_phone text,
  add column if not exists postcode text,
  add column if not exists company_address text,
  add column if not exists company_address_detail text;

do $$ begin
  create type public.activity_purpose as enum ('request', 'perform', 'both');
exception when duplicate_object then null;
end $$;

alter table public.profiles
  add column if not exists activity_purpose public.activity_purpose not null default 'both';

-- 3. 비공개 id-photos 버킷 및 본인/관리자 정책 (서버 업로드는 service_role 사용)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('id-photos', 'id-photos', false, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists id_photos_owner_or_admin_read on storage.objects;
create policy id_photos_owner_or_admin_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'id-photos'
    and (public.is_admin_user() or (storage.foldername(name))[1] = auth.uid()::text)
  );

drop policy if exists id_photos_owner_or_admin_write on storage.objects;
create policy id_photos_owner_or_admin_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'id-photos'
    and (public.is_admin_user() or (storage.foldername(name))[1] = auth.uid()::text)
  );

drop policy if exists id_photos_owner_or_admin_delete on storage.objects;
create policy id_photos_owner_or_admin_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'id-photos'
    and (public.is_admin_user() or (storage.foldername(name))[1] = auth.uid()::text)
  );

notify pgrst, 'reload schema';

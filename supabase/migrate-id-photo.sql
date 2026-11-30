-- 누오서포트(NUO Support) 업체 관계자 증명사진 업로드 및 접근 제어 마이그레이션
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- ---------------------------------------------------------------------------
-- 1. profiles 컬럼 추가: id_photo_path (비공개 Storage 오브젝트 경로)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists id_photo_path text;

do $$ begin
  alter table public.profiles
    add constraint profiles_id_photo_path_len
    check (id_photo_path is null or char_length(id_photo_path) <= 300);
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 2. 비공개 Storage 버킷 (id-photos) 및 RLS 정책
--    일반 공개 URL을 차단(public = false)하고,
--    관리자·본인·매칭된 의뢰자(승인 완료)만 서버 검증 API(/api/id-photo/[profileId])로 열람합니다.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'id-photos',
  'id-photos',
  false,
  524288,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists id_photos_owner_or_admin_read on storage.objects;
create policy id_photos_owner_or_admin_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'id-photos'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists id_photos_owner_or_admin_write on storage.objects;
create policy id_photos_owner_or_admin_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'id-photos'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists id_photos_owner_or_admin_update on storage.objects;
create policy id_photos_owner_or_admin_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'id-photos'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists id_photos_owner_or_admin_delete on storage.objects;
create policy id_photos_owner_or_admin_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'id-photos'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

-- ---------------------------------------------------------------------------
-- 3. get_job_detail RPC 업데이트: 매칭 시 수락자 증명사진 보유 여부 반환
-- ---------------------------------------------------------------------------

create or replace function public.get_job_detail(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_job public.jobs%rowtype;
  v_req public.profiles%rowtype;
  v_acc_label text;
  v_acc_phone text;
  v_acc_name text;
  v_acc_company text;
  v_acc_photo text;
  v_show boolean := false;
  v_in_region boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_me from public.profiles where id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_profile');
  end if;

  select * into v_job from public.jobs where id = p_job_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_in_region := exists (
    select 1 from public.profile_regions r
    where r.profile_id = v_uid
      and r.sido = v_job.sido
      and r.sigungu = v_job.sigungu
  );

  if not (
    v_me.is_admin
    or v_job.requester_id = v_uid
    or v_job.matched_profile_id = v_uid
    or (
      v_me.status = 'approved'
      and v_in_region
      and v_job.completed_at is null
      and v_job.status in ('open', 'matched')
    )
  ) then
    if v_me.status <> 'approved' and v_job.requester_id <> v_uid then
      return jsonb_build_object('ok', false, 'code', 'not_approved');
    end if;
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select * into v_req from public.profiles where id = v_job.requester_id;
  select
    public.profile_label(p.member_type, p.company_name, p.contact_name),
    p.phone,
    p.contact_name,
    p.company_name,
    p.id_photo_path
  into v_acc_label, v_acc_phone, v_acc_name, v_acc_company, v_acc_photo
  from public.profiles p
  where p.id = v_job.matched_profile_id;

  v_show := v_job.status = 'matched'
    and (
      v_uid = v_job.requester_id
      or v_uid = v_job.matched_profile_id
      or v_me.is_admin
    );

  return jsonb_build_object(
    'ok', true,
    'job', jsonb_build_object(
      'id', v_job.id,
      'sido', v_job.sido,
      'sigungu', v_job.sigungu,
      'address_detail', v_job.address_detail,
      'work_type', v_job.work_type,
      'visit_at', v_job.visit_at,
      'description', v_job.description,
      'fee', v_job.fee,
      'status', v_job.status,
      'created_at', v_job.created_at,
      'notified_count', v_job.notified_count,
      'requester_id', v_job.requester_id,
      'matched_profile_id', v_job.matched_profile_id,
      'completed_at', v_job.completed_at,
      'last_cancelled_at', v_job.last_cancelled_at,
      'last_cancel_reason', case
        when v_uid = v_job.requester_id
          or v_uid = v_job.last_cancelled_by
          or v_me.is_admin
          then v_job.last_cancel_reason
        else null
      end,
      'is_requester', v_uid = v_job.requester_id,
      'is_accepter', v_job.matched_profile_id is not null and v_uid = v_job.matched_profile_id,
      'show_contacts', v_show,
      'requester_label', case
        when v_show or v_uid = v_job.requester_id
          then public.profile_label(v_req.member_type, v_req.company_name, v_req.contact_name)
        else null
      end,
      'accepter_label', case
        when v_show or v_job.status = 'matched' then v_acc_label
        else null
      end,
      'requester_phone', case when v_show then v_req.phone else null end,
      'accepter_phone', case when v_show then v_acc_phone else null end,
      'requester_name', case when v_show then v_req.contact_name else null end,
      'accepter_name', case when v_show then v_acc_name else null end,
      'requester_company', case when v_show then v_req.company_name else null end,
      'accepter_company', case when v_show then v_acc_company else null end,
      'accepter_has_id_photo', case when v_show and v_acc_photo is not null and v_acc_photo <> '' then true else false end
    )
  );
end;
$$;

revoke all on function public.get_job_detail(uuid) from public;
grant execute on function public.get_job_detail(uuid) to authenticated;

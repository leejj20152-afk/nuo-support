-- 누오서포트 관리자 의뢰 영구삭제 + 내 정보 수정
-- Supabase SQL Editor 또는 Management API로 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- 1) admin_job_deletions: 관리자 영구삭제 감사 기록 (삭제 시점의 의뢰 스냅샷)
-- 2) admin_delete_job(p_job_id): 관리자만 상태와 관계없이 의뢰를 영구삭제
--    - job_applications / job_ratings 는 FK ON DELETE CASCADE, point_transactions.job_id 는 SET NULL(포인트 원장 보존)
--    - 매칭 작업자의 누적 별점·평가 건수·수행 완료 건수를 job_ratings/jobs 기준으로 재집계
--    - 의뢰자 본인 '요청중' 삭제(delete_requester_job)는 변경하지 않습니다.
-- 3) update_my_profile(...): 로그인 회원 본인 프로필과 활동 지역을 한 트랜잭션으로 수정
--    - 회원 유형·승인 상태·포인트·관리자 여부는 변경하지 않습니다.

create table if not exists public.admin_job_deletions (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  deleted_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz not null default now(),
  reason text,
  job_snapshot jsonb not null
);

create index if not exists admin_job_deletions_deleted_at_idx
  on public.admin_job_deletions (deleted_at desc);

alter table public.admin_job_deletions enable row level security;

drop policy if exists admin_job_deletions_select on public.admin_job_deletions;
create policy admin_job_deletions_select on public.admin_job_deletions
  for select using (public.is_admin_user());

revoke all on public.admin_job_deletions from anon, authenticated;
grant select on public.admin_job_deletions to authenticated;
grant all on public.admin_job_deletions to service_role;

create or replace function public.admin_delete_job(p_job_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_worker uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_worker := v_job.matched_profile_id;
  if v_worker is null then
    select r.worker_id into v_worker from public.job_ratings r where r.job_id = p_job_id;
  end if;

  insert into public.admin_job_deletions (job_id, deleted_by, reason, job_snapshot)
  values (p_job_id, v_uid, nullif(left(trim(coalesce(p_reason, '')), 300), ''), to_jsonb(v_job));

  delete from public.job_applications where job_id = p_job_id;
  delete from public.job_ratings where job_id = p_job_id;
  delete from public.jobs where id = p_job_id;

  if v_worker is not null then
    update public.profiles p
    set rating_total_score = coalesce((select sum(r.score)::integer from public.job_ratings r where r.worker_id = v_worker), 0),
        rating_count = coalesce((select count(*)::integer from public.job_ratings r where r.worker_id = v_worker), 0),
        completed_job_count = coalesce((
          select count(*)::integer from public.jobs j
          where j.matched_profile_id = v_worker and j.completed_at is not null and j.status <> 'cancelled'
        ), 0)
    where p.id = v_worker;
  end if;

  return jsonb_build_object('ok', true, 'code', 'deleted', 'job_id', p_job_id);
end;
$$;

revoke all on function public.admin_delete_job(uuid, text) from public, anon;
grant execute on function public.admin_delete_job(uuid, text) to authenticated, service_role;

create or replace function public.update_my_profile(
  p_company_name text,
  p_business_number text,
  p_contact_name text,
  p_phone text,
  p_company_phone text,
  p_postcode text,
  p_company_address text,
  p_company_address_detail text,
  p_base_location text,
  p_regions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_region_count integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if not found or v_profile.withdrawn_at is not null or v_profile.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if p_regions is null or jsonb_typeof(p_regions) <> 'array' then
    return jsonb_build_object('ok', false, 'code', 'bad_regions');
  end if;
  select count(*) into v_region_count from jsonb_array_elements(p_regions);
  if v_region_count < 1 or v_region_count > 300 then
    return jsonb_build_object('ok', false, 'code', 'bad_regions');
  end if;

  if exists (select 1 from public.profiles where phone = p_phone and id <> v_uid) then
    return jsonb_build_object('ok', false, 'code', 'phone_taken');
  end if;

  update public.profiles
  set company_name = case when v_profile.member_type = 'freelancer' then '프리랜서' else p_company_name end,
      business_number = case when v_profile.member_type = 'freelancer' then null else p_business_number end,
      contact_name = p_contact_name,
      phone = p_phone,
      company_phone = p_company_phone,
      postcode = p_postcode,
      company_address = p_company_address,
      company_address_detail = p_company_address_detail,
      base_location = p_base_location
  where id = v_uid;

  delete from public.profile_regions where profile_id = v_uid;
  insert into public.profile_regions (profile_id, sido, sigungu)
  select distinct v_uid, trim(e ->> 'sido'), trim(e ->> 'sigungu')
  from jsonb_array_elements(p_regions) e
  where coalesce(trim(e ->> 'sido'), '') <> '' and coalesce(trim(e ->> 'sigungu'), '') <> '';

  return jsonb_build_object('ok', true, 'code', 'updated');
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'phone_taken');
  when check_violation then
    return jsonb_build_object('ok', false, 'code', 'invalid');
end;
$$;

revoke all on function public.update_my_profile(text, text, text, text, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.update_my_profile(text, text, text, text, text, text, text, text, text, jsonb) to authenticated;

notify pgrst, 'reload schema';

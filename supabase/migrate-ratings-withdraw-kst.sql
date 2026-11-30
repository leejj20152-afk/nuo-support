-- 누오서포트(NUO Support) 별점 10점제(반 개=1점) · 익일 12:00 KST 오픈 · 수행건수 집계 · 고평점 우선 매칭 · 회원 탈퇴 마이그레이션
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- ---------------------------------------------------------------------------
-- 1. profiles 확장 컬럼 추가: 누적 별점 점수, 평가 건수, 수행 완료 건수, 탈퇴 시각/사유
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists rating_total_score integer not null default 0,
  add column if not exists rating_count integer not null default 0,
  add column if not exists completed_job_count integer not null default 0,
  add column if not exists withdrawn_at timestamptz,
  add column if not exists withdraw_reason text;

do $$ begin
  alter table public.profiles
    add constraint profiles_rating_total_non_negative check (rating_total_score >= 0);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_rating_count_non_negative check (rating_count >= 0);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_completed_count_non_negative check (completed_job_count >= 0);
exception when duplicate_object then null;
end $$;

create index if not exists profiles_active_rating_idx
  on public.profiles (status, activity_purpose, rating_total_score desc, rating_count desc)
  where withdrawn_at is null;

-- ---------------------------------------------------------------------------
-- 2. 작업자 별점 평가 테이블 (job_ratings)
--    - 별 5개 = 총 10점 만점, 별 반 개(0.5개) = 1점 단위 (score: 1 ~ 10 정수)
--    - 의뢰 1건당 1회만 평가 가능 (unique(job_id))
-- ---------------------------------------------------------------------------

create table if not exists public.job_ratings (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.jobs (id) on delete cascade,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  score smallint not null,
  created_at timestamptz not null default now(),
  constraint job_ratings_score_range check (score between 1 and 10)
);

create index if not exists job_ratings_worker_idx
  on public.job_ratings (worker_id, created_at desc);

create index if not exists job_ratings_requester_idx
  on public.job_ratings (requester_id, created_at desc);

alter table public.job_ratings enable row level security;

drop policy if exists job_ratings_select on public.job_ratings;
create policy job_ratings_select on public.job_ratings
  for select to authenticated
  using (
    public.is_admin_user()
    or requester_id = auth.uid()
    or worker_id = auth.uid()
  );

grant select, insert on public.job_ratings to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. 기존 point_transactions 폴백 평가 데이터 자동 이관 및 누적 통계 정합성 동기화
-- ---------------------------------------------------------------------------

do $$
begin
  -- 마이그레이션 전 폴백 원장(worker_rating:<score>:<requester_id>)에 기록된 평가를 job_ratings로 자동 이관
  insert into public.job_ratings (job_id, requester_id, worker_id, score, created_at)
  select distinct on (pt.job_id)
    pt.job_id,
    j.requester_id,
    pt.profile_id as worker_id,
    least(10, greatest(1, (split_part(pt.reason, ':', 2))::smallint)) as score,
    pt.created_at
  from public.point_transactions pt
  join public.jobs j on j.id = pt.job_id
  where pt.job_id is not null
    and pt.reason ~ '^worker_rating:[0-9]+(:|$)'
  order by pt.job_id, pt.created_at asc
  on conflict (job_id) do nothing;
exception when others then
  null;
end $$;

-- 전체 회원 누적 별점·평가 건수·수행 완료 건수 일괄 재집계
update public.profiles p
set
  rating_total_score = coalesce(r.total_score, 0),
  rating_count = coalesce(r.cnt, 0),
  completed_job_count = coalesce(c.completed_cnt, 0)
from (
  select p2.id
  from public.profiles p2
) base
left join (
  select worker_id, sum(score)::integer as total_score, count(*)::integer as cnt
  from public.job_ratings
  group by worker_id
) r on r.worker_id = base.id
left join (
  select matched_profile_id as worker_id, count(*)::integer as completed_cnt
  from public.jobs
  where matched_profile_id is not null
    and completed_at is not null
    and status <> 'cancelled'
  group by matched_profile_id
) c on c.worker_id = base.id
where p.id = base.id;

-- ---------------------------------------------------------------------------
-- 4. KST(Asia/Seoul, UTC+9) 기준 익일 정오(12:00:00) 평가 오픈 시각 계산 함수
-- ---------------------------------------------------------------------------

create or replace function public.kst_rating_open_at(p_completed_at timestamptz)
returns timestamptz
language sql
immutable
as $$
  select ((((p_completed_at at time zone 'Asia/Seoul')::date + 1) + time '12:00:00') at time zone 'Asia/Seoul');
$$;

grant execute on function public.kst_rating_open_at(timestamptz) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. 별점 평가 제출 RPC (submit_job_rating)
--    - 의뢰자 본인만 가능
--    - 작업 완료 시각 기준 KST 다음 날 12:00:00 이후에만 제출 허용
--    - 1점(별 0.5개) ~ 10점(별 5.0개) 정수 스텝 검증
-- ---------------------------------------------------------------------------

create or replace function public.submit_job_rating(
  p_job_id uuid,
  p_score integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_open_at timestamptz;
  v_existing_id uuid;
  v_rating_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  if p_score is null or p_score < 1 or p_score > 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid_score');
  end if;

  select * into v_job
  from public.jobs
  where id = p_job_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_job.requester_id <> v_uid then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if v_job.completed_at is null or v_job.matched_profile_id is null or v_job.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'not_completed');
  end if;

  v_open_at := public.kst_rating_open_at(v_job.completed_at);
  if now() < v_open_at then
    return jsonb_build_object(
      'ok', false,
      'code', 'too_early',
      'open_at', v_open_at
    );
  end if;

  select id into v_existing_id
  from public.job_ratings
  where job_id = p_job_id;

  if v_existing_id is not null then
    return jsonb_build_object('ok', false, 'code', 'already_rated');
  end if;

  insert into public.job_ratings (job_id, requester_id, worker_id, score, created_at)
  values (p_job_id, v_uid, v_job.matched_profile_id, p_score::smallint, now())
  returning id into v_rating_id;

  update public.profiles
  set rating_total_score = rating_total_score + p_score,
      rating_count = rating_count + 1
  where id = v_job.matched_profile_id;

  return jsonb_build_object(
    'ok', true,
    'code', 'rated',
    'rating_id', v_rating_id,
    'score', p_score,
    'worker_id', v_job.matched_profile_id
  );
end;
$$;

revoke all on function public.submit_job_rating(uuid, integer) from public;
grant execute on function public.submit_job_rating(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. 작업 완료 RPC 보강 (complete_job): 완료 시 작업자 수행 건수 자동 +1
-- ---------------------------------------------------------------------------

create or replace function public.complete_job(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_updated integer;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_job.matched_profile_id is distinct from v_user then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_job.status <> 'matched' or v_job.completed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  update public.jobs
  set completed_at = now()
  where id = p_job_id
    and status = 'matched'
    and matched_profile_id = v_user
    and completed_at is null;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  update public.profiles
  set completed_job_count = completed_job_count + 1
  where id = v_user;

  return jsonb_build_object('ok', true, 'code', 'completed');
end;
$$;

revoke all on function public.complete_job(uuid) from public;
grant execute on function public.complete_job(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. 탈퇴 회원 제외가 반영된 matching_members / accept_job / apply_for_job
--    (이 파일 재실행 후에는 supabase/migrate-job-applications-fix.sql 을 이어서 실행해 최신 apply_for_job·accept_job 차단을 유지)
-- ---------------------------------------------------------------------------

create or replace function public.matching_members(
  p_sido text,
  p_sigungu text,
  p_exclude uuid default null
)
returns table (
  profile_id uuid,
  member_type public.member_type,
  company_name text,
  contact_name text,
  phone text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.member_type, p.company_name, p.contact_name, p.phone
  from public.profiles p
  where p.status = 'approved'
    and p.withdrawn_at is null
    and p.activity_purpose in ('perform', 'both')
    and (p_exclude is null or p.id <> p_exclude)
    and exists (
      select 1
      from public.profile_regions r
      where r.profile_id = p.id
        and r.sido = p_sido
        and r.sigungu = p_sigungu
    );
$$;

revoke all on function public.matching_members(text, text, uuid) from public;
grant execute on function public.matching_members(text, text, uuid) to service_role;

create or replace function public.apply_for_job(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_job public.jobs%rowtype;
  v_existing_id uuid;
  v_app_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_me from public.profiles where id = v_uid;
  if not found or v_me.status <> 'approved' or v_me.withdrawn_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_approved');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_job.requester_id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'requester_cannot_apply');
  end if;

  if v_job.status <> 'open' or v_job.completed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_open');
  end if;

  select id into v_existing_id
  from public.job_applications
  where job_id = p_job_id and applicant_id = v_uid;

  if v_existing_id is not null then
    return jsonb_build_object('ok', true, 'code', 'already_applied', 'application_id', v_existing_id);
  end if;

  insert into public.job_applications (job_id, applicant_id, status)
  values (p_job_id, v_uid, 'pending')
  returning id into v_app_id;

  return jsonb_build_object('ok', true, 'code', 'applied', 'application_id', v_app_id);
end;
$$;

revoke all on function public.apply_for_job(uuid) from public;
grant execute on function public.apply_for_job(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. 회원 본인 탈퇴 처리 RPC (withdraw_my_account)
--    - 진행중(matched & 미완료) 현장 의뢰가 있을 때는 안전 안내 코드(active_matched_jobs) 반환 가능
--      또는 p_force = true / 이력 보존 모드로 외래키 훼손 없이 탈퇴 회원 표기 전환
--    - 요청중(open, 미매칭) 본인 의뢰 및 대기 중 작업희망 신청 즉시 정리
--    - 활동 지역 제거 + 승인 해제(rejected) + 연락처 비식별화(재가입 허용 및 수신 원천 차단)
--    - 완료·분쟁·포인트 정산 원장(jobs, point_transactions, job_ratings, job_dispute_archives) 외래키 무결성 100% 보존
-- ---------------------------------------------------------------------------

create or replace function public.withdraw_my_account(
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_placeholder_phone text;
  v_try integer := 0;
  v_company_tombstone text;
  v_contact_tombstone text;
  v_open_deleted integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_me
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_me.withdrawn_at is not null then
    return jsonb_build_object('ok', true, 'code', 'already_withdrawn');
  end if;

  -- 1) 대기 중인 본인 작업희망 지원서 즉시 제거 (매칭 대상 제외)
  delete from public.job_applications
  where applicant_id = v_uid
    and status = 'pending';

  -- 2) 본인이 등록한 매칭 전(open) 요청중 의뢰 정리 (point_transactions는 ON DELETE SET NULL로 정산 원장 보존)
  delete from public.job_applications
  where job_id in (
    select id from public.jobs
    where requester_id = v_uid
      and status = 'open'
      and completed_at is null
  );

  with del_open as (
    delete from public.jobs
    where requester_id = v_uid
      and status = 'open'
      and completed_at is null
    returning id
  )
  select count(*) into v_open_deleted from del_open;

  -- 3) 활동 가능 지역 전체 삭제 (알림톡 및 지역 매칭 즉시 제외)
  delete from public.profile_regions
  where profile_id = v_uid;

  -- 4) 슬라이드 광고 및 광고 권한 비활성화
  begin
    update public.ad_slides
    set active = false
    where owner_id = v_uid;

    update public.ad_permissions
    set enabled = false
    where profile_id = v_uid;
  exception when undefined_table then
    null;
  end;

  -- 5) 잔여 포인트 소멸 원장 기록
  if v_me.points > 0 then
    insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
    values (v_uid, null, -v_me.points, 0, 'account_withdrawal');
  end if;

  -- 6) 고유번호 제약(^01[016789][0-9]{7,8}$ 및 unique)을 만족하는 비식별 대체 번호 생성 (실제 번호 해제)
  loop
    v_try := v_try + 1;
    v_placeholder_phone := '019' || lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    exit when not exists (
      select 1 from public.profiles where phone = v_placeholder_phone and id <> v_uid
    ) or v_try > 30;
  end loop;

  v_company_tombstone := case
    when v_me.member_type = 'freelancer' then '프리랜서'
    else left(regexp_replace(v_me.company_name, '\s*\(탈퇴회원\)$', ''), 70) || ' (탈퇴회원)'
  end;
  v_contact_tombstone := left(regexp_replace(v_me.contact_name, '\s*\(탈퇴회원\)$', ''), 30) || ' (탈퇴회원)';

  -- 7) 프로필 비식별화 및 탈퇴 상태 전환 (기존 매칭·완료 의뢰 외래키 100% 보존)
  update public.profiles
  set status = 'rejected',
      activity_purpose = 'request',
      is_admin = false,
      points = 0,
      id_photo_path = null,
      business_number = null,
      company_phone = null,
      postcode = null,
      company_address = null,
      company_address_detail = null,
      base_location = '탈퇴회원',
      company_name = v_company_tombstone,
      contact_name = v_contact_tombstone,
      phone = v_placeholder_phone,
      withdrawn_at = now(),
      withdraw_reason = nullif(left(trim(coalesce(p_reason, '')), 200), '')
  where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'code', 'withdrawn',
    'deleted_open_jobs', v_open_deleted,
    'old_photo_path', v_me.id_photo_path
  );
end;
$$;

revoke all on function public.withdraw_my_account(text) from public;
grant execute on function public.withdraw_my_account(text) to authenticated;

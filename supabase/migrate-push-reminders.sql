-- 누오서포트 푸시 알림 보완 통합 마이그레이션 (멱등 실행 가능 / Idempotent)
-- Supabase SQL Editor에서 이 파일 전체를 실행해 주세요. 다시 실행해도 안전합니다.
--
-- 포함 내용:
-- 1) 작업완료 미입력 독촉 푸시(예정 일시 visit_at + 1시간 최초 발송, 이후 2시간 간격 반복, KST 21:00~09:00 야간 스킵) 선점 컬럼 및 RPC(claim_completion_reminders)
-- 2) 작업완료 버튼 클릭 시점(completed_at) 기준 정확히 24시간 경과 후 의뢰자 별점 채점 독촉 선점 RPC(claim_rating_24h_reminders)
--    및 별점 오픈 시각 함수(kst_rating_open_at / rating_open_at) 보완 (완료 후 24시간 도달 시 즉시 별점 등록 허용)
-- 3) 매칭 확정(select_job_applicant) 시 미선정자 목록(rejected_applicant_ids) 원자적 반환 및 완료 독촉 카운터 초기화
-- 4) 수락 취소 재모집(cancel_job) 및 재지원(apply_for_job) 상태 정리
-- 5) 지역 담당자 매칭 조회(matching_members) 시 의뢰자 본인(p_exclude) 및 탈퇴회원 제외 강화

-- 1. jobs 테이블 리마인더 추적 컬럼 및 인덱스
alter table public.jobs
  add column if not exists archived_at timestamptz,
  add column if not exists rating_reminder_sent_at timestamptz,
  add column if not exists completion_reminder_sent_at timestamptz,
  add column if not exists completion_reminder_count integer not null default 0;

create index if not exists jobs_rating_reminder_pending_idx
  on public.jobs (completed_at)
  where completed_at is not null and rating_reminder_sent_at is null;

create index if not exists jobs_completion_reminder_pending_idx
  on public.jobs (status, matched_at, visit_at)
  where status = 'matched' and completed_at is null;

-- 2. 작업완료 후 별점 가능 시각: 익일 12:00(KST) 또는 완료 후 24시간 중 먼저 도래하는 시각
--    (오전 완료 건이 24시간 뒤 별점 독촉 푸시를 받았을 때 즉시 채점 가능하도록 정합성 보장)
create or replace function public.kst_rating_open_at(p_completed_at timestamptz)
returns timestamptz
language sql
immutable
as $$
  select least(
    ((((p_completed_at at time zone 'Asia/Seoul')::date + 1) + time '12:00:00') at time zone 'Asia/Seoul'),
    p_completed_at + interval '24 hours'
  );
$$;

grant execute on function public.kst_rating_open_at(timestamptz) to anon, authenticated, service_role;

create or replace function public.rating_open_at(p_completed_at timestamptz)
returns timestamptz
language sql
immutable
as $$
  select p_completed_at + interval '24 hours';
$$;

-- 3. 작업완료 미입력 독촉 푸시 선점 RPC (FOR UPDATE SKIP LOCKED, 서비스 롤 전용)
--    - status = 'matched', matched_profile_id IS NOT NULL, completed_at IS NULL, archived_at IS NULL 인 미완료 건만 대상
--    - 예정 일시(visit_at, 당일긴급 epoch 0은 매칭/생성 시각 폴백)로부터 1시간 경과 시 최초 독촉, 이후 2시간 간격 반복 발송
--    - Asia/Seoul(KST) 기준 21:00 이상 ~ 익일 09:00 미만 야간 시간대에는 선점·발송을 모두 스킵하고 09:00 이후 자동 재개
drop function if exists public.claim_completion_reminders(integer, integer, integer);

create or replace function public.claim_completion_reminders(
  p_first_delay_hours integer default 1,
  p_repeat_interval_hours integer default 2,
  p_limit integer default 200,
  p_max_age_days integer default 14
)
returns table (
  job_id uuid,
  worker_id uuid,
  sido text,
  sigungu text,
  work_type text,
  reminder_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first_delay interval := make_interval(hours => greatest(coalesce(p_first_delay_hours, 1), 1));
  v_repeat_interval interval := make_interval(hours => greatest(coalesce(p_repeat_interval_hours, 2), 1));
  v_max_age interval := make_interval(days => greatest(coalesce(p_max_age_days, 14), 1));
  v_kst_hour integer := extract(hour from (now() at time zone 'Asia/Seoul'))::integer;
begin
  -- 완료 독촉 전용 시간대 가드: KST 21:00 이상 ~ 익일 09:00 미만 스킵
  if v_kst_hour >= 21 or v_kst_hour < 9 then
    return;
  end if;

  return query
  with candidates as (
    select j.id
    from public.jobs j
    where j.status = 'matched'
      and j.completed_at is null
      and j.archived_at is null
      and j.matched_profile_id is not null
      and exists (
        select 1
        from public.profiles p
        where p.id = j.matched_profile_id
          and p.withdrawn_at is null
          and coalesce(p.base_location, '') <> '탈퇴회원'
      )
      and (
        case
          when j.visit_at > '1970-01-02T00:00:00Z'::timestamptz then j.visit_at
          else coalesce(j.matched_at, j.created_at)
        end
      ) <= now() - v_first_delay
      and (
        case
          when j.visit_at > '1970-01-02T00:00:00Z'::timestamptz then j.visit_at
          else coalesce(j.matched_at, j.created_at)
        end
      ) >= now() - v_max_age
      and (
        j.completion_reminder_sent_at is null
        or j.completion_reminder_sent_at <= now() - v_repeat_interval
      )
    order by coalesce(
      j.completion_reminder_sent_at,
      case
        when j.visit_at > '1970-01-02T00:00:00Z'::timestamptz then j.visit_at
        else coalesce(j.matched_at, j.created_at)
      end
    ) asc
    limit greatest(least(coalesce(p_limit, 200), 500), 1)
    for update of j skip locked
  ),
  claimed as (
    update public.jobs j
    set completion_reminder_sent_at = now(),
        completion_reminder_count = coalesce(j.completion_reminder_count, 0) + 1
    from candidates c
    where j.id = c.id
      and j.status = 'matched'
      and j.completed_at is null
      and j.matched_profile_id is not null
      and (
        j.completion_reminder_sent_at is null
        or j.completion_reminder_sent_at <= now() - v_repeat_interval
      )
    returning j.id, j.matched_profile_id, j.sido, j.sigungu, j.work_type, j.completion_reminder_count
  )
  select c.id,
         c.matched_profile_id,
         c.sido::text,
         c.sigungu::text,
         c.work_type::text,
         c.completion_reminder_count
  from claimed c;
end;
$$;

revoke all on function public.claim_completion_reminders(integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_completion_reminders(integer, integer, integer, integer) to service_role;

-- 4. 작업완료 버튼 클릭 시점(completed_at)으로부터 24시간 경과 후 의뢰자 별점 채점 독촉 선점 RPC
--    - 이미 별점을 남긴 건(job_ratings 존재) 및 이미 독촉 발송한 건(rating_reminder_sent_at IS NOT NULL) 제외
create or replace function public.claim_rating_24h_reminders(
  p_delay_hours integer default 24,
  p_limit integer default 200,
  p_lookback_hours integer default 336
)
returns table (
  job_id uuid,
  requester_id uuid,
  sido text,
  sigungu text,
  work_type text,
  worker_label text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delay interval := make_interval(hours => greatest(coalesce(p_delay_hours, 24), 1));
  v_max_age interval := make_interval(hours => greatest(coalesce(p_lookback_hours, 336), 24));
  v_kst_hour integer := extract(hour from (now() at time zone 'Asia/Seoul'))::integer;
begin
  -- 별점 독촉 전용 시간대 가드: KST 21:00 이상 ~ 익일 09:00 미만 스킵
  if v_kst_hour >= 21 or v_kst_hour < 9 then
    return;
  end if;

  return query
  with candidates as (
    select j.id
    from public.jobs j
    where j.completed_at is not null
      and j.status <> 'cancelled'
      and j.rating_reminder_sent_at is null
      and j.matched_profile_id is not null
      and j.requester_id is not null
      and j.completed_at <= now() - v_delay
      and j.completed_at >= now() - v_max_age
      and not exists (select 1 from public.job_ratings r where r.job_id = j.id)
      and not exists (
        select 1
        from public.point_transactions t
        where t.job_id = j.id
          and t.reason like 'worker_rating:%'
      )
      and exists (
        select 1
        from public.profiles rp
        where rp.id = j.requester_id
          and rp.withdrawn_at is null
          and coalesce(rp.base_location, '') <> '탈퇴회원'
      )
    order by j.completed_at asc
    limit greatest(least(coalesce(p_limit, 200), 500), 1)
    for update of j skip locked
  ),
  claimed as (
    update public.jobs j
    set rating_reminder_sent_at = now()
    from candidates c
    where j.id = c.id
      and j.rating_reminder_sent_at is null
    returning j.id, j.requester_id, j.sido, j.sigungu, j.work_type, j.matched_profile_id
  )
  select c.id,
         c.requester_id,
         c.sido::text,
         c.sigungu::text,
         c.work_type::text,
         coalesce(public.profile_label(p.member_type, p.company_name, p.contact_name), '작업자')
  from claimed c
  left join public.profiles p on p.id = c.matched_profile_id;
end;
$$;

revoke all on function public.claim_rating_24h_reminders(integer, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_rating_24h_reminders(integer, integer, integer) to service_role;

-- 기존 호환 함수(claim_rating_reminders)도 동일하게 completed_at + 24시간 기준으로 통일
drop function if exists public.claim_rating_reminders(integer, integer);

create or replace function public.claim_rating_reminders(
  p_limit integer default 200,
  p_lookback_hours integer default 336
)
returns table (
  job_id uuid,
  requester_id uuid,
  sido text,
  sigungu text,
  work_type text,
  worker_label text
)
language sql
security definer
set search_path = public
as $$
  select * from public.claim_rating_24h_reminders(24, p_limit, p_lookback_hours);
$$;

revoke all on function public.claim_rating_reminders(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_rating_reminders(integer, integer) to service_role;

-- 5. 매칭 확정 RPC: 선정된 작업자 확정 + 미선정 대기 지원자 ID 배열 반환 + 완료 독촉 카운터 리셋
create or replace function public.select_job_applicant(p_job_id uuid, p_applicant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_app_exists boolean := false;
  v_rejected_ids uuid[] := '{}'::uuid[];
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_job.requester_id <> v_uid and not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if v_job.status <> 'open' or v_job.completed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_open');
  end if;

  select exists(
    select 1 from public.job_applications
    where job_id = p_job_id
      and applicant_id = p_applicant_id
      and status = 'pending'
  ) into v_app_exists;

  if not v_app_exists then
    return jsonb_build_object('ok', false, 'code', 'applicant_not_found');
  end if;

  update public.jobs
  set status = 'matched',
      matched_profile_id = p_applicant_id,
      matched_at = now(),
      completion_reminder_sent_at = null,
      completion_reminder_count = 0
  where id = p_job_id;

  update public.job_applications
  set status = 'selected'
  where job_id = p_job_id
    and applicant_id = p_applicant_id;

  with rejected as (
    update public.job_applications
    set status = 'rejected'
    where job_id = p_job_id
      and applicant_id <> p_applicant_id
      and status = 'pending'
    returning applicant_id
  )
  select coalesce(array_agg(applicant_id), '{}'::uuid[])
  into v_rejected_ids
  from rejected;

  return jsonb_build_object(
    'ok', true,
    'code', 'matched',
    'rejected_applicant_ids', to_jsonb(v_rejected_ids)
  );
end;
$$;

revoke all on function public.select_job_applicant(uuid, uuid) from public;
grant execute on function public.select_job_applicant(uuid, uuid) to authenticated;

-- 6. 수락 취소 재모집(cancel_job) 및 작업희망 신청(apply_for_job) 정리
create or replace function public.cancel_job(p_job_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_reason text := trim(coalesce(p_reason, ''));
  v_job public.jobs%rowtype;
  v_updated integer;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if v_reason = '' or char_length(v_reason) > 500 then
    return jsonb_build_object('ok', false, 'code', 'bad_reason');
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
  set status = 'open',
      matched_profile_id = null,
      matched_at = null,
      completed_at = null,
      completion_reminder_sent_at = null,
      completion_reminder_count = 0,
      last_cancel_reason = v_reason,
      last_cancelled_by = v_user,
      last_cancelled_at = now()
  where id = p_job_id
    and status = 'matched'
    and matched_profile_id = v_user
    and completed_at is null;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  -- 재모집 시 이전 라운드의 selected/rejected/withdrawn 기록을 정리하여 이전 미선정 지원자도 다시 지원할 수 있게 합니다.
  delete from public.job_applications
  where job_id = p_job_id
    and status in ('selected', 'rejected', 'withdrawn');

  return jsonb_build_object(
    'ok', true,
    'code', 'reopened',
    'sido', v_job.sido,
    'sigungu', v_job.sigungu,
    'requester_id', v_job.requester_id
  );
end;
$$;

revoke all on function public.cancel_job(uuid, text) from public;
grant execute on function public.cancel_job(uuid, text) to authenticated;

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
  v_existing public.job_applications%rowtype;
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

  select * into v_existing
  from public.job_applications
  where job_id = p_job_id and applicant_id = v_uid;

  if found then
    if v_existing.status = 'pending' then
      return jsonb_build_object('ok', true, 'code', 'already_applied', 'application_id', v_existing.id);
    end if;
    update public.job_applications
    set status = 'pending',
        created_at = now()
    where id = v_existing.id;
    return jsonb_build_object('ok', true, 'code', 'applied', 'application_id', v_existing.id);
  end if;

  begin
    insert into public.job_applications (job_id, applicant_id, status)
    values (p_job_id, v_uid, 'pending')
    returning id into v_app_id;
  exception when unique_violation then
    select * into v_existing
    from public.job_applications
    where job_id = p_job_id and applicant_id = v_uid;
    return jsonb_build_object('ok', true, 'code', 'already_applied', 'application_id', v_existing.id);
  end;

  return jsonb_build_object('ok', true, 'code', 'applied', 'application_id', v_app_id);
end;
$$;

revoke all on function public.apply_for_job(uuid) from public;
revoke all on function public.apply_for_job(uuid) from anon;
grant execute on function public.apply_for_job(uuid) to authenticated;

-- 7. 지역 담당자 매칭 조회: 승인된 현장 수행 담당자 전원(인원수 제한 없음), 의뢰자 본인(p_exclude) 및 탈퇴회원 제외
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
    and coalesce(p.base_location, '') <> '탈퇴회원'
    and p.activity_purpose in ('perform', 'both')
    and (p_exclude is null or p.id <> p_exclude)
    and exists (
      select 1
      from public.profile_regions r
      where r.profile_id = p.id
        and r.sido = p_sido
        and r.sigungu = p_sigungu
    )
  order by p.created_at asc;
$$;

revoke all on function public.matching_members(text, text, uuid) from public;
grant execute on function public.matching_members(text, text, uuid) to service_role;

notify pgrst, 'reload schema';

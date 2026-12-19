-- 누오서포트 미완료 작업 완료 독촉 정책 동기화 마이그레이션 (멱등 실행 가능 / Idempotent)
-- Supabase SQL Editor에서 이 파일 전체를 1회 실행해 주세요. 다시 실행해도 안전합니다.
--
-- 정책 요약:
-- 1) 대상: status = 'matched', matched_profile_id IS NOT NULL, completed_at IS NULL, archived_at IS NULL
-- 2) 발송 시점: 예정 일시(visit_at, 당일긴급 epoch 0은 매칭/생성 시각 폴백) 경과 1시간 후 최초 발송, 이후 2시간 간격 반복 발송
-- 3) 야간 스킵: Asia/Seoul(KST) 기준 21:00 이상 ~ 익일 09:00 미만에는 선점·발송을 모두 스킵하고, 09:00 이후 크론에서 즉시 재개
-- 4) 원자적 선점: FOR UPDATE OF j SKIP LOCKED + 조건부 UPDATE로 동시 실행 시 동일 2시간 슬롯 중복 발송 완전 차단

alter table public.jobs
  add column if not exists archived_at timestamptz,
  add column if not exists rating_reminder_sent_at timestamptz,
  add column if not exists completion_reminder_sent_at timestamptz,
  add column if not exists completion_reminder_count integer not null default 0;

create index if not exists jobs_completion_reminder_pending_idx
  on public.jobs (status, matched_at, visit_at)
  where status = 'matched' and completed_at is null;

-- 구 3-인자 시그니처 제거 후 4-인자 시그니처(최초 1시간 + 반복 2시간 + KST 야간 스킵)로 교체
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
  -- 완료 독촉 전용 시간대 가드: KST 21:00 이상 ~ 익일 09:00 미만 스킵 (선점 타임스탬프 미갱신 -> 09:00 이후 즉시 재개)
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

notify pgrst, 'reload schema';

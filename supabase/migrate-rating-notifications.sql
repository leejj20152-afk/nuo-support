-- 누오서포트 별점 평가 푸시 알림 마이그레이션 (멱등 실행 가능 / Idempotent)
-- Supabase SQL Editor에서 이 파일 전체를 1회 실행해 주세요. 다시 실행해도 안전합니다.
--
-- 정책 요약:
-- 1) 작업자가 완료 처리한 시각(completed_at)부터 24시간이 지나고, 아직 별점이 없으며,
--    아직 안내를 보내지 않은(rating_reminder_sent_at IS NULL) 완료 의뢰의 의뢰자에게 1회 발송합니다.
-- 2) 의뢰자가 관리자(is_admin = true)여도 의뢰자 본인이면 대상에 포함합니다.
-- 3) Asia/Seoul(KST) 기준 21:00 이상 ~ 익일 09:00 미만에는 선점·발송을 모두 건너뛰고,
--    야간에 24시간이 지난 건은 버리지 않고 다음날 09:00 이후 첫 실행에서 발송합니다.
-- 4) 너무 오래된 과거 건 폭탄 발송을 막기 위해 최근 14일 이내 완료 건만 대상으로 합니다.
-- 5) FOR UPDATE OF j SKIP LOCKED + rating_reminder_sent_at 기록으로 동시 실행 중복 발송을 막습니다.

alter table public.jobs
  add column if not exists rating_reminder_sent_at timestamptz;

create index if not exists jobs_rating_reminder_pending_idx
  on public.jobs (completed_at)
  where completed_at is not null and rating_reminder_sent_at is null;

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
  -- (선점 타임스탬프를 갱신하지 않으므로 야간에 24시간이 지난 건은 09:00 이후 첫 실행에서 발송됩니다.)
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

-- 기존 호환 함수도 completed_at + 24시간 기준으로 통일합니다.
-- 기존 함수가 plpgsql 이라 language 변경을 위해 먼저 제거합니다.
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

notify pgrst, 'reload schema';

-- 누오서포트 별점 평가 오픈(작업 완료 익일 12:00 KST) 시 의뢰자 자동 푸시 안내
-- Supabase SQL Editor 또는 Management API로 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- 1) jobs.rating_reminder_sent_at: 평가 안내 푸시 발송(선점) 시각. 값이 있으면 다시 보내지 않습니다.
-- 2) claim_rating_reminders(p_limit, p_lookback_hours):
--    평가 오픈 시각이 지났고 아직 평가되지 않았으며 안내를 보내지 않은 완료 의뢰를 선점(UPDATE ... RETURNING)합니다.
--    동시 실행 시 FOR UPDATE SKIP LOCKED 로 같은 의뢰를 두 번 선점하지 않습니다. 서비스 롤 전용입니다.

alter table public.jobs add column if not exists rating_reminder_sent_at timestamptz;

create index if not exists jobs_rating_reminder_pending_idx
  on public.jobs (completed_at)
  where completed_at is not null and rating_reminder_sent_at is null;

create or replace function public.rating_open_at(p_completed_at timestamptz)
returns timestamptz
language sql
immutable
as $$
  select (((p_completed_at at time zone 'Asia/Seoul')::date + 1) + time '12:00') at time zone 'Asia/Seoul';
$$;

create or replace function public.claim_rating_reminders(p_limit integer default 200, p_lookback_hours integer default 72)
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
begin
  return query
  with candidates as (
    select j.id
    from public.jobs j
    where j.completed_at is not null
      and j.status <> 'cancelled'
      and j.rating_reminder_sent_at is null
      and j.matched_profile_id is not null
      and public.rating_open_at(j.completed_at) <= now()
      and public.rating_open_at(j.completed_at) > now() - make_interval(hours => greatest(p_lookback_hours, 1))
      and not exists (select 1 from public.job_ratings r where r.job_id = j.id)
    order by j.completed_at
    limit greatest(least(p_limit, 500), 1)
    for update of j skip locked
  ),
  claimed as (
    update public.jobs j
    set rating_reminder_sent_at = now()
    from candidates c
    where j.id = c.id
    returning j.id, j.requester_id, j.sido, j.sigungu, j.work_type, j.matched_profile_id
  )
  select c.id, c.requester_id, c.sido::text, c.sigungu::text, c.work_type::text,
         coalesce(public.profile_label(p.member_type, p.company_name, p.contact_name), '작업자')
  from claimed c
  left join public.profiles p on p.id = c.matched_profile_id;
end;
$$;

revoke all on function public.claim_rating_reminders(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_rating_reminders(integer, integer) to service_role;

notify pgrst, 'reload schema';

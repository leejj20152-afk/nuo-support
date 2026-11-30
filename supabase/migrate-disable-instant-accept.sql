-- 누오서포트(NUO Support) 즉시 수락(선착순 자동 매칭) 차단 마이그레이션
-- 작업자의 '작업희망'은 job_applications(pending) 기록만 남기고,
-- 매칭(matched) 전환은 의뢰자가 select_job_applicant 로 직접 선택할 때만 일어나야 합니다.
-- Supabase SQL Editor에서 실행합니다. 다시 실행해도 안전(idempotent)합니다.

create or replace function public.accept_job(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return jsonb_build_object('ok', false, 'code', 'requester_selection_required');
end;
$$;

revoke all on function public.accept_job(uuid) from public;
revoke all on function public.accept_job(uuid) from anon;
revoke all on function public.accept_job(uuid) from authenticated;

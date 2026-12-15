-- 누오서포트(NUO Support) 작업희망 지원 취소(cancel_job_application) 마이그레이션
-- Supabase SQL Editor에서 실행합니다. 다시 실행해도 안전(idempotent)합니다.
-- 앱은 이 함수가 없어도 서버 액션의 보조 경로로 동작하지만, 매칭 확정과의 동시성까지 완전히 보장하려면 실행해 주세요.

create or replace function public.cancel_job_application(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_job public.jobs%rowtype;
  v_app public.job_applications%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_me from public.profiles where id = v_uid;
  if not found or v_me.status <> 'approved' or v_me.withdrawn_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_approved');
  end if;

  -- 의뢰 행을 잠가 select_job_applicant(매칭 확정)와 동시에 실행되어도 한쪽만 성공하게 합니다.
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select * into v_app
  from public.job_applications
  where job_id = p_job_id and applicant_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_applied');
  end if;

  if v_job.status <> 'open' or v_job.completed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_open');
  end if;

  if v_app.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'not_pending');
  end if;

  -- 지원 기록을 삭제해 의뢰자 선택 리스트·지원 여부 표시에서 즉시 빠지고, 같은 의뢰에 다시 지원할 수 있습니다.
  delete from public.job_applications where id = v_app.id;

  return jsonb_build_object('ok', true, 'code', 'cancelled');
end;
$$;

revoke all on function public.cancel_job_application(uuid) from public;
revoke all on function public.cancel_job_application(uuid) from anon;
grant execute on function public.cancel_job_application(uuid) to authenticated;

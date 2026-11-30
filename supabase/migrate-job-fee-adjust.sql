-- 누오서포트 의뢰 금액 조정 RPC
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- jobs 테이블에는 UPDATE RLS 정책이 없으므로, 의뢰자 본인(또는 관리자)이
-- '요청중(open)' 상태 의뢰의 외주용역비만 바꿀 수 있도록 SECURITY DEFINER 함수로 제한합니다.
-- 조정 금액 알림톡 재발송 포인트 차감은 기존 spend_points_for_alimtalk RPC
-- (사유: alimtalk_fee_resend)와 point_transactions 원장을 그대로 사용합니다.

create or replace function public.update_job_fee(p_job_id uuid, p_fee integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_job public.jobs%rowtype;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_fee is null or p_fee <= 0 or p_fee > 100000000 then
    return jsonb_build_object('ok', false, 'code', 'bad_fee');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_job.requester_id is distinct from v_user and not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_job.status <> 'open' or v_job.completed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_open');
  end if;
  if v_job.fee = p_fee then
    return jsonb_build_object('ok', true, 'code', 'unchanged', 'fee', p_fee, 'previous_fee', v_job.fee);
  end if;

  update public.jobs set fee = p_fee where id = p_job_id;

  return jsonb_build_object('ok', true, 'code', 'updated', 'fee', p_fee, 'previous_fee', v_job.fee);
end;
$$;

revoke all on function public.update_job_fee(uuid, integer) from public, anon;
grant execute on function public.update_job_fee(uuid, integer) to authenticated, service_role;

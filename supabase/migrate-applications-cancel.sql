-- 누오서포트(NUO Support) 작업희망(job_applications) · 의뢰자 본인 지원 차단 · 의뢰자 전용 취소(완전 삭제) 마이그레이션
-- Supabase SQL Editor에서 실행합니다. 다시 실행해도 안전(idempotent)합니다.
-- 이 파일을 다시 실행했다면 반드시 supabase/migrate-job-applications-fix.sql 도 이어서 실행해야 최신 RLS·권한·RPC가 유지됩니다.

-- ---------------------------------------------------------------------------
-- 1. 작업희망 지원 테이블 (job_applications)
--    - jobs 삭제 시 ON DELETE CASCADE로 하위 지원 레코드까지 고아 데이터 없이 완전 정리
-- ---------------------------------------------------------------------------

create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  applicant_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint job_applications_status check (status in ('pending', 'selected', 'rejected', 'withdrawn')),
  unique (job_id, applicant_id)
);

create index if not exists job_applications_job_idx
  on public.job_applications (job_id, created_at desc);

create index if not exists job_applications_applicant_idx
  on public.job_applications (applicant_id, created_at desc);

alter table public.job_applications enable row level security;

drop policy if exists job_applications_select on public.job_applications;
create policy job_applications_select on public.job_applications
  for select to authenticated
  using (
    public.is_admin_user()
    or applicant_id = auth.uid()
    or exists (
      select 1 from public.jobs j
      where j.id = job_applications.job_id
        and j.requester_id = auth.uid()
    )
  );

drop policy if exists job_applications_insert on public.job_applications;
create policy job_applications_insert on public.job_applications
  for insert to authenticated
  with check (
    applicant_id = auth.uid()
  );

drop policy if exists job_applications_update on public.job_applications;
create policy job_applications_update on public.job_applications
  for update to authenticated
  using (
    public.is_admin_user()
    or applicant_id = auth.uid()
    or exists (
      select 1 from public.jobs j
      where j.id = job_applications.job_id
        and j.requester_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 2. 작업희망 신청 RPC (apply_for_job)
--    - 의뢰자 본인(requester_id = auth.uid())이 클릭 시 즉시 차단(requester_cannot_apply)
--    - '요청중(open)' 상태에서만 지원 기록 생성
-- ---------------------------------------------------------------------------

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
  if not found or v_me.status <> 'approved' then
    return jsonb_build_object('ok', false, 'code', 'not_approved');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  -- 의뢰자 본인 클릭 차단 (핵심)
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
-- 3. 의뢰자가 작업희망자 중 1명을 선택해 최종 매칭 확정 RPC (select_job_applicant)
-- ---------------------------------------------------------------------------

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
    where job_id = p_job_id and applicant_id = p_applicant_id
  ) into v_app_exists;

  if not v_app_exists then
    return jsonb_build_object('ok', false, 'code', 'applicant_not_found');
  end if;

  update public.jobs
  set status = 'matched',
      matched_profile_id = p_applicant_id,
      matched_at = now()
  where id = p_job_id;

  update public.job_applications
  set status = case when applicant_id = p_applicant_id then 'selected' else 'rejected' end
  where job_id = p_job_id;

  return jsonb_build_object('ok', true, 'code', 'matched');
end;
$$;

revoke all on function public.select_job_applicant(uuid, uuid) from public;
grant execute on function public.select_job_applicant(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. 의뢰자 전용 취소 및 앱 의뢰박스 완전 삭제 RPC (delete_requester_job)
--    - 요청중(open, 매칭 전) 상태의 본인 의뢰만 삭제 가능
--    - job_applications 는 ON DELETE CASCADE로 동시 정리
--    - point_transactions 는 job_id ON DELETE SET NULL로 정산·원장 기록 영구 보존
-- ---------------------------------------------------------------------------

create or replace function public.delete_requester_job(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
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
    return jsonb_build_object('ok', false, 'code', 'cannot_cancel_matched');
  end if;

  -- 하위 지원 레코드 명시 정리 (ON DELETE CASCADE와 이중 안전장치)
  delete from public.job_applications where job_id = p_job_id;

  -- 포인트 원장(point_transactions)은 job_id가 NULL로 분리되며 정산 기록은 그대로 유지
  delete from public.jobs where id = p_job_id;

  return jsonb_build_object('ok', true, 'code', 'deleted');
end;
$$;

revoke all on function public.delete_requester_job(uuid) from public;
grant execute on function public.delete_requester_job(uuid) to authenticated;

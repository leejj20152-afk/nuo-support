-- 누오서포트(NUO Support) 작업희망(job_applications) 테이블 · apply_for_job RPC · RLS · 권한 통합 보정 마이그레이션
-- '작업희망 테이블이 데이터베이스에 준비되지 않았습니다.' 오류(42P01 / PGRST205) 해소용입니다.
-- Supabase SQL Editor에 전체를 붙여넣어 한 번에 실행합니다. 다시 실행해도 안전(idempotent)합니다.
-- 매칭(matched) 전환은 의뢰자가 select_job_applicant 로 직접 선택할 때만 일어납니다(작업희망 1명이어도 자동 매칭 없음).

-- ---------------------------------------------------------------------------
-- 0. 선행 컬럼 (탈퇴 회원 제외 검사용)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists withdrawn_at timestamptz;

-- ---------------------------------------------------------------------------
-- 1. 작업희망 지원 테이블
-- ---------------------------------------------------------------------------

create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  applicant_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

alter table public.job_applications
  add column if not exists status text not null default 'pending',
  add column if not exists created_at timestamptz not null default now();

do $$ begin
  alter table public.job_applications
    add constraint job_applications_status check (status in ('pending', 'selected', 'rejected', 'withdrawn'));
exception when duplicate_object then null;
end $$;

-- (job_id, applicant_id) 유일성: 기존 중복 행을 정리한 뒤 유일 인덱스가 없을 때만 생성
do $$
begin
  if not exists (
    select 1
    from pg_index i
    where i.indrelid = 'public.job_applications'::regclass
      and i.indisunique
      and (
        select array_agg(a.attname::text order by a.attname)
        from unnest(i.indkey) k
        join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k
      ) = array['applicant_id', 'job_id']
  ) then
    delete from public.job_applications a
    using public.job_applications b
    where a.job_id = b.job_id
      and a.applicant_id = b.applicant_id
      and (a.created_at, a.id) > (b.created_at, b.id);

    create unique index job_applications_job_applicant_key
      on public.job_applications (job_id, applicant_id);
  end if;
end $$;

create index if not exists job_applications_job_idx
  on public.job_applications (job_id, created_at desc);

create index if not exists job_applications_applicant_idx
  on public.job_applications (applicant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. 권한 (anon 차단, 로그인 회원·서비스 롤만 접근)
-- ---------------------------------------------------------------------------

revoke all on public.job_applications from anon;
grant select, insert, update, delete on public.job_applications to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. RLS 정책
-- ---------------------------------------------------------------------------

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
    and status = 'pending'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.status = 'approved'
        and p.withdrawn_at is null
    )
    and exists (
      select 1 from public.jobs j
      where j.id = job_applications.job_id
        and j.status = 'open'
        and j.completed_at is null
        and j.requester_id <> auth.uid()
    )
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

drop policy if exists job_applications_delete on public.job_applications;
create policy job_applications_delete on public.job_applications
  for delete to authenticated
  using (
    public.is_admin_user()
    or (applicant_id = auth.uid() and status = 'pending')
    or exists (
      select 1 from public.jobs j
      where j.id = job_applications.job_id
        and j.requester_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 4. 작업희망 신청 RPC (apply_for_job) — pending 지원만 기록, 매칭 전환 없음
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

  begin
    insert into public.job_applications (job_id, applicant_id, status)
    values (p_job_id, v_uid, 'pending')
    returning id into v_app_id;
  exception when unique_violation then
    select id into v_existing_id
    from public.job_applications
    where job_id = p_job_id and applicant_id = v_uid;
    return jsonb_build_object('ok', true, 'code', 'already_applied', 'application_id', v_existing_id);
  end;

  return jsonb_build_object('ok', true, 'code', 'applied', 'application_id', v_app_id);
end;
$$;

revoke all on function public.apply_for_job(uuid) from public;
revoke all on function public.apply_for_job(uuid) from anon;
grant execute on function public.apply_for_job(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. 의뢰자 직접 선택 매칭 RPC (select_job_applicant)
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
revoke all on function public.select_job_applicant(uuid, uuid) from anon;
grant execute on function public.select_job_applicant(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. 의뢰자 전용 요청중 의뢰 삭제 RPC (delete_requester_job)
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

  delete from public.job_applications where job_id = p_job_id;
  delete from public.jobs where id = p_job_id;

  return jsonb_build_object('ok', true, 'code', 'deleted');
end;
$$;

revoke all on function public.delete_requester_job(uuid) from public;
revoke all on function public.delete_requester_job(uuid) from anon;
grant execute on function public.delete_requester_job(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. 선착순 즉시 수락(accept_job) 차단 유지
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 8. PostgREST 스키마 캐시 갱신 (PGRST205 / PGRST202 해소)
-- ---------------------------------------------------------------------------

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 9. 반영 확인 (결과 행이 모두 true 이면 정상)
-- ---------------------------------------------------------------------------

select
  to_regclass('public.job_applications') is not null as table_exists,
  (select relrowsecurity from pg_class where oid = 'public.job_applications'::regclass) as rls_enabled,
  has_table_privilege('authenticated', 'public.job_applications', 'insert') as authenticated_can_insert,
  has_table_privilege('service_role', 'public.job_applications', 'insert') as service_role_can_insert,
  has_function_privilege('authenticated', 'public.apply_for_job(uuid)', 'execute') as apply_rpc_granted,
  has_function_privilege('authenticated', 'public.select_job_applicant(uuid, uuid)', 'execute') as select_rpc_granted,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'job_applications') = 4 as policies_ok;

-- 누오서포트(NUO Support) 지역 보안(세부주소 배제), 완료 의뢰 열람 및 분쟁 증빙 경량 장기 보관 마이그레이션
-- Supabase SQL Editor에서 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- ---------------------------------------------------------------------------
-- 1. 의뢰 세부 주소 배제(지역 보안) 및 아카이브 시각 컬럼 추가
-- ---------------------------------------------------------------------------

alter table public.jobs
  alter column address_detail set default '매칭 후 당사자 직접 안내';

alter table public.jobs
  drop constraint if exists jobs_address_len;

alter table public.jobs
  add constraint jobs_address_len check (char_length(address_detail) <= 200);

alter table public.jobs
  add column if not exists archived_at timestamptz;

create index if not exists jobs_active_created_idx
  on public.jobs (created_at desc)
  where archived_at is null;

drop policy if exists jobs_insert on public.jobs;
create policy jobs_insert on public.jobs
  for insert to authenticated
  with check (
    requester_id = auth.uid()
    and status = 'open'
    and matched_profile_id is null
    and fee > 0
    and char_length(description) > 0
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'approved'
    )
  );

-- 당사자·관리자 외에는 같은 지역의 진행 중(미보관) 의뢰만 직접 조회 가능.
-- 전체 목록·완료 의뢰 열람은 서버(service_role) 조회로 처리합니다.
drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs
  for select to authenticated
  using (
    public.is_admin_user()
    or requester_id = auth.uid()
    or matched_profile_id = auth.uid()
    or (
      status in ('open', 'matched')
      and completed_at is null
      and archived_at is null
      and exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.status = 'approved'
      )
      and exists (
        select 1 from public.profile_regions r
        where r.profile_id = auth.uid() and r.sido = jobs.sido and r.sigungu = jobs.sigungu
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 2. 분쟁 증빙용 초경량 텍스트 아카이브 테이블 (job_dispute_archives)
--    - 불필요한 로그·이미지·중복 필드를 배제하고 핵심 텍스트(~450B/건)만 보관
--    - 기본 3년(1,095일) 보관 후 만료분만 정리하여 저장소 유료 한도를 방어
-- ---------------------------------------------------------------------------

create table if not exists public.job_dispute_archives (
  job_id uuid primary key,
  requester_id uuid not null,
  requester_name text not null,
  worker_id uuid,
  worker_name text,
  region text not null,
  work_type text not null,
  fee integer not null,
  final_status text not null,
  summary text not null,
  cancel_reason text,
  created_at timestamptz not null,
  matched_at timestamptz,
  completed_at timestamptz,
  retain_until timestamptz not null,
  archived_at timestamptz not null default now(),
  constraint job_dispute_archives_status check (final_status in ('completed', 'cancelled')),
  constraint job_dispute_archives_summary_len check (char_length(summary) <= 300)
);

create index if not exists job_dispute_archives_retain_idx
  on public.job_dispute_archives (retain_until);

create index if not exists job_dispute_archives_parties_idx
  on public.job_dispute_archives (requester_id, worker_id, archived_at desc);

alter table public.job_dispute_archives enable row level security;

drop policy if exists job_dispute_archives_select on public.job_dispute_archives;
create policy job_dispute_archives_select on public.job_dispute_archives
  for select to authenticated
  using (
    public.is_admin_user()
    or requester_id = auth.uid()
    or worker_id = auth.uid()
  );

-- ---------------------------------------------------------------------------
-- 3. 경량 보관/정리 RPC (maintain_job_retention)
--    - 완료/취소 후 p_archive_after_days(기본 180일) 지난 의뢰를 경량 아카이브로 이관
--    - 분쟁 증빙 보관기간 p_retain_years(기본 3년) 경과분만 아카이브에서 영구 정리
-- ---------------------------------------------------------------------------

create or replace function public.maintain_job_retention(
  p_archive_after_days integer default 180,
  p_retain_years integer default 3,
  p_batch_limit integer default 500
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_archived_count integer := 0;
  v_purged_count integer := 0;
  v_cutoff timestamptz := now() - make_interval(days => greatest(30, p_archive_after_days));
  v_retain_years integer := greatest(2, least(10, p_retain_years));
  v_limit integer := greatest(1, least(2000, p_batch_limit));
begin
  with candidates as (
    select
      j.id,
      j.requester_id,
      j.matched_profile_id,
      j.sido,
      j.sigungu,
      j.work_type,
      j.fee,
      case when j.completed_at is not null then 'completed' else 'cancelled' end as final_status,
      left(regexp_replace(coalesce(j.description, ''), '\s+', ' ', 'g'), 300) as summary,
      left(coalesce(j.last_cancel_reason, ''), 300) as cancel_reason,
      j.created_at,
      j.matched_at,
      j.completed_at,
      coalesce(j.completed_at, j.last_cancelled_at, j.created_at) + make_interval(years => v_retain_years) as retain_until
    from public.jobs j
    where j.archived_at is null
      and (
        (j.completed_at is not null and j.completed_at < v_cutoff)
        or (j.status = 'cancelled' and coalesce(j.last_cancelled_at, j.created_at) < v_cutoff)
      )
    order by coalesce(j.completed_at, j.last_cancelled_at, j.created_at) asc
    limit v_limit
  ),
  inserted as (
    insert into public.job_dispute_archives (
      job_id,
      requester_id,
      requester_name,
      worker_id,
      worker_name,
      region,
      work_type,
      fee,
      final_status,
      summary,
      cancel_reason,
      created_at,
      matched_at,
      completed_at,
      retain_until
    )
    select
      c.id,
      c.requester_id,
      coalesce(public.profile_label(req.member_type, req.company_name, req.contact_name), '회원사'),
      c.matched_profile_id,
      case
        when acc.id is not null then public.profile_label(acc.member_type, acc.company_name, acc.contact_name)
        else null
      end,
      c.sido || ' ' || c.sigungu,
      c.work_type,
      c.fee,
      c.final_status,
      c.summary,
      nullif(c.cancel_reason, ''),
      c.created_at,
      c.matched_at,
      c.completed_at,
      c.retain_until
    from candidates c
    left join public.profiles req on req.id = c.requester_id
    left join public.profiles acc on acc.id = c.matched_profile_id
    on conflict (job_id) do nothing
    returning job_id
  ),
  marked as (
    update public.jobs j
    set archived_at = now(),
        description = left(regexp_replace(coalesce(j.description, ''), '\s+', ' ', 'g'), 300)
    where j.id in (select id from candidates)
    returning j.id
  )
  select count(*) into v_archived_count from marked;

  -- 분쟁 증빙 보관 기간(기본 3년)이 만료된 아카이브만 정리
  with deleted as (
    delete from public.job_dispute_archives
    where retain_until < now()
    returning job_id
  )
  select count(*) into v_purged_count from deleted;

  return jsonb_build_object(
    'ok', true,
    'archived_count', v_archived_count,
    'purged_count', v_purged_count,
    'retain_years', v_retain_years
  );
end;
$$;

revoke all on function public.maintain_job_retention(integer, integer, integer) from public;
grant execute on function public.maintain_job_retention(integer, integer, integer) to service_role;

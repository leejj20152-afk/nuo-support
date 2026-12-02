-- 누오서포트 알림톡/LMS 포인트 차감 정상화 + 내 지역 의뢰 본인 의뢰 노출
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- profiles.points / point_transactions / 차감·환불 RPC 가 없으면 서버가 포인트를 차감할 수 없어
-- 알림톡 발송 의뢰 등록이 '포인트 차감 설정이 준비되지 않음'으로 거절됩니다.

-- ---------------------------------------------------------------------------
-- 1. 포인트 잔액 · 의뢰 과금 컬럼
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists points integer not null default 1000;

do $$ begin
  alter table public.profiles
    add constraint profiles_points_non_negative check (points >= 0);
exception when duplicate_object then null;
end $$;

alter table public.jobs
  add column if not exists send_alimtalk boolean not null default true,
  add column if not exists target_notify_count integer not null default 0,
  add column if not exists points_charged integer not null default 0;

do $$ begin
  alter table public.jobs
    add constraint jobs_target_notify_non_negative check (target_notify_count >= 0);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.jobs
    add constraint jobs_points_charged_non_negative check (points_charged >= 0);
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 2. 포인트 원장
-- ---------------------------------------------------------------------------

create table if not exists public.point_transactions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  amount integer not null,
  balance_after integer not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create index if not exists point_transactions_profile_idx
  on public.point_transactions (profile_id, created_at desc);

alter table public.point_transactions enable row level security;

drop policy if exists point_transactions_select on public.point_transactions;
create policy point_transactions_select on public.point_transactions
  for select to authenticated
  using (profile_id = auth.uid() or public.is_admin_user());

grant select, insert on public.point_transactions to authenticated, service_role;

-- 원장 기록이 하나도 없는 기존 회원은 현재 잔액을 기초 잔액으로 남깁니다.
insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
select p.id, null, p.points, p.points, 'opening_balance'
from public.profiles p
where not exists (
  select 1 from public.point_transactions t where t.profile_id = p.id
);

-- ---------------------------------------------------------------------------
-- 3. 원자적 차감 · 환불 RPC (service_role 전용)
-- ---------------------------------------------------------------------------

create or replace function public.spend_points_for_alimtalk(
  p_profile_id uuid,
  p_amount integer,
  p_job_id uuid default null,
  p_reason text default 'alimtalk_send'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance integer;
  v_next integer;
  v_tx_id uuid;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'code', 'bad_amount');
  end if;

  select points into v_balance
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_balance < p_amount then
    return jsonb_build_object(
      'ok', false,
      'code', 'insufficient_points',
      'balance', v_balance,
      'required', p_amount
    );
  end if;

  v_next := v_balance - p_amount;

  update public.profiles
  set points = v_next
  where id = p_profile_id;

  insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
  values (p_profile_id, p_job_id, -p_amount, v_next, coalesce(nullif(trim(p_reason), ''), 'alimtalk_send'))
  returning id into v_tx_id;

  return jsonb_build_object('ok', true, 'balance', v_next, 'transaction_id', v_tx_id);
end;
$$;

create or replace function public.refund_points_for_alimtalk(
  p_profile_id uuid,
  p_amount integer,
  p_job_id uuid default null,
  p_reason text default 'alimtalk_refund'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance integer;
  v_next integer;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'code', 'bad_amount');
  end if;

  select points into v_balance
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_next := v_balance + p_amount;

  update public.profiles
  set points = v_next
  where id = p_profile_id;

  insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
  values (p_profile_id, p_job_id, p_amount, v_next, coalesce(nullif(trim(p_reason), ''), 'alimtalk_refund'));

  return jsonb_build_object('ok', true, 'balance', v_next);
end;
$$;

revoke all on function public.spend_points_for_alimtalk(uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.spend_points_for_alimtalk(uuid, integer, uuid, text) to service_role;

revoke all on function public.refund_points_for_alimtalk(uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.refund_points_for_alimtalk(uuid, integer, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. 내 지역 의뢰: 본인이 등록한 의뢰도 활동 지역 조건에 맞으면 노출
-- ---------------------------------------------------------------------------

create or replace function public.list_my_region_jobs()
returns setof public.jobs
language sql
stable
security invoker
set search_path = public
as $$
  select j.*
  from public.jobs j
  where j.completed_at is null
    and j.status in ('open', 'matched')
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid() and p.status = 'approved'
    )
    and exists (
      select 1
      from public.profile_regions r
      where r.profile_id = auth.uid()
        and r.sido = j.sido
        and r.sigungu = j.sigungu
    )
  order by j.created_at desc;
$$;

revoke all on function public.list_my_region_jobs() from public;
grant execute on function public.list_my_region_jobs() to authenticated;

notify pgrst, 'reload schema';

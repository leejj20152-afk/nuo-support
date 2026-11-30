-- 누오서포트(NUO Support) 가입 목적 구분 · 포인트 기반 알림톡 과금 마이그레이션
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- ---------------------------------------------------------------------------
-- 1. 가입/활동 목적 Enum 타입
--    request: 의뢰 목적 (알림톡 수신 대상 제외)
--    perform: 수행 목적 (알림톡 수신 대상 포함)
--    both:    모두 목적 (알림톡 수신 대상 포함)
-- ---------------------------------------------------------------------------

do $$ begin
  create type public.activity_purpose as enum ('request', 'perform', 'both');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 2. profiles 컬럼 추가: activity_purpose, points (최초 1,500P)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists activity_purpose public.activity_purpose not null default 'both',
  add column if not exists points integer not null default 1500;

do $$ begin
  alter table public.profiles
    add constraint profiles_points_non_negative check (points >= 0);
exception when duplicate_object then null;
end $$;

create index if not exists profiles_status_purpose_idx
  on public.profiles (status, activity_purpose);

-- ---------------------------------------------------------------------------
-- 3. jobs 컬럼 추가: 알림톡 발송 여부, 요청 발송 수량, 실제 차감 포인트
-- ---------------------------------------------------------------------------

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
-- 4. 포인트 원장(거래 내역) 테이블 및 RLS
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

-- ---------------------------------------------------------------------------
-- 5. jobs_force_open 트리거 보완 (클라이언트 임의 차감/발송 수치 변조 방지)
-- ---------------------------------------------------------------------------

create or replace function public.jobs_force_open()
returns trigger
language plpgsql
as $$
begin
  new.status := 'open';
  new.matched_profile_id := null;
  new.matched_at := null;
  new.completed_at := null;
  new.last_cancel_reason := null;
  new.last_cancelled_by := null;
  new.last_cancelled_at := null;
  new.notified_count := 0;
  new.points_charged := 0;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. 신규 가입 트리거: 가입 목적 저장 + 최초 1,500포인트 자동 지급 및 원장 기록
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type_text text;
  v_type public.member_type;
  v_purpose_text text;
  v_purpose public.activity_purpose;
  v_company text;
  v_name text;
  v_phone text;
  v_base text;
  v_regions jsonb;
  v_count integer;
begin
  v_type_text := new.raw_user_meta_data->>'member_type';
  if v_type_text not in ('company', 'freelancer') then
    raise exception '회원 유형이 올바르지 않습니다';
  end if;
  v_type := v_type_text::public.member_type;

  v_purpose_text := coalesce(new.raw_user_meta_data->>'activity_purpose', 'both');
  if v_purpose_text not in ('request', 'perform', 'both') then
    v_purpose_text := 'both';
  end if;
  v_purpose := v_purpose_text::public.activity_purpose;

  v_name := trim(coalesce(new.raw_user_meta_data->>'contact_name', ''));
  v_phone := regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '[^0-9]', '', 'g');
  v_base := trim(coalesce(new.raw_user_meta_data->>'base_location', ''));
  v_company := trim(coalesce(new.raw_user_meta_data->>'company_name', ''));

  if v_type = 'freelancer' then
    v_company := '프리랜서';
  end if;

  if v_type = 'company' and char_length(v_company) < 1 then
    raise exception '업체명이 필요합니다';
  end if;
  if char_length(v_name) < 2 then
    raise exception '담당자 이름이 필요합니다';
  end if;
  if v_phone !~ '^01[016789][0-9]{7,8}$' then
    raise exception '휴대전화번호 형식이 올바르지 않습니다';
  end if;
  if char_length(v_base) < 2 then
    raise exception '기본 소재지가 필요합니다';
  end if;

  v_regions := new.raw_user_meta_data->'regions';
  if v_regions is null then
    v_regions := '[]'::jsonb;
  elsif jsonb_typeof(v_regions) = 'string' then
    v_regions := (v_regions #>> '{}')::jsonb;
  end if;
  if jsonb_typeof(v_regions) <> 'array' then
    raise exception '활동 가능 지역 형식이 올바르지 않습니다';
  end if;

  insert into public.profiles (
    id, member_type, activity_purpose, points, company_name, contact_name, phone, base_location, status, is_admin
  ) values (
    new.id, v_type, v_purpose, 1500, v_company, v_name, v_phone, v_base, 'pending', false
  );

  insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
  values (new.id, null, 1500, 1500, 'signup_bonus');

  insert into public.profile_regions (profile_id, sido, sigungu)
  select distinct new.id, trim(item->>'sido'), trim(item->>'sigungu')
  from jsonb_array_elements(v_regions) as item
  where coalesce(trim(item->>'sido'), '') <> ''
    and coalesce(trim(item->>'sigungu'), '') <> ''
  on conflict (profile_id, sido, sigungu) do nothing;

  select count(*) into v_count
  from public.profile_regions
  where profile_id = new.id;

  if v_count < 1 then
    raise exception '활동 가능 지역을 1곳 이상 선택해 주세요';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. 지역 매칭 쿼리: 수행 목적('perform') 또는 모두 목적('both') 승인 회원만 포함
--    'request'(의뢰 목적) 회원은 알림톡 발송 대상에서 제외됩니다.
-- ---------------------------------------------------------------------------

create or replace function public.matching_members(
  p_sido text,
  p_sigungu text,
  p_exclude uuid default null
)
returns table (
  profile_id uuid,
  member_type public.member_type,
  company_name text,
  contact_name text,
  phone text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.member_type, p.company_name, p.contact_name, p.phone
  from public.profiles p
  where p.status = 'approved'
    and p.activity_purpose in ('perform', 'both')
    and (p_exclude is null or p.id <> p_exclude)
    and exists (
      select 1
      from public.profile_regions r
      where r.profile_id = p.id
        and r.sido = p_sido
        and r.sigungu = p_sigungu
    )
  order by p.created_at asc;
$$;

revoke all on function public.matching_members(text, text, uuid) from public;
grant execute on function public.matching_members(text, text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 8. 본인 활동 목적 변경 RPC (points / status / is_admin 임의 수정 차단 유지)
-- ---------------------------------------------------------------------------

create or replace function public.update_my_activity_purpose(p_purpose text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_purpose public.activity_purpose;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_purpose not in ('request', 'perform', 'both') then
    return jsonb_build_object('ok', false, 'code', 'bad_purpose');
  end if;
  v_purpose := p_purpose::public.activity_purpose;

  update public.profiles
  set activity_purpose = v_purpose
  where id = v_uid;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'activity_purpose', v_purpose::text);
end;
$$;

revoke all on function public.update_my_activity_purpose(text) from public;
grant execute on function public.update_my_activity_purpose(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. 포인트 원자적 차감 및 실패/미발송 환불 RPC (service_role 전용)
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

revoke all on function public.spend_points_for_alimtalk(uuid, integer, uuid, text) from public;
grant execute on function public.spend_points_for_alimtalk(uuid, integer, uuid, text) to service_role;

revoke all on function public.refund_points_for_alimtalk(uuid, integer, uuid, text) from public;
grant execute on function public.refund_points_for_alimtalk(uuid, integer, uuid, text) to service_role;

-- 누오서포트(NUO Support) 스키마
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행합니다.
-- 함수·정책은 다시 실행해도 덮어씁니다.
--
-- 최초 관리자 (둘 중 하나)
-- 1) .env.local 의 ADMIN_EMAILS=관리자이메일 과 SUPABASE_SERVICE_ROLE_KEY
-- 2) 가입 후 아래를 수동 실행
--    update public.profiles
--    set is_admin = true, status = 'approved'
--    where id = '<auth.users.id>';

-- ---------------------------------------------------------------------------
-- 타입
-- ---------------------------------------------------------------------------

do $$ begin
  create type public.member_type as enum ('company', 'freelancer');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.member_status as enum ('pending', 'approved', 'rejected');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.job_status as enum ('open', 'matched', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.activity_purpose as enum ('request', 'perform', 'both');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 테이블
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  member_type public.member_type not null,
  activity_purpose public.activity_purpose not null default 'both',
  points integer not null default 1000,
  id_photo_path text,
  id_photo_kind text not null default 'id_photo',
  company_name text not null,
  business_number text,
  contact_name text not null,
  phone text not null unique,
  company_phone text,
  postcode text,
  company_address text,
  company_address_detail text,
  base_location text not null,
  rating_total_score integer not null default 0,
  rating_count integer not null default 0,
  completed_job_count integer not null default 0,
  withdrawn_at timestamptz,
  withdraw_reason text,
  suspended_at timestamptz,
  suspended_reason text,
  suspended_by uuid references public.profiles (id) on delete set null,
  activity_days smallint[],
  activity_start_hour smallint,
  activity_end_hour smallint,
  status public.member_status not null default 'pending',
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_company_len check (char_length(company_name) between 1 and 80),
  constraint profiles_business_number_format check (business_number is null or business_number ~ '^[0-9]{10}$'),
  constraint profiles_name_len check (char_length(contact_name) between 1 and 40),
  constraint profiles_phone_format check (phone ~ '^01[016789][0-9]{7,8}$'),
  constraint profiles_company_phone_len check (company_phone is null or char_length(company_phone) between 8 and 20),
  constraint profiles_postcode_len check (postcode is null or char_length(postcode) <= 10),
  constraint profiles_company_address_len check (company_address is null or char_length(company_address) between 2 and 160),
  constraint profiles_company_address_detail_len check (company_address_detail is null or char_length(company_address_detail) <= 120),
  constraint profiles_base_len check (char_length(base_location) between 2 and 120),
  constraint profiles_points_non_negative check (points >= 0),
  constraint profiles_id_photo_path_len check (id_photo_path is null or char_length(id_photo_path) <= 300),
  constraint profiles_id_photo_kind_valid check (id_photo_kind in ('id_photo', 'company_logo')),
  constraint profiles_freelancer_id_photo_only check (member_type <> 'freelancer' or id_photo_kind = 'id_photo'),
  constraint profiles_activity_schedule_check check (
    (activity_days is null or (
      cardinality(activity_days) between 1 and 7
      and activity_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    ))
    and (activity_start_hour is null or activity_start_hour between 0 and 23)
    and (activity_end_hour is null or activity_end_hour between 1 and 24)
    and (activity_start_hour is null or activity_end_hour is null or activity_start_hour <> activity_end_hour)
  ),
  constraint profiles_suspended_reason_len check (
    suspended_reason is null or char_length(suspended_reason) between 2 and 500
  )
);

create table if not exists public.profile_regions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  sido text not null,
  sigungu text not null,
  unique (profile_id, sido, sigungu)
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete restrict,
  sido text not null,
  sigungu text not null,
  address_detail text not null default '매칭 후 당사자 직접 안내',
  work_type text not null,
  visit_at timestamptz not null,
  description text not null,
  fee integer not null,
  status public.job_status not null default 'open',
  matched_profile_id uuid references public.profiles (id),
  matched_at timestamptz,
  completed_at timestamptz,
  archived_at timestamptz,
  last_cancel_reason text,
  last_cancelled_by uuid references public.profiles (id),
  last_cancelled_at timestamptz,
  notified_count integer not null default 0,
  send_alimtalk boolean not null default true,
  target_notify_count integer not null default 0,
  points_charged integer not null default 0,
  van_company text,
  pos_program text,
  created_at timestamptz not null default now(),
  constraint jobs_reference_fields_length_check check (
    (van_company is null or char_length(van_company) <= 50)
    and (pos_program is null or char_length(pos_program) <= 50)
  ),
  constraint jobs_fee_range check (fee > 0 and fee <= 100000000),
  constraint jobs_address_len check (char_length(address_detail) <= 200),
  constraint jobs_work_len check (char_length(work_type) between 1 and 40),
  constraint jobs_desc_len check (char_length(description) between 1 and 2000),
  constraint jobs_target_notify_non_negative check (target_notify_count >= 0),
  constraint jobs_points_charged_non_negative check (points_charged >= 0),
  constraint jobs_match_pair check (
    (status = 'matched' and matched_profile_id is not null and matched_at is not null)
    or (status <> 'matched' and matched_profile_id is null and matched_at is null)
  )
);

create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  slot text not null unique,
  title text not null default '',
  body text not null default '',
  image_url text,
  link_url text,
  active boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint banners_slot check (slot in ('top', 'bottom'))
);

insert into public.banners (slot, title, body, active)
values ('top', '', '', false), ('bottom', '', '', false)
on conflict (slot) do nothing;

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

create index if not exists profile_regions_area_idx
  on public.profile_regions (sido, sigungu);

create index if not exists profiles_status_idx
  on public.profiles (status);

create index if not exists jobs_area_status_idx
  on public.jobs (sido, sigungu, status);

create index if not exists jobs_requester_idx
  on public.jobs (requester_id, created_at desc);

create index if not exists jobs_open_created_idx
  on public.jobs (created_at desc) where status = 'open';

-- ---------------------------------------------------------------------------
-- 공통 함수
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists banners_touch on public.banners;
create trigger banners_touch
  before update on public.banners
  for each row execute function public.touch_updated_at();

-- 클라이언트가 matched 상태로 의뢰를 끼워 넣지 못하게 막습니다.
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

drop trigger if exists jobs_force_open on public.jobs;
create trigger jobs_force_open
  before insert on public.jobs
  for each row execute function public.jobs_force_open();

create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

create or replace function public.profile_label(
  p_member_type public.member_type,
  p_company_name text,
  p_contact_name text
)
returns text
language sql
immutable
as $$
  select case
    when p_member_type = 'freelancer' then coalesce(nullif(trim(p_contact_name), ''), '프리랜서')
    else coalesce(nullif(trim(p_company_name), ''), '업체')
  end;
$$;

-- ---------------------------------------------------------------------------
-- 가입 직후 status 는 항상 pending
-- auth.users 트리거라 클라이언트가 승인 상태를 넣을 수 없습니다.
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
  v_biz text;
  v_name text;
  v_phone text;
  v_company_phone text;
  v_postcode text;
  v_addr text;
  v_addr_detail text;
  v_base text;
  v_photo_kind text;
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
  v_company_phone := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'company_phone', ''), '[^0-9]', '', 'g'), '');
  v_postcode := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'postcode', ''), '[^0-9]', '', 'g'), '');
  v_addr := nullif(trim(coalesce(new.raw_user_meta_data->>'company_address', '')), '');
  v_addr_detail := nullif(trim(coalesce(new.raw_user_meta_data->>'company_address_detail', '')), '');
  v_company := trim(coalesce(new.raw_user_meta_data->>'company_name', ''));
  v_biz := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'business_number', ''), '[^0-9]', '', 'g'), '');
  v_photo_kind := coalesce(new.raw_user_meta_data->>'id_photo_kind', 'id_photo');

  if v_type = 'freelancer' then
    v_company := '프리랜서';
    v_biz := null;
    v_photo_kind := 'id_photo';
  elsif v_photo_kind not in ('id_photo', 'company_logo') then
    v_photo_kind := 'id_photo';
  end if;

  v_base := left(
    trim(
      coalesce(
        nullif(concat_ws(' ', v_addr, v_addr_detail), ''),
        coalesce(new.raw_user_meta_data->>'base_location', '')
      )
    ),
    120
  );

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
    raise exception '업체 주소지가 필요합니다';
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
    id, member_type, activity_purpose, points, id_photo_kind,
    company_name, business_number, contact_name, phone, company_phone,
    postcode, company_address, company_address_detail, base_location,
    status, is_admin
  ) values (
    new.id, v_type, v_purpose, 1000, v_photo_kind,
    v_company, v_biz, v_name, v_phone, v_company_phone,
    v_postcode, v_addr, v_addr_detail, v_base,
    'pending', false
  );

  insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
  values (new.id, null, 1000, 1000, 'signup_bonus');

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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS
-- security definer RPC(수락·승인)는 함수 소유자 권한으로 RLS를 통과합니다.
-- 테이블에는 enable 만 걸고, owner 우회가 막히는 force 는 켜지 않습니다.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.profile_regions enable row level security;
alter table public.jobs enable row level security;
alter table public.banners enable row level security;
alter table public.point_transactions enable row level security;

drop policy if exists point_transactions_select on public.point_transactions;
create policy point_transactions_select on public.point_transactions
  for select to authenticated
  using (profile_id = auth.uid() or public.is_admin_user());

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin_user());

drop policy if exists regions_select on public.profile_regions;
create policy regions_select on public.profile_regions
  for select to authenticated
  using (profile_id = auth.uid() or public.is_admin_user());

drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs
  for select to authenticated
  using (
    public.is_admin_user()
    or requester_id = auth.uid()
    or matched_profile_id = auth.uid()
    or (
      status in ('open', 'matched', 'completed')
      and archived_at is null
      and exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.status = 'approved'
      )
    )
  );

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

-- 의뢰 수정/삭제는 정책이 없습니다. 상태 변경은 accept_job RPC만 가능합니다.
-- 프로필 수정 정책도 없습니다. 승인/거절은 review_member RPC만 가능합니다.

drop policy if exists banners_select on public.banners;
create policy banners_select on public.banners
  for select to anon, authenticated
  using (active = true or public.is_admin_user());

drop policy if exists banners_update on public.banners;
create policy banners_update on public.banners
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- ---------------------------------------------------------------------------
-- 지역 매칭 쿼리
-- 현장 시/도와 시/군/구가 활동 지역과 같고, 승인된 업체·프리랜서를 함께 반환합니다.
-- 전화번호가 포함되므로 service_role 만 실행할 수 있습니다.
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

-- ---------------------------------------------------------------------------
-- 즉시 수락(선착순 자동 매칭) 비활성화
-- 작업희망은 apply_for_job 으로 pending 지원만 남기고,
-- matched 전환은 의뢰자가 select_job_applicant 로 직접 선택할 때만 일어납니다.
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

create or replace function public.get_job_detail(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_job public.jobs%rowtype;
  v_req public.profiles%rowtype;
  v_acc_label text;
  v_acc_phone text;
  v_acc_name text;
  v_acc_company text;
  v_acc_photo text;
  v_show boolean := false;
  v_in_region boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_me from public.profiles where id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_profile');
  end if;

  select * into v_job from public.jobs where id = p_job_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_in_region := exists (
    select 1 from public.profile_regions r
    where r.profile_id = v_uid
      and r.sido = v_job.sido
      and r.sigungu = v_job.sigungu
  );

  if not (
    v_me.is_admin
    or v_job.requester_id = v_uid
    or v_job.matched_profile_id = v_uid
    or (
      v_me.status = 'approved'
      and v_in_region
      and v_job.completed_at is null
      and v_job.status in ('open', 'matched')
    )
  ) then
    if v_me.status <> 'approved' and v_job.requester_id <> v_uid then
      return jsonb_build_object('ok', false, 'code', 'not_approved');
    end if;
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select * into v_req from public.profiles where id = v_job.requester_id;
  select
    public.profile_label(p.member_type, p.company_name, p.contact_name),
    p.phone,
    p.contact_name,
    p.company_name,
    p.id_photo_path
  into v_acc_label, v_acc_phone, v_acc_name, v_acc_company, v_acc_photo
  from public.profiles p
  where p.id = v_job.matched_profile_id;

  v_show := v_job.status = 'matched'
    and (
      v_uid = v_job.requester_id
      or v_uid = v_job.matched_profile_id
      or v_me.is_admin
    );

  return jsonb_build_object(
    'ok', true,
    'job', jsonb_build_object(
      'id', v_job.id,
      'sido', v_job.sido,
      'sigungu', v_job.sigungu,
      'address_detail', v_job.address_detail,
      'work_type', v_job.work_type,
      'visit_at', v_job.visit_at,
      'description', v_job.description,
      'fee', v_job.fee,
      'status', v_job.status,
      'created_at', v_job.created_at,
      'notified_count', v_job.notified_count,
      'requester_id', v_job.requester_id,
      'matched_profile_id', v_job.matched_profile_id,
      'completed_at', v_job.completed_at,
      'last_cancelled_at', v_job.last_cancelled_at,
      'last_cancel_reason', case
        when v_uid = v_job.requester_id
          or v_uid = v_job.last_cancelled_by
          or v_me.is_admin
          then v_job.last_cancel_reason
        else null
      end,
      'is_requester', v_uid = v_job.requester_id,
      'is_accepter', v_job.matched_profile_id is not null and v_uid = v_job.matched_profile_id,
      'show_contacts', v_show,
      'requester_label', case
        when v_show or v_uid = v_job.requester_id
          then public.profile_label(v_req.member_type, v_req.company_name, v_req.contact_name)
        else null
      end,
      'accepter_label', case
        when v_show or v_job.status = 'matched' then v_acc_label
        else null
      end,
      'requester_phone', case when v_show then v_req.phone else null end,
      'accepter_phone', case when v_show then v_acc_phone else null end,
      'requester_name', case when v_show then v_req.contact_name else null end,
      'accepter_name', case when v_show then v_acc_name else null end,
      'requester_company', case when v_show then v_req.company_name else null end,
      'accepter_company', case when v_show then v_acc_company else null end,
      'accepter_has_id_photo', case when v_show and v_acc_photo is not null and v_acc_photo <> '' then true else false end
    )
  );
end;
$$;

create or replace function public.review_member(p_profile_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_status not in ('approved', 'rejected') then
    return jsonb_build_object('ok', false, 'code', 'bad_status');
  end if;
  if p_profile_id = auth.uid() then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;

  update public.profiles
  set status = p_status::public.member_status
  where id = p_profile_id
    and is_admin = false
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

-- ---------------------------------------------------------------------------
-- 작업 완료 / 수락 취소 후 재오픈
-- 완료는 수락자만. 취소도 수락자만 할 수 있고, 사유가 있어야 다시 open 이 됩니다.
-- ---------------------------------------------------------------------------

create or replace function public.complete_job(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_updated integer;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_job.matched_profile_id is distinct from v_user then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_job.status <> 'matched' or v_job.completed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  update public.jobs
  set completed_at = now()
  where id = p_job_id
    and status = 'matched'
    and matched_profile_id = v_user
    and completed_at is null;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  return jsonb_build_object('ok', true, 'code', 'completed');
end;
$$;

create or replace function public.cancel_job(p_job_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_reason text := trim(coalesce(p_reason, ''));
  v_job public.jobs%rowtype;
  v_updated integer;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if v_reason = '' or char_length(v_reason) > 500 then
    return jsonb_build_object('ok', false, 'code', 'bad_reason');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_job.matched_profile_id is distinct from v_user then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_job.status <> 'matched' or v_job.completed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  update public.jobs
  set status = 'open',
      matched_profile_id = null,
      matched_at = null,
      completed_at = null,
      last_cancel_reason = v_reason,
      last_cancelled_by = v_user,
      last_cancelled_at = now()
  where id = p_job_id
    and status = 'matched'
    and matched_profile_id = v_user
    and completed_at is null;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', 'reopened',
    'sido', v_job.sido,
    'sigungu', v_job.sigungu,
    'requester_id', v_job.requester_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 실행 권한
-- ---------------------------------------------------------------------------

revoke all on function public.matching_members(text, text, uuid) from public;
grant execute on function public.matching_members(text, text, uuid) to service_role;

-- 즉시 수락(선착순 자동 매칭)은 사용하지 않습니다. 매칭은 select_job_applicant 로 의뢰자가 직접 확정합니다.
revoke all on function public.accept_job(uuid) from public;
revoke all on function public.accept_job(uuid) from anon;
revoke all on function public.accept_job(uuid) from authenticated;

revoke all on function public.complete_job(uuid) from public;
grant execute on function public.complete_job(uuid) to authenticated;

revoke all on function public.cancel_job(uuid, text) from public;
grant execute on function public.cancel_job(uuid, text) to authenticated;

revoke all on function public.get_job_detail(uuid) from public;
grant execute on function public.get_job_detail(uuid) to authenticated;

revoke all on function public.review_member(uuid, text) from public;
grant execute on function public.review_member(uuid, text) to authenticated;

revoke all on function public.list_my_region_jobs() from public;
grant execute on function public.list_my_region_jobs() to authenticated;

grant execute on function public.is_admin_user() to anon, authenticated, service_role;
grant execute on function public.profile_label(public.member_type, text, text) to anon, authenticated, service_role;

grant select, insert, update, delete on public.profiles to anon, authenticated, service_role;
-- 테이블 단위 SELECT가 있으면 컬럼 단위 REVOKE만으로는 비공개 컬럼이 가려지지 않습니다.
do $$
declare
  visible_cols text;
begin
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position)
    into visible_cols
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'profiles'
    and c.column_name not in ('suspended_reason', 'suspended_by');

  if visible_cols is null then
    raise exception 'profiles columns missing';
  end if;

  revoke select on table public.profiles from anon, authenticated;
  execute format('grant select (%s) on table public.profiles to anon, authenticated', visible_cols);
  grant select on table public.profiles to service_role;
end $$;
grant select, insert, update, delete on public.profile_regions to anon, authenticated, service_role;
grant select, insert, update, delete on public.jobs to anon, authenticated, service_role;
grant select, insert, update, delete on public.banners to anon, authenticated, service_role;
grant select, insert on public.point_transactions to authenticated, service_role;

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

revoke all on function public.update_my_activity_purpose(text) from public;
grant execute on function public.update_my_activity_purpose(text) to authenticated;

revoke all on function public.spend_points_for_alimtalk(uuid, integer, uuid, text) from public;
grant execute on function public.spend_points_for_alimtalk(uuid, integer, uuid, text) to service_role;

revoke all on function public.refund_points_for_alimtalk(uuid, integer, uuid, text) from public;
grant execute on function public.refund_points_for_alimtalk(uuid, integer, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 슬라이드 광고 배너 · 세부 랜딩페이지 · 일반회원 기간제 권한 (1~6개월)
-- 기존 운영 DB에 추가 반영할 때는 supabase/migrate-ads.sql 만 단독 실행해도 됩니다.
-- ---------------------------------------------------------------------------

create table if not exists public.ad_permissions (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  enabled boolean not null default true,
  duration_months smallint not null default 1,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_permissions_months_range check (duration_months between 1 and 6),
  constraint ad_permissions_period_valid check (expires_at > starts_at)
);

create table if not exists public.ad_slides (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  slot_order smallint not null default 1,
  badge text not null default '제휴 안내',
  title text not null,
  subtitle text not null default '',
  banner_image_url text,
  body text not null default '',
  detail_image_urls text[] not null default '{}'::text[],
  cta_label text not null default '상담·문의하기',
  cta_url text,
  contact_name text not null default '',
  contact_phone text not null default '',
  active boolean not null default true,
  duration_months smallint not null default 1,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_slides_slot_range check (slot_order between 1 and 4),
  constraint ad_slides_months_range check (duration_months between 1 and 6),
  constraint ad_slides_badge_len check (char_length(badge) between 1 and 24),
  constraint ad_slides_title_len check (char_length(title) between 1 and 80),
  constraint ad_slides_subtitle_len check (char_length(subtitle) <= 140),
  constraint ad_slides_body_len check (char_length(body) <= 5000),
  constraint ad_slides_detail_images_max check (coalesce(array_length(detail_image_urls, 1), 0) <= 5),
  constraint ad_slides_cta_label_len check (char_length(cta_label) <= 30),
  constraint ad_slides_contact_name_len check (char_length(contact_name) <= 60),
  constraint ad_slides_contact_phone_len check (char_length(contact_phone) <= 30),
  constraint ad_slides_period_valid check (expires_at > starts_at)
);

create index if not exists ad_slides_active_window_idx
  on public.ad_slides (slot_order asc, updated_at desc)
  where active = true;

create index if not exists ad_slides_expires_idx
  on public.ad_slides (expires_at);

create index if not exists ad_slides_owner_idx
  on public.ad_slides (owner_id);

create index if not exists ad_permissions_expires_idx
  on public.ad_permissions (expires_at)
  where enabled = true;

drop trigger if exists ad_permissions_touch on public.ad_permissions;
create trigger ad_permissions_touch
  before update on public.ad_permissions
  for each row execute function public.touch_updated_at();

drop trigger if exists ad_slides_touch on public.ad_slides;
create trigger ad_slides_touch
  before update on public.ad_slides
  for each row execute function public.touch_updated_at();

create or replace function public.has_active_ad_permission(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_uid is null then false
    when exists (
      select 1 from public.profiles p
      where p.id = p_uid and p.is_admin = true
    ) then true
    else exists (
      select 1 from public.ad_permissions ap
      where ap.profile_id = p_uid
        and ap.enabled = true
        and ap.starts_at <= now()
        and ap.expires_at > now()
    )
  end;
$$;

create or replace function public.is_ad_owner_active(p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_owner_id is null then true
    when exists (
      select 1 from public.profiles p
      where p.id = p_owner_id and p.is_admin = true
    ) then true
    else exists (
      select 1 from public.ad_permissions ap
      where ap.profile_id = p_owner_id
        and ap.enabled = true
        and ap.starts_at <= now()
        and ap.expires_at > now()
    )
  end;
$$;

create or replace function public.ad_slides_enforce_member_bounds()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_perm public.ad_permissions%rowtype;
begin
  if v_uid is null or public.is_admin_user() then
    return new;
  end if;

  select * into v_perm
  from public.ad_permissions
  where profile_id = v_uid
    and enabled = true
    and starts_at <= now()
    and expires_at > now();

  if not found then
    raise exception '유효한 광고 등록/편집 권한이 없습니다';
  end if;

  new.owner_id := v_uid;
  if tg_op = 'INSERT' then
    new.created_by := v_uid;
  else
    new.created_by := old.created_by;
  end if;

  if new.expires_at > v_perm.expires_at then
    new.expires_at := v_perm.expires_at;
  end if;

  return new;
end;
$$;

drop trigger if exists ad_slides_enforce_bounds on public.ad_slides;
create trigger ad_slides_enforce_bounds
  before insert or update on public.ad_slides
  for each row execute function public.ad_slides_enforce_member_bounds();

alter table public.ad_permissions enable row level security;
alter table public.ad_slides enable row level security;

drop policy if exists ad_permissions_select on public.ad_permissions;
create policy ad_permissions_select on public.ad_permissions
  for select to authenticated
  using (profile_id = auth.uid() or public.is_admin_user());

drop policy if exists ad_permissions_admin_write on public.ad_permissions;
create policy ad_permissions_admin_write on public.ad_permissions
  for all to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists ad_slides_select on public.ad_slides;
create policy ad_slides_select on public.ad_slides
  for select to anon, authenticated
  using (
    (
      active = true
      and starts_at <= now()
      and expires_at > now()
      and public.is_ad_owner_active(owner_id)
    )
    or public.is_admin_user()
    or owner_id = auth.uid()
  );

drop policy if exists ad_slides_insert on public.ad_slides;
create policy ad_slides_insert on public.ad_slides
  for insert to authenticated
  with check (
    public.is_admin_user()
    or (owner_id = auth.uid() and public.has_active_ad_permission(auth.uid()))
  );

drop policy if exists ad_slides_update on public.ad_slides;
create policy ad_slides_update on public.ad_slides
  for update to authenticated
  using (
    public.is_admin_user()
    or (owner_id = auth.uid() and public.has_active_ad_permission(auth.uid()))
  )
  with check (
    public.is_admin_user()
    or (owner_id = auth.uid() and public.has_active_ad_permission(auth.uid()))
  );

drop policy if exists ad_slides_delete on public.ad_slides;
create policy ad_slides_delete on public.ad_slides
  for delete to authenticated
  using (
    public.is_admin_user()
    or owner_id = auth.uid()
  );

grant execute on function public.has_active_ad_permission(uuid) to anon, authenticated, service_role;
grant execute on function public.is_ad_owner_active(uuid) to anon, authenticated, service_role;
grant select, insert, update, delete on public.ad_permissions to anon, authenticated, service_role;
grant select, insert, update, delete on public.ad_slides to anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ad-media',
  'ad-media',
  true,
  1048576,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ad_media_public_read on storage.objects;
create policy ad_media_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'ad-media');

drop policy if exists ad_media_auth_insert on storage.objects;
create policy ad_media_auth_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ad-media'
    and (
      public.is_admin_user()
      or (
        public.has_active_ad_permission(auth.uid())
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists ad_media_auth_update on storage.objects;
create policy ad_media_auth_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ad-media'
    and (
      public.is_admin_user()
      or (
        public.has_active_ad_permission(auth.uid())
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists ad_media_auth_delete on storage.objects;
create policy ad_media_auth_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ad-media'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[2] = auth.uid()::text
    )
  );

-- ---------------------------------------------------------------------------
-- 10. 업체 관계자 증명사진 비공개 스토리지 버킷 (id-photos)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'id-photos',
  'id-photos',
  false,
  524288,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists id_photos_owner_or_admin_read on storage.objects;
create policy id_photos_owner_or_admin_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'id-photos'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists id_photos_owner_or_admin_write on storage.objects;
create policy id_photos_owner_or_admin_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'id-photos'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists id_photos_owner_or_admin_update on storage.objects;
create policy id_photos_owner_or_admin_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'id-photos'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists id_photos_owner_or_admin_delete on storage.objects;
create policy id_photos_owner_or_admin_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'id-photos'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

-- ---------------------------------------------------------------------------
-- 11. 분쟁 증빙용 초경량 텍스트 아카이브 및 장기 보관(기본 3년)
-- ---------------------------------------------------------------------------

create index if not exists jobs_active_created_idx
  on public.jobs (created_at desc)
  where archived_at is null;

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

-- ---------------------------------------------------------------------------
-- 12. 작업희망 지원(job_applications) 및 의뢰자 전용 취소(완전 삭제)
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

revoke all on public.job_applications from anon;
grant select, insert, update, delete on public.job_applications to authenticated, service_role;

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

  -- 알림톡 수신 여부(활동 목적)와 무관하게 작업희망 지원 자체는 제한 없이 허용합니다.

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
grant execute on function public.delete_requester_job(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 13. 작업자 별점 10점제(반 개=1점) · 익일 12:00 KST 오픈 · 수행건수 집계 · 회원 탈퇴
--     운영 DB 단독 반영 시 supabase/migrate-ratings-withdraw-kst.sql 실행
-- ---------------------------------------------------------------------------

create table if not exists public.job_ratings (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.jobs (id) on delete cascade,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  score smallint not null,
  created_at timestamptz not null default now(),
  constraint job_ratings_score_range check (score between 1 and 10)
);

create index if not exists job_ratings_worker_idx
  on public.job_ratings (worker_id, created_at desc);

create index if not exists job_ratings_requester_idx
  on public.job_ratings (requester_id, created_at desc);

alter table public.job_ratings enable row level security;

drop policy if exists job_ratings_select on public.job_ratings;
create policy job_ratings_select on public.job_ratings
  for select to authenticated
  using (
    public.is_admin_user()
    or requester_id = auth.uid()
    or worker_id = auth.uid()
  );

grant select, insert on public.job_ratings to authenticated, service_role;

create or replace function public.kst_rating_open_at(p_completed_at timestamptz)
returns timestamptz
language sql
immutable
as $$
  select ((((p_completed_at at time zone 'Asia/Seoul')::date + 1) + time '12:00:00') at time zone 'Asia/Seoul');
$$;

grant execute on function public.kst_rating_open_at(timestamptz) to anon, authenticated, service_role;

create or replace function public.submit_job_rating(
  p_job_id uuid,
  p_score integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_open_at timestamptz;
  v_existing_id uuid;
  v_rating_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_score is null or p_score < 1 or p_score > 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid_score');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_job.requester_id <> v_uid then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_job.completed_at is null or v_job.matched_profile_id is null or v_job.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'not_completed');
  end if;

  v_open_at := public.kst_rating_open_at(v_job.completed_at);
  if now() < v_open_at then
    return jsonb_build_object('ok', false, 'code', 'too_early', 'open_at', v_open_at);
  end if;

  select id into v_existing_id from public.job_ratings where job_id = p_job_id;
  if v_existing_id is not null then
    return jsonb_build_object('ok', false, 'code', 'already_rated');
  end if;

  insert into public.job_ratings (job_id, requester_id, worker_id, score, created_at)
  values (p_job_id, v_uid, v_job.matched_profile_id, p_score::smallint, now())
  returning id into v_rating_id;

  update public.profiles
  set rating_total_score = rating_total_score + p_score,
      rating_count = rating_count + 1
  where id = v_job.matched_profile_id;

  return jsonb_build_object('ok', true, 'code', 'rated', 'rating_id', v_rating_id, 'score', p_score);
end;
$$;

revoke all on function public.submit_job_rating(uuid, integer) from public;
grant execute on function public.submit_job_rating(uuid, integer) to authenticated;

create or replace function public.withdraw_my_account(
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_placeholder_phone text;
  v_try integer := 0;
  v_company_tombstone text;
  v_contact_tombstone text;
  v_open_deleted integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_me from public.profiles where id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_me.withdrawn_at is not null then
    return jsonb_build_object('ok', true, 'code', 'already_withdrawn');
  end if;

  delete from public.job_applications where applicant_id = v_uid and status = 'pending';
  delete from public.job_applications
  where job_id in (
    select id from public.jobs where requester_id = v_uid and status = 'open' and completed_at is null
  );
  with del_open as (
    delete from public.jobs
    where requester_id = v_uid and status = 'open' and completed_at is null
    returning id
  )
  select count(*) into v_open_deleted from del_open;

  delete from public.profile_regions where profile_id = v_uid;

  begin
    update public.ad_slides set active = false where owner_id = v_uid;
    update public.ad_permissions set enabled = false where profile_id = v_uid;
  exception when undefined_table then null;
  end;

  if v_me.points > 0 then
    insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
    values (v_uid, null, -v_me.points, 0, 'account_withdrawal');
  end if;

  loop
    v_try := v_try + 1;
    v_placeholder_phone := '019' || lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    exit when not exists (
      select 1 from public.profiles where phone = v_placeholder_phone and id <> v_uid
    ) or v_try > 30;
  end loop;

  v_company_tombstone := case
    when v_me.member_type = 'freelancer' then '프리랜서'
    else left(regexp_replace(v_me.company_name, '\s*\(탈퇴회원\)$', ''), 70) || ' (탈퇴회원)'
  end;
  v_contact_tombstone := left(regexp_replace(v_me.contact_name, '\s*\(탈퇴회원\)$', ''), 30) || ' (탈퇴회원)';

  update public.profiles
  set status = 'rejected',
      activity_purpose = 'request',
      is_admin = false,
      points = 0,
      id_photo_path = null,
      business_number = null,
      company_phone = null,
      postcode = null,
      company_address = null,
      company_address_detail = null,
      base_location = '탈퇴회원',
      company_name = v_company_tombstone,
      contact_name = v_contact_tombstone,
      phone = v_placeholder_phone,
      withdrawn_at = now(),
      withdraw_reason = nullif(left(trim(coalesce(p_reason, '')), 200), '')
  where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'code', 'withdrawn',
    'deleted_open_jobs', v_open_deleted,
    'old_photo_path', v_me.id_photo_path
  );
end;
$$;

revoke all on function public.withdraw_my_account(text) from public;
grant execute on function public.withdraw_my_account(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 관리자 의뢰 영구삭제 · 내 정보 수정 (운영 DB 단독 반영 시 supabase/migrate-admin-job-delete-profile-edit.sql 실행)
-- ---------------------------------------------------------------------------

-- 누오서포트 관리자 의뢰 영구삭제 + 내 정보 수정
-- Supabase SQL Editor 또는 Management API로 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- 1) admin_job_deletions: 관리자 영구삭제 감사 기록 (삭제 시점의 의뢰 스냅샷)
-- 2) admin_delete_job(p_job_id): 관리자만 상태와 관계없이 의뢰를 영구삭제
--    - job_applications / job_ratings 는 FK ON DELETE CASCADE, point_transactions.job_id 는 SET NULL(포인트 원장 보존)
--    - 매칭 작업자의 누적 별점·평가 건수·수행 완료 건수를 job_ratings/jobs 기준으로 재집계
--    - 의뢰자 본인 '요청중' 삭제(delete_requester_job)는 변경하지 않습니다.
-- 3) update_my_profile(...): 로그인 회원 본인 연락처·주소·활동 지역을 한 트랜잭션으로 수정
--    - 최초 가입 시 등록한 업체명·사업자번호와 회원 유형·승인 상태·포인트·관리자 여부는 변경하지 않습니다.

create table if not exists public.admin_job_deletions (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  deleted_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz not null default now(),
  reason text,
  job_snapshot jsonb not null
);

create index if not exists admin_job_deletions_deleted_at_idx
  on public.admin_job_deletions (deleted_at desc);

alter table public.admin_job_deletions enable row level security;

drop policy if exists admin_job_deletions_select on public.admin_job_deletions;
create policy admin_job_deletions_select on public.admin_job_deletions
  for select using (public.is_admin_user());

revoke all on public.admin_job_deletions from anon, authenticated;
grant select on public.admin_job_deletions to authenticated;
grant all on public.admin_job_deletions to service_role;

create or replace function public.admin_delete_job(p_job_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_worker uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_worker := v_job.matched_profile_id;
  if v_worker is null then
    select r.worker_id into v_worker from public.job_ratings r where r.job_id = p_job_id;
  end if;

  insert into public.admin_job_deletions (job_id, deleted_by, reason, job_snapshot)
  values (p_job_id, v_uid, nullif(left(trim(coalesce(p_reason, '')), 300), ''), to_jsonb(v_job));

  delete from public.job_applications where job_id = p_job_id;
  delete from public.job_ratings where job_id = p_job_id;
  delete from public.jobs where id = p_job_id;

  if v_worker is not null then
    update public.profiles p
    set rating_total_score = coalesce((select sum(r.score)::integer from public.job_ratings r where r.worker_id = v_worker), 0),
        rating_count = coalesce((select count(*)::integer from public.job_ratings r where r.worker_id = v_worker), 0),
        completed_job_count = coalesce((
          select count(*)::integer from public.jobs j
          where j.matched_profile_id = v_worker and j.completed_at is not null and j.status <> 'cancelled'
        ), 0)
    where p.id = v_worker;
  end if;

  return jsonb_build_object('ok', true, 'code', 'deleted', 'job_id', p_job_id);
end;
$$;

revoke all on function public.admin_delete_job(uuid, text) from public, anon;
grant execute on function public.admin_delete_job(uuid, text) to authenticated, service_role;

drop function if exists public.update_my_profile(text, text, text, text, text, text, text, text, text, jsonb);

create or replace function public.update_my_profile(
  p_contact_name text,
  p_phone text,
  p_company_phone text,
  p_postcode text,
  p_company_address text,
  p_company_address_detail text,
  p_base_location text,
  p_regions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_region_count integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if not found or v_profile.withdrawn_at is not null or v_profile.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if p_regions is null or jsonb_typeof(p_regions) <> 'array' then
    return jsonb_build_object('ok', false, 'code', 'bad_regions');
  end if;
  select count(*) into v_region_count from jsonb_array_elements(p_regions);
  if v_region_count < 1 or v_region_count > 300 then
    return jsonb_build_object('ok', false, 'code', 'bad_regions');
  end if;

  if exists (select 1 from public.profiles where phone = p_phone and id <> v_uid) then
    return jsonb_build_object('ok', false, 'code', 'phone_taken');
  end if;

  update public.profiles
  set contact_name = p_contact_name,
      phone = p_phone,
      company_phone = p_company_phone,
      postcode = p_postcode,
      company_address = p_company_address,
      company_address_detail = p_company_address_detail,
      base_location = p_base_location
  where id = v_uid;

  delete from public.profile_regions where profile_id = v_uid;
  insert into public.profile_regions (profile_id, sido, sigungu)
  select distinct v_uid, trim(e ->> 'sido'), trim(e ->> 'sigungu')
  from jsonb_array_elements(p_regions) e
  where coalesce(trim(e ->> 'sido'), '') <> '' and coalesce(trim(e ->> 'sigungu'), '') <> '';

  return jsonb_build_object('ok', true, 'code', 'updated');
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'phone_taken');
  when check_violation then
    return jsonb_build_object('ok', false, 'code', 'invalid');
end;
$$;

revoke all on function public.update_my_profile(text, text, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.update_my_profile(text, text, text, text, text, text, text, jsonb) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 보유 포인트 타 회원 이관 (가입 이메일 기준, 운영 DB 단독 반영 시 supabase/migrate-point-transfer.sql 실행)
-- ---------------------------------------------------------------------------

-- 누오서포트 보유 포인트 타 회원 이관
-- Supabase SQL Editor 또는 Management API로 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- 1) point_transfers: 이관 내역 (송신·수신 회원 라벨 스냅샷 포함, 요청 키로 중복 처리 방지)
-- 2) lookup_point_recipient(p_email): 가입 이메일로 이관 가능한 수신 회원 표시명 확인
-- 3) transfer_points(...): 송신자 차감 · 수신자 적립 · 양측 point_transactions 원장 기록을 단일 트랜잭션으로 처리
--    원장 reason: point_transfer_out:<transfer_id> / point_transfer_in:<transfer_id>

create table if not exists public.point_transfers (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references public.profiles (id) on delete set null,
  recipient_id uuid references public.profiles (id) on delete set null,
  sender_label text not null,
  recipient_label text not null,
  amount integer not null,
  memo text,
  request_key uuid not null,
  sender_balance_after integer not null,
  created_at timestamptz not null default now(),
  constraint point_transfers_amount_positive check (amount > 0),
  constraint point_transfers_memo_len check (memo is null or char_length(memo) <= 100),
  constraint point_transfers_not_self check (sender_id is null or recipient_id is null or sender_id <> recipient_id)
);

create unique index if not exists point_transfers_sender_request_key
  on public.point_transfers (sender_id, request_key);
create index if not exists point_transfers_sender_idx
  on public.point_transfers (sender_id, created_at desc);
create index if not exists point_transfers_recipient_idx
  on public.point_transfers (recipient_id, created_at desc);

alter table public.point_transfers enable row level security;

drop policy if exists point_transfers_select on public.point_transfers;
create policy point_transfers_select on public.point_transfers
  for select using (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_admin_user());

revoke all on public.point_transfers from anon, authenticated;
grant select on public.point_transfers to authenticated;
grant all on public.point_transfers to service_role;

drop function if exists public.lookup_point_recipient(text);
create or replace function public.lookup_point_recipient(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select p.* into v_target from public.profiles p join auth.users u on u.id = p.id
  where lower(u.email) = lower(trim(p_email)) limit 1;
  if not found or v_target.withdrawn_at is not null or v_target.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_found');
  end if;
  if v_target.id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'self_transfer');
  end if;
  if v_target.status <> 'approved' then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_approved');
  end if;

  return jsonb_build_object(
    'ok', true,
    'label', public.profile_label(v_target.member_type, v_target.company_name, v_target.contact_name),
    'contact', left(v_target.contact_name, 1) || repeat('*', greatest(char_length(v_target.contact_name) - 1, 1))
  );
end;
$$;

revoke all on function public.lookup_point_recipient(text) from public, anon;
grant execute on function public.lookup_point_recipient(text) to authenticated;

drop function if exists public.transfer_points(text, integer, uuid, text);
create or replace function public.transfer_points(
  p_recipient_email text,
  p_amount integer,
  p_request_key uuid,
  p_memo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_recipient_id uuid;
  v_sender public.profiles%rowtype;
  v_recipient public.profiles%rowtype;
  v_existing public.point_transfers%rowtype;
  v_transfer_id uuid := gen_random_uuid();
  v_sender_after integer;
  v_recipient_after integer;
  v_sender_label text;
  v_recipient_label text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_request_key is null then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then
    return jsonb_build_object('ok', false, 'code', 'bad_amount');
  end if;

  select u.id into v_recipient_id from auth.users u join public.profiles p on p.id = u.id
  where lower(u.email) = lower(trim(p_recipient_email)) limit 1;
  if v_recipient_id is null then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_found');
  end if;
  if v_recipient_id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'self_transfer');
  end if;

  -- 교착 방지: 두 회원 행을 항상 id 순서로 잠급니다.
  perform 1 from public.profiles where id in (v_uid, v_recipient_id) order by id for update;

  select * into v_existing from public.point_transfers where sender_id = v_uid and request_key = p_request_key;
  if found then
    return jsonb_build_object('ok', true, 'code', 'duplicate', 'transfer_id', v_existing.id,
      'amount', v_existing.amount, 'balance_after', v_existing.sender_balance_after, 'recipient_label', v_existing.recipient_label);
  end if;

  select * into v_sender from public.profiles where id = v_uid;
  select * into v_recipient from public.profiles where id = v_recipient_id;

  if v_sender.id is null or v_sender.withdrawn_at is not null or v_sender.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'sender_inactive');
  end if;
  if v_sender.status <> 'approved' then
    return jsonb_build_object('ok', false, 'code', 'sender_not_approved');
  end if;
  if v_recipient.id is null or v_recipient.withdrawn_at is not null or v_recipient.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_found');
  end if;
  if v_recipient.status <> 'approved' then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_approved');
  end if;
  if v_sender.points < p_amount then
    return jsonb_build_object('ok', false, 'code', 'insufficient_points', 'balance', v_sender.points);
  end if;

  v_sender_after := v_sender.points - p_amount;
  v_recipient_after := v_recipient.points + p_amount;
  v_sender_label := public.profile_label(v_sender.member_type, v_sender.company_name, v_sender.contact_name);
  v_recipient_label := public.profile_label(v_recipient.member_type, v_recipient.company_name, v_recipient.contact_name);

  update public.profiles set points = v_sender_after where id = v_uid;
  update public.profiles set points = v_recipient_after where id = v_recipient_id;

  insert into public.point_transfers (id, sender_id, recipient_id, sender_label, recipient_label, amount, memo, request_key, sender_balance_after)
  values (v_transfer_id, v_uid, v_recipient_id, v_sender_label, v_recipient_label, p_amount,
          nullif(left(trim(coalesce(p_memo, '')), 100), ''), p_request_key, v_sender_after);

  insert into public.point_transactions (profile_id, amount, balance_after, reason)
  values
    (v_uid, -p_amount, v_sender_after, 'point_transfer_out:' || v_transfer_id),
    (v_recipient_id, p_amount, v_recipient_after, 'point_transfer_in:' || v_transfer_id);

  return jsonb_build_object('ok', true, 'code', 'transferred', 'transfer_id', v_transfer_id,
    'amount', p_amount, 'balance_after', v_sender_after, 'recipient_label', v_recipient_label);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'duplicate_in_progress');
end;
$$;

revoke all on function public.transfer_points(text, integer, uuid, text) from public, anon;
grant execute on function public.transfer_points(text, integer, uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 별점 평가 오픈 안내 푸시 (운영 DB 단독 반영 시 supabase/migrate-rating-reminder-push.sql 실행)
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 사업자등록번호 국세청 상태조회 결과 (운영 DB 단독 반영 시 supabase/migrate-business-verification.sql 실행)
-- ---------------------------------------------------------------------------

-- 누오서포트 가입 시 사업자등록번호 국세청 상태조회 결과 기록
-- Supabase SQL Editor 또는 Management API로 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- business_verify_status
--   verified     : 국세청 상태조회 '계속사업자' 확인 완료
--   unverified   : 조회 키 미설정 등으로 자동 확인을 하지 못함 (관리자 수동 확인 필요)
--   check_failed : 일시적 네트워크·응답 오류로 자동 확인 실패 (관리자 수동 확인 필요)
--   null         : 개인 프리랜서 또는 기능 도입 이전 가입 회원

alter table public.profiles add column if not exists business_verify_status text;
alter table public.profiles add column if not exists business_verified_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_business_verify_status_valid') then
    alter table public.profiles add constraint profiles_business_verify_status_valid
      check (business_verify_status is null or business_verify_status in ('verified', 'unverified', 'check_failed'));
  end if;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- ������ ȸ�� �Ϲ�Ż�𡤿���Ż�� (� DB �ܵ� �ݿ� �� supabase/migrate-admin-member-withdrawal.sql ����)
-- ---------------------------------------------------------------------------

-- ��������Ʈ ������ ȸ�� Ż�� �� ����ڹ�ȣ ���� ���� ����
-- Supabase SQL Editor �Ǵ� Management API�� �� ���� ��ü�� �����մϴ�. �ٽ� �����ص� ����(idempotent)�մϴ�.
--
-- 1) blocked_business_numbers: ����Ż��� ����ڹ�ȣ(���� 10�ڸ�). �Ϲ�Ż�𡤺��� Ż��� ���⿡ ���� �ʽ��ϴ�.
-- 2) admin_withdraw_member: �����ڰ� �ٸ� ȸ���� �Ϲ�Ż�� �Ǵ� ����Ż�� ó���մϴ�.
--    �Ϲ�Ż��� �̸��ϡ��޴���ȭ������ڹ�ȣ�� ������ ���� ��������ȣ�� �簡���� �� �ֽ��ϴ�.
--    ����Ż��� ���� ��ĺ� ó�� �� ����ڹ�ȣ�� ���� ���̺�� ����ϴ�.
-- 3) review_member: ����/������ ���� ����̸� Ż������ ���� ȸ���� �����մϴ�.
-- 4) �����ʿ� ���ܵ� ����ڹ�ȣ�� �ٽ� ����Ǹ� ������ �����մϴ�.

create table if not exists public.blocked_business_numbers (
  business_number text primary key,
  profile_id uuid references public.profiles (id) on delete set null,
  company_name text,
  blocked_by uuid references public.profiles (id) on delete set null,
  blocked_at timestamptz not null default now(),
  reason text,
  constraint blocked_business_numbers_format check (business_number ~ '^[0-9]{10}$')
);

create index if not exists blocked_business_numbers_profile_idx
  on public.blocked_business_numbers (profile_id);

alter table public.blocked_business_numbers enable row level security;

drop policy if exists blocked_business_numbers_admin_select on public.blocked_business_numbers;
create policy blocked_business_numbers_admin_select on public.blocked_business_numbers
  for select to authenticated
  using (public.is_admin_user());

revoke all on public.blocked_business_numbers from anon, authenticated;
grant select on public.blocked_business_numbers to authenticated;
grant all on public.blocked_business_numbers to service_role;

create or replace function public.reject_blocked_business_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.business_number is not null and exists (
    select 1
    from public.blocked_business_numbers b
    where b.business_number = new.business_number
  ) then
    raise exception 'permanently_withdrawn_business_number';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_reject_blocked_business_number on public.profiles;
create trigger profiles_reject_blocked_business_number
  before insert or update of business_number on public.profiles
  for each row execute function public.reject_blocked_business_number();

create or replace function public.admin_withdraw_member(
  p_profile_id uuid,
  p_mode text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles%rowtype;
  v_placeholder_phone text;
  v_try integer := 0;
  v_company_tombstone text;
  v_contact_tombstone text;
  v_open_deleted integer := 0;
  v_biz text;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 200), '');
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_mode not in ('normal', 'permanent') then
    return jsonb_build_object('ok', false, 'code', 'bad_mode');
  end if;
  if p_profile_id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;

  select * into v_target from public.profiles where id = p_profile_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_target.is_admin then
    return jsonb_build_object('ok', false, 'code', 'admin_target');
  end if;
  if v_target.withdrawn_at is not null or v_target.base_location = 'Ż��ȸ��' then
    return jsonb_build_object('ok', false, 'code', 'already_withdrawn');
  end if;

  v_biz := nullif(regexp_replace(coalesce(v_target.business_number, ''), '[^0-9]', '', 'g'), '');
  if p_mode = 'permanent' then
    if v_biz is null or v_biz !~ '^[0-9]{10}$' then
      return jsonb_build_object('ok', false, 'code', 'no_business_number');
    end if;
    insert into public.blocked_business_numbers (
      business_number, profile_id, company_name, blocked_by, reason
    ) values (
      v_biz, p_profile_id, v_target.company_name, v_uid, v_reason
    )
    on conflict (business_number) do update
    set profile_id = excluded.profile_id,
        company_name = excluded.company_name,
        blocked_by = excluded.blocked_by,
        blocked_at = now(),
        reason = excluded.reason;
  end if;

  delete from public.job_applications where applicant_id = p_profile_id and status = 'pending';
  delete from public.job_applications
  where job_id in (
    select id from public.jobs
    where requester_id = p_profile_id and status = 'open' and completed_at is null
  );
  with del_open as (
    delete from public.jobs
    where requester_id = p_profile_id and status = 'open' and completed_at is null
    returning id
  )
  select count(*) into v_open_deleted from del_open;

  delete from public.profile_regions where profile_id = p_profile_id;

  begin
    update public.ad_slides set active = false where owner_id = p_profile_id;
    update public.ad_permissions set enabled = false where profile_id = p_profile_id;
  exception when undefined_table then null;
  end;

  begin
    delete from public.push_subscriptions where profile_id = p_profile_id;
  exception when undefined_table then null;
  end;

  if v_target.points > 0 then
    insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
    values (p_profile_id, null, -v_target.points, 0, 'admin_account_withdrawal');
  end if;

  loop
    v_try := v_try + 1;
    v_placeholder_phone := '019' || lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    exit when not exists (
      select 1 from public.profiles where phone = v_placeholder_phone and id <> p_profile_id
    ) or v_try > 30;
  end loop;

  v_company_tombstone := case
    when v_target.member_type = 'freelancer' then '��������'
    else left(regexp_replace(v_target.company_name, '\s*\(Ż��ȸ��\)$', ''), 70) || ' (Ż��ȸ��)'
  end;
  v_contact_tombstone := left(regexp_replace(v_target.contact_name, '\s*\(Ż��ȸ��\)$', ''), 30) || ' (Ż��ȸ��)';

  update public.profiles
  set status = 'rejected',
      activity_purpose = 'request',
      is_admin = false,
      points = 0,
      id_photo_path = null,
      business_number = null,
      company_phone = null,
      postcode = null,
      company_address = null,
      company_address_detail = null,
      base_location = 'Ż��ȸ��',
      company_name = v_company_tombstone,
      contact_name = v_contact_tombstone,
      phone = v_placeholder_phone,
      withdrawn_at = now(),
      withdraw_reason = coalesce(v_reason, case when p_mode = 'permanent' then 'admin_permanent' else 'admin_normal' end)
  where id = p_profile_id;

  return jsonb_build_object(
    'ok', true,
    'code', 'withdrawn',
    'mode', p_mode,
    'deleted_open_jobs', v_open_deleted,
    'old_photo_path', v_target.id_photo_path
  );
end;
$$;

revoke all on function public.admin_withdraw_member(uuid, text, text) from public;
grant execute on function public.admin_withdraw_member(uuid, text, text) to authenticated;

create or replace function public.review_member(p_profile_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.profiles%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_status not in ('approved', 'rejected') then
    return jsonb_build_object('ok', false, 'code', 'bad_status');
  end if;
  if p_profile_id = auth.uid() then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;

  select * into v_target from public.profiles where id = p_profile_id for update;
  if not found or v_target.is_admin then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_target.withdrawn_at is not null or v_target.base_location = 'Ż��ȸ��' then
    return jsonb_build_object('ok', false, 'code', 'withdrawn');
  end if;
  if v_target.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'not_pending');
  end if;

  update public.profiles
  set status = p_status::public.member_status
  where id = p_profile_id;

  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 광고 배너 위치 분리 (운영 DB 단독 반영 시 supabase/migrate-ad-placements.sql 사용)
-- ---------------------------------------------------------------------------
-- 누오서포트 광고 배너 위치 분리 (홈 상단 / 마켓 / 내 의뢰)
-- 다시 실행해도 안전합니다.
-- 기존 행은 홈 슬라이드로 유지하고, 같은 내용을 마켓 배너로 한 번 복제해 현재 마켓 노출을 보존합니다.
-- 이후 위치별 수정·삭제는 서로 덮어쓰지 않습니다.

alter table public.ad_slides
  add column if not exists placement text not null default 'home';

update public.ad_slides
set placement = 'home'
where placement is null or placement not in ('home', 'market', 'jobs');

alter table public.ad_slides drop constraint if exists ad_slides_placement_valid;
alter table public.ad_slides
  add constraint ad_slides_placement_valid
  check (placement in ('home', 'market', 'jobs'));

alter table public.ad_slides drop constraint if exists ad_slides_slot_range;
alter table public.ad_slides
  add constraint ad_slides_slot_range
  check (
    (placement in ('home', 'jobs') and slot_order between 1 and 4)
    or (placement = 'market' and slot_order between 1 and 99)
  );

create index if not exists ad_slides_placement_idx
  on public.ad_slides (placement, slot_order asc, updated_at desc);

insert into public.ad_slides (
  owner_id,
  created_by,
  slot_order,
  category,
  badge,
  title,
  subtitle,
  banner_image_url,
  body,
  detail_image_urls,
  cta_label,
  cta_url,
  contact_name,
  contact_phone,
  active,
  duration_months,
  starts_at,
  expires_at,
  placement
)
select
  s.owner_id,
  s.created_by,
  s.slot_order,
  s.category,
  s.badge,
  s.title,
  s.subtitle,
  s.banner_image_url,
  s.body,
  s.detail_image_urls,
  s.cta_label,
  s.cta_url,
  s.contact_name,
  s.contact_phone,
  s.active,
  s.duration_months,
  s.starts_at,
  s.expires_at,
  'market'
from public.ad_slides s
where s.placement = 'home'
  and not exists (
    select 1
    from public.ad_slides m
    where m.placement = 'market'
      and m.title = s.title
      and m.slot_order = s.slot_order
      and m.owner_id is not distinct from s.owner_id
      and m.banner_image_url is not distinct from s.banner_image_url
  );

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 제휴사 전용 광고 편집 링크 (운영 DB 단독 반영 시 supabase/migrate-ad-partner-links.sql 사용)
-- ---------------------------------------------------------------------------
-- 제휴사 전용 광고 편집 링크
-- 다시 실행해도 안전합니다.
-- 토큰은 관리자만 조회하고, 제휴사 화면은 서버에서 토큰을 확인한 뒤 배정된 배너만 수정합니다.

create table if not exists public.ad_partner_links (
  id uuid primary key default gen_random_uuid(),
  partner_name text not null,
  token text not null,
  placement text not null,
  slot_order smallint not null,
  category text not null default '기타',
  slide_id uuid unique references public.ad_slides (id) on delete cascade,
  duration_months smallint not null,
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  enabled boolean not null default true,
  content_published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_partner_links_name_len check (char_length(partner_name) between 2 and 60),
  constraint ad_partner_links_token_len check (char_length(token) between 43 and 80),
  constraint ad_partner_links_placement check (placement in ('home', 'market', 'jobs')),
  constraint ad_partner_links_slot check (
    (placement in ('home', 'jobs') and slot_order between 1 and 4)
    or (placement = 'market' and slot_order between 1 and 99)
  ),
  constraint ad_partner_links_category_valid check (
    category in ('POS 및 주변기기', '소모품', '대행.서비스', '업무제휴', '기타')
  ),
  constraint ad_partner_links_months check (duration_months between 1 and 6),
  constraint ad_partner_links_period check (expires_at > starts_at)
);

create unique index if not exists ad_partner_links_token_uidx
  on public.ad_partner_links (token);

drop trigger if exists ad_partner_links_touch on public.ad_partner_links;
create trigger ad_partner_links_touch
  before update on public.ad_partner_links
  for each row execute function public.touch_updated_at();

alter table public.ad_partner_links enable row level security;

drop policy if exists ad_partner_links_admin_all on public.ad_partner_links;
create policy ad_partner_links_admin_all on public.ad_partner_links
  for all to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

revoke all on table public.ad_partner_links from anon;
grant select, insert, update, delete on table public.ad_partner_links to authenticated, service_role;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 신규 가입 초기 포인트 1,000P (운영 DB 단독 반영 시 supabase/migrate-signup-points-1000.sql 사용)
-- ---------------------------------------------------------------------------
-- 신규 가입 초기 포인트를 1,000P로 변경합니다.
-- 컬럼 기본값만 바꿉니다. 이미 가입한 회원의 profiles.points 는 수정하지 않습니다.

alter table public.profiles
  alter column points set default 1000;

-- ---------------------------------------------------------------------------
-- 의뢰서 제출 잠금 (운영 DB 단독 반영 시 supabase/migrate-request-submission-lock.sql 사용)
-- ---------------------------------------------------------------------------
-- 의뢰서 제출 잠금 (회원 사전 모집)
-- 기본값은 잠금입니다. 이미 등록된 의뢰는 바꾸지 않습니다.

create table if not exists public.app_settings (
  id text primary key,
  request_submission_locked boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  constraint app_settings_singleton check (id = 'default')
);

insert into public.app_settings (id, request_submission_locked)
values ('default', true)
on conflict (id) do nothing;

drop trigger if exists app_settings_touch on public.app_settings;
create trigger app_settings_touch
  before update on public.app_settings
  for each row execute function public.touch_updated_at();

create or replace function public.jobs_reject_when_submission_locked()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_locked boolean;
  v_admin boolean;
begin
  select s.request_submission_locked into v_locked
  from public.app_settings s
  where s.id = 'default';

  if coalesce(v_locked, true) = false then
    return new;
  end if;

  select coalesce(p.is_admin, false) into v_admin
  from public.profiles p
  where p.id = new.requester_id;

  if coalesce(v_admin, false) then
    return new;
  end if;

  raise exception 'request_submission_locked';
end;
$$;

drop trigger if exists jobs_reject_when_submission_locked on public.jobs;
create trigger jobs_reject_when_submission_locked
  before insert on public.jobs
  for each row execute function public.jobs_reject_when_submission_locked();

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
    and (
      public.is_admin_user()
      or coalesce(
        (select s.request_submission_locked from public.app_settings s where s.id = 'default'),
        true
      ) = false
    )
  );

alter table public.app_settings enable row level security;

drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to authenticated
  using (true);

drop policy if exists app_settings_admin_write on public.app_settings;
create policy app_settings_admin_write on public.app_settings
  for all to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

grant select, insert, update on public.app_settings to authenticated, service_role;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 불량회원 신고 (운영 DB 단독 반영 시 supabase/migrate-member-reports.sql 사용)
-- ---------------------------------------------------------------------------
-- 불량회원 신고 접수
-- 다시 실행해도 안전합니다. 기존 신고 행은 바꾸지 않습니다.

create table if not exists public.member_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  business_number text not null,
  company_name text not null,
  reason text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id) on delete set null,
  constraint member_reports_status check (status in ('pending', 'reviewing', 'resolved')),
  constraint member_reports_biz check (business_number ~ '^[0-9]{10}$'),
  constraint member_reports_company check (char_length(company_name) between 2 and 80),
  constraint member_reports_reason check (char_length(reason) between 10 and 2000)
);

create index if not exists member_reports_status_idx
  on public.member_reports (status, created_at desc);

create index if not exists member_reports_reporter_idx
  on public.member_reports (reporter_id, created_at desc);

drop trigger if exists member_reports_touch on public.member_reports;
create trigger member_reports_touch
  before update on public.member_reports
  for each row execute function public.touch_updated_at();

alter table public.member_reports enable row level security;

drop policy if exists member_reports_select on public.member_reports;
create policy member_reports_select on public.member_reports
  for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin_user());

drop policy if exists member_reports_insert on public.member_reports;
create policy member_reports_insert on public.member_reports
  for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'pending');

drop policy if exists member_reports_update on public.member_reports;
create policy member_reports_update on public.member_reports
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

grant select, insert, update on public.member_reports to authenticated, service_role;

notify pgrst, 'reload schema';

-- admin_withdraw_member_legacy_compat
-- 일반탈퇴는 거절 회원, 사업자번호가 없는 회원, 국세청 확인 기록이 없는 기존 가입 회원도 처리합니다.
-- 일반탈퇴는 차단 목록에 사업자번호를 남기지 않습니다.
create or replace function public.admin_withdraw_member(
  p_profile_id uuid,
  p_mode text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles%rowtype;
  v_placeholder_phone text;
  v_try integer := 0;
  v_company_tombstone text;
  v_contact_tombstone text;
  v_open_deleted integer := 0;
  v_biz text;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 200), '');
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_mode not in ('normal', 'permanent') then
    return jsonb_build_object('ok', false, 'code', 'bad_mode');
  end if;
  if p_profile_id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;

  select * into v_target from public.profiles where id = p_profile_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_target.is_admin then
    return jsonb_build_object('ok', false, 'code', 'admin_target');
  end if;
  if v_target.withdrawn_at is not null or v_target.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'already_withdrawn');
  end if;

  -- 일반탈퇴는 가입 상태(거절 포함), 사업자번호 유무, 국세청 확인 기록과 관계없이 처리합니다.
  -- 사업자번호가 없거나 형식이 달라도 번호를 비우고, 차단 목록에는 넣지 않습니다.
  loop
    v_try := v_try + 1;
    v_placeholder_phone := '010' || lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    exit when not exists (
      select 1 from public.profiles where phone = v_placeholder_phone and id <> p_profile_id
    );
    if v_try > 30 then
      return jsonb_build_object('ok', false, 'code', 'phone_unavailable');
    end if;
  end loop;

  v_biz := nullif(regexp_replace(coalesce(v_target.business_number, ''), '[^0-9]', '', 'g'), '');
  if p_mode = 'permanent' then
    if v_biz is null or v_biz !~ '^[0-9]{10}$' then
      return jsonb_build_object('ok', false, 'code', 'no_business_number');
    end if;
    insert into public.blocked_business_numbers (
      business_number, profile_id, company_name, blocked_by, reason
    ) values (
      v_biz, p_profile_id, v_target.company_name, v_uid, v_reason
    )
    on conflict (business_number) do update
    set profile_id = excluded.profile_id,
        company_name = excluded.company_name,
        blocked_by = excluded.blocked_by,
        blocked_at = now(),
        reason = excluded.reason;
  end if;

  delete from public.job_applications where applicant_id = p_profile_id and status = 'pending';
  delete from public.job_applications
  where job_id in (
    select id from public.jobs
    where requester_id = p_profile_id and status = 'open' and completed_at is null
  );
  with del_open as (
    delete from public.jobs
    where requester_id = p_profile_id and status = 'open' and completed_at is null
    returning id
  )
  select count(*) into v_open_deleted from del_open;

  delete from public.profile_regions where profile_id = p_profile_id;

  begin
    update public.ad_slides set active = false where owner_id = p_profile_id;
    update public.ad_permissions set enabled = false where profile_id = p_profile_id;
  exception when undefined_table then null;
  end;

  begin
    delete from public.push_subscriptions where profile_id = p_profile_id;
  exception when undefined_table then null;
  end;

  if v_target.points > 0 then
    insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
    values (p_profile_id, null, -v_target.points, 0, 'admin_account_withdrawal');
  end if;

  v_company_tombstone := case
    when v_target.member_type = 'freelancer' then '프리랜서'
    else left(coalesce(nullif(regexp_replace(coalesce(v_target.company_name, ''), '\s*\(탈퇴회원\)$', ''), ''), '회원'), 70) || ' (탈퇴회원)'
  end;
  v_contact_tombstone := left(coalesce(nullif(regexp_replace(coalesce(v_target.contact_name, ''), '\s*\(탈퇴회원\)$', ''), ''), '회원'), 30) || ' (탈퇴회원)';

  update public.profiles
  set status = 'rejected',
      activity_purpose = 'request',
      is_admin = false,
      points = 0,
      id_photo_path = null,
      business_number = null,
      company_phone = null,
      postcode = null,
      company_address = null,
      company_address_detail = null,
      base_location = '탈퇴회원',
      company_name = v_company_tombstone,
      contact_name = v_contact_tombstone,
      phone = v_placeholder_phone,
      withdrawn_at = now(),
      withdraw_reason = coalesce(v_reason, case when p_mode = 'permanent' then 'admin_permanent' else 'admin_normal' end)
  where id = p_profile_id;

  return jsonb_build_object(
    'ok', true,
    'code', 'withdrawn',
    'mode', p_mode,
    'deleted_open_jobs', v_open_deleted,
    'old_photo_path', v_target.id_photo_path
  );
end;
$$;

revoke all on function public.admin_withdraw_member(uuid, text, text) from public;
grant execute on function public.admin_withdraw_member(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';

-- POS 소식 (홈 헤더와 배너 사이 5줄 슬라이더)
-- 다시 실행해도 안전합니다. 기존 소식 행은 바꾸지 않습니다.

create table if not exists public.pos_news (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  tag text,
  link_url text,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pos_news_title_len check (char_length(title) between 1 and 80),
  constraint pos_news_tag_len check (tag is null or char_length(tag) between 1 and 20),
  constraint pos_news_link check (
    link_url is null
    or (char_length(link_url) between 8 and 500 and link_url ~ '^https?://')
  ),
  constraint pos_news_sort check (sort_order between 0 and 9999)
);

create index if not exists pos_news_live_idx
  on public.pos_news (active, sort_order, created_at);

drop trigger if exists pos_news_touch on public.pos_news;
create trigger pos_news_touch
  before update on public.pos_news
  for each row execute function public.touch_updated_at();

alter table public.pos_news enable row level security;

drop policy if exists pos_news_select on public.pos_news;
create policy pos_news_select on public.pos_news
  for select to authenticated
  using (active or public.is_admin_user());

drop policy if exists pos_news_insert on public.pos_news;
create policy pos_news_insert on public.pos_news
  for insert to authenticated
  with check (public.is_admin_user());

drop policy if exists pos_news_update on public.pos_news;
create policy pos_news_update on public.pos_news
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists pos_news_delete on public.pos_news;
create policy pos_news_delete on public.pos_news
  for delete to authenticated
  using (public.is_admin_user());

grant select, insert, update, delete on public.pos_news to authenticated;
grant all on public.pos_news to service_role;

notify pgrst, 'reload schema';


-- business_crew
-- 직급, 활성 사업자번호 1계정, 연대(크루) 가입

alter table public.profiles
  add column if not exists job_title text;

do $$ begin
  alter table public.profiles
    add constraint profiles_job_title_len
    check (job_title is null or char_length(job_title) between 1 and 30);
exception when duplicate_object then null;
end $$;

create unique index if not exists profiles_active_business_number_uidx
  on public.profiles (business_number)
  where business_number is not null and withdrawn_at is null;

create table if not exists public.business_crew_members (
  id uuid primary key default gen_random_uuid(),
  business_number text not null,
  owner_profile_id uuid not null references public.profiles (id) on delete cascade,
  member_profile_id uuid not null references public.profiles (id) on delete cascade,
  job_title text not null,
  status text not null default 'pending',
  liability_agreed boolean not null default false,
  liability_statement text,
  liability_agreed_at timestamptz,
  liability_agreed_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_crew_members_biz check (business_number ~ '^[0-9]{10}$'),
  constraint business_crew_members_title check (char_length(job_title) between 1 and 30),
  constraint business_crew_members_status check (status in ('pending', 'approved', 'removed')),
  constraint business_crew_members_not_self check (owner_profile_id <> member_profile_id),
  constraint business_crew_members_member_uidx unique (member_profile_id)
);

create index if not exists business_crew_members_owner_idx
  on public.business_crew_members (owner_profile_id, status);

alter table public.business_crew_members enable row level security;

drop policy if exists business_crew_members_select on public.business_crew_members;
create policy business_crew_members_select on public.business_crew_members
  for select to authenticated
  using (
    owner_profile_id = auth.uid()
    or member_profile_id = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.is_admin = true
    )
  );

revoke all on public.business_crew_members from anon, authenticated;
grant select on public.business_crew_members to authenticated;
grant all on public.business_crew_members to service_role;

create or replace function public.release_crew_when_owner_business_cleared()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.business_number is not null
     and old.business_number is distinct from new.business_number then
    update public.business_crew_members
    set status = 'removed',
        updated_at = now()
    where owner_profile_id = new.id
      and status in ('pending', 'approved');
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_release_crew_on_business_clear on public.profiles;
create trigger profiles_release_crew_on_business_clear
  after update of business_number on public.profiles
  for each row execute function public.release_crew_when_owner_business_cleared();


-- push_reminders_and_matching_hardening
-- 작업완료 미입력 2시간 간격 독촉 푸시, 작업완료 24시간 경과 후 별점 채점 독촉 푸시, 매칭 확정 미선정자 반환

alter table public.jobs
  add column if not exists rating_reminder_sent_at timestamptz,
  add column if not exists completion_reminder_sent_at timestamptz,
  add column if not exists completion_reminder_count integer not null default 0;

create index if not exists jobs_rating_reminder_pending_idx
  on public.jobs (completed_at)
  where completed_at is not null and rating_reminder_sent_at is null;

create index if not exists jobs_completion_reminder_pending_idx
  on public.jobs (status, matched_at, visit_at)
  where status = 'matched' and completed_at is null;

create or replace function public.kst_rating_open_at(p_completed_at timestamptz)
returns timestamptz
language sql
immutable
as $$
  select least(
    ((((p_completed_at at time zone 'Asia/Seoul')::date + 1) + time '12:00:00') at time zone 'Asia/Seoul'),
    p_completed_at + interval '24 hours'
  );
$$;

grant execute on function public.kst_rating_open_at(timestamptz) to anon, authenticated, service_role;

drop function if exists public.claim_completion_reminders(integer, integer, integer);

create or replace function public.claim_completion_reminders(
  p_first_delay_hours integer default 1,
  p_repeat_interval_hours integer default 2,
  p_limit integer default 200,
  p_max_age_days integer default 14
)
returns table (
  job_id uuid,
  worker_id uuid,
  sido text,
  sigungu text,
  work_type text,
  reminder_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first_delay interval := make_interval(hours => greatest(coalesce(p_first_delay_hours, 1), 1));
  v_repeat_interval interval := make_interval(hours => greatest(coalesce(p_repeat_interval_hours, 2), 1));
  v_max_age interval := make_interval(days => greatest(coalesce(p_max_age_days, 14), 1));
  v_kst_hour integer := extract(hour from (now() at time zone 'Asia/Seoul'))::integer;
begin
  if v_kst_hour >= 21 or v_kst_hour < 9 then
    return;
  end if;

  return query
  with candidates as (
    select j.id
    from public.jobs j
    where j.status = 'matched'
      and j.completed_at is null
      and j.archived_at is null
      and j.matched_profile_id is not null
      and exists (
        select 1
        from public.profiles p
        where p.id = j.matched_profile_id
          and p.withdrawn_at is null
          and coalesce(p.base_location, '') <> '탈퇴회원'
      )
      and (
        case
          when j.visit_at > '1970-01-02T00:00:00Z'::timestamptz then j.visit_at
          else coalesce(j.matched_at, j.created_at)
        end
      ) <= now() - v_first_delay
      and (
        case
          when j.visit_at > '1970-01-02T00:00:00Z'::timestamptz then j.visit_at
          else coalesce(j.matched_at, j.created_at)
        end
      ) >= now() - v_max_age
      and (
        j.completion_reminder_sent_at is null
        or j.completion_reminder_sent_at <= now() - v_repeat_interval
      )
    order by coalesce(
      j.completion_reminder_sent_at,
      case
        when j.visit_at > '1970-01-02T00:00:00Z'::timestamptz then j.visit_at
        else coalesce(j.matched_at, j.created_at)
      end
    ) asc
    limit greatest(least(coalesce(p_limit, 200), 500), 1)
    for update of j skip locked
  ),
  claimed as (
    update public.jobs j
    set completion_reminder_sent_at = now(),
        completion_reminder_count = coalesce(j.completion_reminder_count, 0) + 1
    from candidates c
    where j.id = c.id
      and j.status = 'matched'
      and j.completed_at is null
      and j.matched_profile_id is not null
      and (
        j.completion_reminder_sent_at is null
        or j.completion_reminder_sent_at <= now() - v_repeat_interval
      )
    returning j.id, j.matched_profile_id, j.sido, j.sigungu, j.work_type, j.completion_reminder_count
  )
  select c.id,
         c.matched_profile_id,
         c.sido::text,
         c.sigungu::text,
         c.work_type::text,
         c.completion_reminder_count
  from claimed c;
end;
$$;

revoke all on function public.claim_completion_reminders(integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_completion_reminders(integer, integer, integer, integer) to service_role;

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


-- ---------------------------------------------------------------------------
-- direct_trade (회원 간 물건 직거래 장터)
-- ---------------------------------------------------------------------------

create or replace function public.is_approved_member(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_uid is null then false
    else exists (
      select 1
      from public.profiles p
      where p.id = p_uid
        and p.withdrawn_at is null
        and p.suspended_at is null
        and (p.status = 'approved' or p.is_admin = true)
    )
  end;
$$;

grant execute on function public.is_approved_member(uuid) to anon, authenticated, service_role;

create table if not exists public.direct_trade_posts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles (id) on delete cascade,
  seller_label text not null default '',
  title text not null,
  category text not null,
  item_condition text not null default '중',
  is_free boolean not null default false,
  price integer not null default 0,
  sido text not null,
  sigungu text not null default '전체',
  trade_method text not null default '직거래',
  trade_methods text[] not null default '{}'::text[],
  description text not null,
  image_urls text[] not null default '{}'::text[],
  status text not null default 'selling',
  completed_at timestamptz,
  buyer_id uuid references public.profiles (id) on delete set null,
  rating_reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint direct_trade_posts_title_len check (char_length(title) between 2 and 100),
  constraint direct_trade_posts_seller_label_len check (char_length(seller_label) <= 80),
  constraint direct_trade_posts_category_valid check (
    category in ('POS', '키오스크', '카드단말기', '프린터', '소모품', '기타')
  ),
  constraint direct_trade_posts_condition_valid check (
    item_condition in ('상', '중', '하')
  ),
  constraint direct_trade_posts_price_valid check (
    price >= 0
    and price <= 100000000
    and ((is_free = true and price = 0) or (is_free = false and price > 0))
  ),
  constraint direct_trade_posts_sido_len check (char_length(sido) between 2 and 30),
  constraint direct_trade_posts_sigungu_len check (char_length(sigungu) between 1 and 40),
  constraint direct_trade_posts_method_valid check (
    trade_method in ('직거래', '택배 가능')
  ),
  constraint direct_trade_posts_desc_len check (char_length(description) between 2 and 3000),
  constraint direct_trade_posts_images_max check (
    coalesce(array_length(image_urls, 1), 0) <= 4
  ),
  constraint direct_trade_posts_status_valid check (
    status in ('selling', 'sold')
  )
);

alter table public.direct_trade_posts
  add column if not exists completed_at timestamptz;

alter table public.direct_trade_posts
  add column if not exists buyer_id uuid references public.profiles (id) on delete set null;

alter table public.direct_trade_posts
  add column if not exists rating_reminder_sent_at timestamptz;

alter table public.direct_trade_posts
  add column if not exists trade_methods text[] not null default '{}'::text[];

alter table public.direct_trade_posts
  drop constraint if exists direct_trade_posts_trade_methods_valid;

alter table public.direct_trade_posts
  add constraint direct_trade_posts_trade_methods_valid check (
    trade_methods <@ array[
      '대면 직거래',
      '택배 착불',
      '안전결제(에스크로) 가능',
      '선입금 택배'
    ]::text[]
    and coalesce(array_length(trade_methods, 1), 0) <= 4
  );

create index if not exists direct_trade_posts_created_idx
  on public.direct_trade_posts (created_at desc);

create index if not exists direct_trade_posts_status_created_idx
  on public.direct_trade_posts (status, created_at desc);

create index if not exists direct_trade_posts_region_idx
  on public.direct_trade_posts (sido, sigungu, created_at desc);

create index if not exists direct_trade_posts_seller_idx
  on public.direct_trade_posts (seller_id, created_at desc);

create index if not exists direct_trade_posts_sold_completed_idx
  on public.direct_trade_posts (completed_at asc)
  where status = 'sold' and completed_at is not null;

create index if not exists direct_trade_posts_buyer_idx
  on public.direct_trade_posts (buyer_id)
  where buyer_id is not null;

create index if not exists direct_trade_posts_sold_rating_reminder_idx
  on public.direct_trade_posts (completed_at asc)
  where status = 'sold' and rating_reminder_sent_at is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'direct_trade_posts_buyer_not_seller'
      and conrelid = 'public.direct_trade_posts'::regclass
  ) then
    alter table public.direct_trade_posts
      add constraint direct_trade_posts_buyer_not_seller
      check (buyer_id is null or buyer_id <> seller_id);
  end if;
end $$;

create or replace function public.sync_direct_trade_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'sold' then
    if tg_op = 'INSERT' or old.status is distinct from 'sold' or new.completed_at is null then
      new.completed_at := coalesce(new.completed_at, now());
    end if;
  else
    new.completed_at := null;
    new.rating_reminder_sent_at := null;
    new.buyer_id := null;
  end if;
  return new;
end;
$$;

drop trigger if exists direct_trade_posts_sync_completed on public.direct_trade_posts;
create trigger direct_trade_posts_sync_completed
  before insert or update on public.direct_trade_posts
  for each row execute function public.sync_direct_trade_completed_at();

drop trigger if exists direct_trade_posts_touch on public.direct_trade_posts;
create trigger direct_trade_posts_touch
  before update on public.direct_trade_posts
  for each row execute function public.touch_updated_at();

create table if not exists public.direct_trade_inquiries (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.direct_trade_posts (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  buyer_label text not null default '',
  message text not null,
  offer_price integer,
  created_at timestamptz not null default now(),
  constraint direct_trade_inquiries_buyer_label_len check (char_length(buyer_label) <= 80),
  constraint direct_trade_inquiries_message_len check (char_length(message) between 2 and 500),
  constraint direct_trade_inquiries_offer_price_valid check (
    offer_price is null or (offer_price >= 0 and offer_price <= 100000000)
  )
);

create index if not exists direct_trade_inquiries_post_idx
  on public.direct_trade_inquiries (post_id, created_at desc);

create index if not exists direct_trade_inquiries_buyer_idx
  on public.direct_trade_inquiries (buyer_id, created_at desc);

alter table public.direct_trade_posts enable row level security;
alter table public.direct_trade_inquiries enable row level security;

create or replace function public.is_direct_trade_seller_visible(p_seller_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_seller_id
      and p.withdrawn_at is null
      and p.suspended_at is null
      and (p.status = 'approved' or p.is_admin = true)
  );
$$;

grant execute on function public.is_direct_trade_seller_visible(uuid) to anon, authenticated, service_role;

drop policy if exists direct_trade_posts_select on public.direct_trade_posts;
create policy direct_trade_posts_select on public.direct_trade_posts
  for select to anon, authenticated
  using (
    public.is_admin_user()
    or public.is_direct_trade_seller_visible(seller_id)
  );

drop policy if exists direct_trade_posts_insert on public.direct_trade_posts;
create policy direct_trade_posts_insert on public.direct_trade_posts
  for insert to authenticated
  with check (
    seller_id = auth.uid()
    and public.is_approved_member(auth.uid())
  );

drop policy if exists direct_trade_posts_update on public.direct_trade_posts;
create policy direct_trade_posts_update on public.direct_trade_posts
  for update to authenticated
  using (
    public.is_admin_user()
    or (seller_id = auth.uid() and public.is_approved_member(auth.uid()))
  )
  with check (
    public.is_admin_user()
    or (seller_id = auth.uid() and public.is_approved_member(auth.uid()))
  );

drop policy if exists direct_trade_posts_delete on public.direct_trade_posts;
create policy direct_trade_posts_delete on public.direct_trade_posts
  for delete to authenticated
  using (
    public.is_admin_user()
    or seller_id = auth.uid()
  );

drop policy if exists direct_trade_inquiries_select on public.direct_trade_inquiries;
create policy direct_trade_inquiries_select on public.direct_trade_inquiries
  for select to authenticated
  using (
    buyer_id = auth.uid()
    or public.is_admin_user()
    or exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id and p.seller_id = auth.uid()
    )
  );

drop policy if exists direct_trade_inquiries_insert on public.direct_trade_inquiries;
create policy direct_trade_inquiries_insert on public.direct_trade_inquiries
  for insert to authenticated
  with check (
    buyer_id = auth.uid()
    and public.is_approved_member(auth.uid())
    and exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id
        and p.seller_id <> auth.uid()
        and p.status <> 'sold'
    )
  );

drop policy if exists direct_trade_inquiries_delete on public.direct_trade_inquiries;
create policy direct_trade_inquiries_delete on public.direct_trade_inquiries
  for delete to authenticated
  using (
    buyer_id = auth.uid()
    or public.is_admin_user()
    or exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id and p.seller_id = auth.uid()
    )
  );

grant select on public.direct_trade_posts to anon, authenticated, service_role;
grant insert, update, delete on public.direct_trade_posts to authenticated, service_role;
grant select, insert, delete on public.direct_trade_inquiries to authenticated, service_role;
grant all on public.direct_trade_posts to service_role;
grant all on public.direct_trade_inquiries to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'direct-trade-media',
  'direct-trade-media',
  true,
  1048576,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists direct_trade_media_public_read on storage.objects;
create policy direct_trade_media_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'direct-trade-media');

drop policy if exists direct_trade_media_auth_insert on storage.objects;
create policy direct_trade_media_auth_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'direct-trade-media'
    and (
      public.is_admin_user()
      or (
        public.is_approved_member(auth.uid())
        and (storage.foldername(name))[1] = 'posts'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists direct_trade_media_auth_update on storage.objects;
create policy direct_trade_media_auth_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'direct-trade-media'
    and (
      public.is_admin_user()
      or (
        public.is_approved_member(auth.uid())
        and (storage.foldername(name))[1] = 'posts'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists direct_trade_media_auth_delete on storage.objects;
create policy direct_trade_media_auth_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'direct-trade-media'
    and (
      public.is_admin_user()
      or (
        (storage.foldername(name))[1] = 'posts'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 건의·제안 및 관리자 쪽지 (public.admin_messages)
-- ---------------------------------------------------------------------------

create table if not exists public.admin_messages (
  id uuid primary key default gen_random_uuid(),
  member_profile_id uuid not null references public.profiles (id) on delete cascade,
  sender_profile_id uuid not null references public.profiles (id) on delete cascade,
  sender_role text not null,
  category text not null,
  title text not null,
  body text not null,
  parent_id uuid references public.admin_messages (id) on delete set null,
  broadcast_batch_id uuid,
  read_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  constraint admin_messages_sender_role_valid check (
    sender_role in ('member', 'admin')
  ),
  constraint admin_messages_category_valid check (
    category in ('건의사항', '제안사항', '이용문의', '관리자안내', '전체공지', '기타')
  ),
  constraint admin_messages_member_sender_match check (
    (
      sender_role = 'member'
      and sender_profile_id = member_profile_id
      and broadcast_batch_id is null
      and category in ('건의사항', '제안사항', '이용문의', '기타')
    )
    or (
      sender_role = 'admin'
    )
  ),
  constraint admin_messages_title_len check (
    char_length(btrim(title)) between 2 and 100
  ),
  constraint admin_messages_body_len check (
    char_length(btrim(body)) between 2 and 2000
  )
);

create index if not exists admin_messages_member_created_idx
  on public.admin_messages (member_profile_id, created_at desc);

create index if not exists admin_messages_role_created_idx
  on public.admin_messages (sender_role, created_at desc);

create index if not exists admin_messages_unread_idx
  on public.admin_messages (member_profile_id, sender_role)
  where read_at is null;

create index if not exists admin_messages_parent_idx
  on public.admin_messages (parent_id)
  where parent_id is not null;

create index if not exists admin_messages_broadcast_batch_idx
  on public.admin_messages (broadcast_batch_id, created_at desc)
  where broadcast_batch_id is not null;

create or replace function public.mark_admin_message_read(p_message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_admin_user();
  v_updated integer := 0;
begin
  if v_uid is null then
    return false;
  end if;

  if v_is_admin then
    update public.admin_messages
    set read_at = coalesce(read_at, now())
    where id = p_message_id
      and sender_role = 'member'
      and read_at is null;
    get diagnostics v_updated = row_count;
    return v_updated > 0;
  else
    update public.admin_messages
    set read_at = coalesce(read_at, now())
    where id = p_message_id
      and member_profile_id = v_uid
      and sender_role = 'admin'
      and read_at is null;
    get diagnostics v_updated = row_count;
    return v_updated > 0;
  end if;
end;
$$;

grant execute on function public.mark_admin_message_read(uuid) to authenticated, service_role;

alter table public.admin_messages enable row level security;

drop policy if exists admin_messages_select on public.admin_messages;
create policy admin_messages_select on public.admin_messages
  for select to authenticated
  using (
    public.is_admin_user()
    or member_profile_id = auth.uid()
  );

drop policy if exists admin_messages_insert on public.admin_messages;
create policy admin_messages_insert on public.admin_messages
  for insert to authenticated
  with check (
    (
      public.is_admin_user()
      and sender_role = 'admin'
      and sender_profile_id = auth.uid()
    )
    or (
      not public.is_admin_user()
      and sender_role = 'member'
      and member_profile_id = auth.uid()
      and sender_profile_id = auth.uid()
      and broadcast_batch_id is null
      and category in ('건의사항', '제안사항', '이용문의', '기타')
      and exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.withdrawn_at is null
      )
    )
  );

drop policy if exists admin_messages_update on public.admin_messages;
create policy admin_messages_update on public.admin_messages
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists admin_messages_delete on public.admin_messages;
create policy admin_messages_delete on public.admin_messages
  for delete to authenticated
  using (public.is_admin_user());

grant select, insert, update, delete on public.admin_messages to authenticated;
grant all on public.admin_messages to service_role;

-- ---------------------------------------------------------------------------
-- member_suspension_history (관리자 전용 이용정지 비공개 이력)
-- ---------------------------------------------------------------------------

create table if not exists public.member_suspension_history (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  phone text not null,
  business_number text,
  reason text not null,
  suspended_by uuid references public.profiles (id) on delete set null,
  suspended_at timestamptz not null default now(),
  unsuspended_at timestamptz,
  unsuspended_by uuid references public.profiles (id) on delete set null,
  constraint member_suspension_history_phone_len check (char_length(phone) between 8 and 20),
  constraint member_suspension_history_business_len check (
    business_number is null or business_number ~ '^[0-9]{10}$'
  ),
  constraint member_suspension_history_reason_len check (char_length(reason) between 2 and 500)
);

create index if not exists member_suspension_history_phone_idx
  on public.member_suspension_history (phone, suspended_at desc);

create index if not exists member_suspension_history_business_idx
  on public.member_suspension_history (business_number)
  where business_number is not null;

create index if not exists member_suspension_history_profile_idx
  on public.member_suspension_history (profile_id, suspended_at desc);

alter table public.member_suspension_history enable row level security;

drop policy if exists member_suspension_history_select on public.member_suspension_history;
create policy member_suspension_history_select on public.member_suspension_history
  for select to authenticated
  using (public.is_admin_user());

drop policy if exists member_suspension_history_insert on public.member_suspension_history;
create policy member_suspension_history_insert on public.member_suspension_history
  for insert to authenticated
  with check (public.is_admin_user());

drop policy if exists member_suspension_history_update on public.member_suspension_history;
create policy member_suspension_history_update on public.member_suspension_history
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

revoke all on public.member_suspension_history from anon, public;
grant select, insert, update on public.member_suspension_history to authenticated;
grant all on public.member_suspension_history to service_role;

-- ---------------------------------------------------------------------------
-- direct_trade_interests (직거래 구매희망 신청 — 본인·판매자·관리자만 조회)
-- ---------------------------------------------------------------------------

create table if not exists public.direct_trade_interests (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.direct_trade_posts (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  constraint direct_trade_interests_note_len check (
    note is null or char_length(note) <= 120
  ),
  constraint direct_trade_interests_post_buyer_unique unique (post_id, buyer_id)
);

create index if not exists direct_trade_interests_post_created_idx
  on public.direct_trade_interests (post_id, created_at desc);

create index if not exists direct_trade_interests_buyer_idx
  on public.direct_trade_interests (buyer_id, created_at desc);

create or replace function public.prevent_direct_trade_interest_self()
returns trigger
language plpgsql
as $$
begin
  if exists (
    select 1
    from public.direct_trade_posts p
    where p.id = new.post_id
      and p.seller_id = new.buyer_id
  ) then
    raise exception 'own post interest is not allowed';
  end if;
  return new;
end;
$$;

drop trigger if exists direct_trade_interests_prevent_self on public.direct_trade_interests;
create trigger direct_trade_interests_prevent_self
  before insert on public.direct_trade_interests
  for each row execute function public.prevent_direct_trade_interest_self();

alter table public.direct_trade_interests enable row level security;

drop policy if exists direct_trade_interests_select on public.direct_trade_interests;
create policy direct_trade_interests_select on public.direct_trade_interests
  for select to authenticated
  using (
    buyer_id = auth.uid()
    or public.is_admin_user()
    or exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id
        and p.seller_id = auth.uid()
    )
  );

drop policy if exists direct_trade_interests_insert on public.direct_trade_interests;
create policy direct_trade_interests_insert on public.direct_trade_interests
  for insert to authenticated
  with check (
    buyer_id = auth.uid()
    and public.is_approved_member(auth.uid())
    and exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id
        and p.status = 'selling'
        and p.seller_id <> auth.uid()
        and public.is_direct_trade_seller_visible(p.seller_id)
    )
  );

drop policy if exists direct_trade_interests_delete on public.direct_trade_interests;
create policy direct_trade_interests_delete on public.direct_trade_interests
  for delete to authenticated
  using (
    buyer_id = auth.uid()
    or public.is_admin_user()
  );

revoke all on public.direct_trade_interests from anon, public;
grant select, insert, delete on public.direct_trade_interests to authenticated;
grant all on public.direct_trade_interests to service_role;

-- ---------------------------------------------------------------------------
-- direct_trade_ratings (직거래 전용 평점 — 게시글 삭제 후에도 영구 보존)
-- ---------------------------------------------------------------------------

create table if not exists public.direct_trade_ratings (
  id uuid primary key default gen_random_uuid(),
  post_id uuid unique references public.direct_trade_posts (id) on delete set null,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  score smallint not null,
  comment text,
  is_auto_rated boolean not null default false,
  post_title_snapshot text,
  created_at timestamptz not null default now(),
  constraint direct_trade_ratings_score_range check (score between 1 and 10),
  constraint direct_trade_ratings_buyer_not_seller check (buyer_id <> seller_id),
  constraint direct_trade_ratings_comment_len check (
    comment is null or char_length(comment) <= 80
  ),
  constraint direct_trade_ratings_title_snapshot_len check (
    post_title_snapshot is null or char_length(post_title_snapshot) <= 100
  )
);

create index if not exists direct_trade_ratings_seller_idx
  on public.direct_trade_ratings (seller_id, created_at desc);

create index if not exists direct_trade_ratings_buyer_idx
  on public.direct_trade_ratings (buyer_id, created_at desc);

alter table public.direct_trade_ratings enable row level security;

drop policy if exists direct_trade_ratings_select on public.direct_trade_ratings;
create policy direct_trade_ratings_select on public.direct_trade_ratings
  for select to authenticated
  using (
    public.is_admin_user()
    or public.is_approved_member()
  );

drop policy if exists direct_trade_ratings_insert on public.direct_trade_ratings;
create policy direct_trade_ratings_insert on public.direct_trade_ratings
  for insert to authenticated
  with check (
    public.is_approved_member()
    and auth.uid() = buyer_id
    and buyer_id <> seller_id
    and exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id
        and p.status = 'sold'
        and p.buyer_id = auth.uid()
        and p.seller_id = direct_trade_ratings.seller_id
    )
  );

drop policy if exists direct_trade_ratings_update on public.direct_trade_ratings;
create policy direct_trade_ratings_update on public.direct_trade_ratings
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists direct_trade_ratings_delete on public.direct_trade_ratings;
create policy direct_trade_ratings_delete on public.direct_trade_ratings
  for delete to authenticated
  using (public.is_admin_user());

revoke all on public.direct_trade_ratings from anon, public;
grant select, insert, update, delete on public.direct_trade_ratings to authenticated;
grant all on public.direct_trade_ratings to service_role;


-- 누오서포트(NUO Support) 회원가입 사업자·주소 개편 / 증명사진·업체로고 구분 / 마켓 5대 카테고리 마이그레이션
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- ---------------------------------------------------------------------------
-- 1. profiles 확장 컬럼 추가
--    - business_number: 사업자번호 10자리 숫자 (프리랜서는 NULL)
--    - company_phone: 업체 전화번호
--    - postcode, company_address, company_address_detail: 우편번호·기본주소·세부주소지
--    - id_photo_kind: 'id_photo'(증명사진) | 'company_logo'(업체 로고 대체, 업체 관계자만 허용)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists business_number text,
  add column if not exists company_phone text,
  add column if not exists postcode text,
  add column if not exists company_address text,
  add column if not exists company_address_detail text,
  add column if not exists id_photo_kind text not null default 'id_photo';

do $$ begin
  alter table public.profiles
    add constraint profiles_business_number_format
    check (business_number is null or business_number ~ '^[0-9]{10}$');
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_company_phone_len
    check (company_phone is null or char_length(company_phone) between 8 and 20);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_postcode_len
    check (postcode is null or char_length(postcode) <= 10);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_company_address_len
    check (company_address is null or char_length(company_address) between 2 and 160);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_company_address_detail_len
    check (company_address_detail is null or char_length(company_address_detail) <= 120);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles
    add constraint profiles_id_photo_kind_valid
    check (id_photo_kind in ('id_photo', 'company_logo'));
exception when duplicate_object then null;
end $$;

-- 프리랜서는 업체 로고 대체 불가 (반드시 증명사진 'id_photo'만 허용)
do $$ begin
  alter table public.profiles
    add constraint profiles_freelancer_id_photo_only
    check (member_type <> 'freelancer' or id_photo_kind = 'id_photo');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 2. 신규 가입 트리거(handle_new_user) 업데이트
--    raw_user_meta_data의 사업자번호·업체전화·업체주소지·세부주소지·사진유형을 반영합니다.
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
    id,
    member_type,
    activity_purpose,
    points,
    id_photo_kind,
    company_name,
    business_number,
    contact_name,
    phone,
    company_phone,
    postcode,
    company_address,
    company_address_detail,
    base_location,
    status,
    is_admin
  ) values (
    new.id,
    v_type,
    v_purpose,
    1000,
    v_photo_kind,
    v_company,
    v_biz,
    v_name,
    v_phone,
    v_company_phone,
    v_postcode,
    v_addr,
    v_addr_detail,
    v_base,
    'pending',
    false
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

-- ---------------------------------------------------------------------------
-- 3. ad_slides 마켓 5대 카테고리 컬럼 추가
--    카테고리: POS 및 주변기기, 소모품, 대행.서비스, 업무제휴, 기타
-- ---------------------------------------------------------------------------

do $$ begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'ad_slides'
  ) then
    alter table public.ad_slides
      add column if not exists category text not null default '기타';

    begin
      alter table public.ad_slides
        add constraint ad_slides_category_valid
        check (category in ('POS 및 주변기기', '소모품', '대행.서비스', '업무제휴', '기타'));
    exception when duplicate_object then null;
    end;

    create index if not exists ad_slides_category_active_idx
      on public.ad_slides (category, slot_order asc, updated_at desc)
      where active = true;
  end if;
end $$;

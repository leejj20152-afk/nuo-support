-- 누오서포트 내 정보 수정: 최초 가입 시 등록한 업체명·사업자번호 수정 차단
-- Supabase SQL Editor 또는 Management API로 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- update_my_profile 에서 업체명·사업자번호 인자를 제거해 본인 수정 경로로는 두 값을 바꿀 수 없게 합니다.
-- (profiles 테이블에는 본인 UPDATE RLS 정책이 없어 클라이언트 직접 수정도 불가합니다.)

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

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

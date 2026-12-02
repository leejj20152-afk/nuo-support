-- 신규 가입 초기 포인트를 1,000P로 변경합니다.
-- 컬럼 기본값만 바꿉니다. 이미 가입한 회원의 profiles.points 는 수정하지 않습니다.

alter table public.profiles
  alter column points set default 1000;

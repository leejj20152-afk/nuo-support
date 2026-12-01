-- 누오서포트 회원 활동 요일·시간대 + 의뢰서 선택 참조 항목(밴 사·포스프로그램)
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- 1) profiles.activity_days / activity_start_hour / activity_end_hour
--    - activity_days: 활동이 "시작"되는 요일 배열 (0=일 … 6=토, KST)
--    - activity_start_hour 0..23, activity_end_hour 1..24 (24 = 자정)
--    - end <= start 이면 자정을 넘기는 야간 시간대(종료는 다음 날)
--    - 값이 없거나 유효하지 않은 회원은 담당지역이 맞아도 알림톡 대상에서 제외됩니다(앱 서버 판정).
--    - 기존 회원 값은 채우지 않습니다. 회원이 '내 정보'에서 직접 설정해야 알림톡을 받습니다.
-- 2) jobs.van_company / pos_program
--    - 선택 기재 참조사항(각 50자 이내). 가맹점 세부 주소·매장명은 기존처럼 저장하지 않습니다.
--    - 목록 카드 조회 컬럼에는 포함하지 않고 의뢰 상세에서만 조회합니다.

alter table public.profiles
  add column if not exists activity_days smallint[],
  add column if not exists activity_start_hour smallint,
  add column if not exists activity_end_hour smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_activity_schedule_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_activity_schedule_check check (
        (activity_days is null or (
          cardinality(activity_days) between 1 and 7
          and activity_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
        ))
        and (activity_start_hour is null or activity_start_hour between 0 and 23)
        and (activity_end_hour is null or activity_end_hour between 1 and 24)
        and (
          activity_start_hour is null
          or activity_end_hour is null
          or activity_start_hour <> activity_end_hour
        )
      );
  end if;
end;
$$;

comment on column public.profiles.activity_days is '알림톡 수신 활동 요일(시작 요일 기준, 0=일..6=토, KST)';
comment on column public.profiles.activity_start_hour is '활동 시작 시각(0..23, KST)';
comment on column public.profiles.activity_end_hour is '활동 종료 시각(1..24, KST, 시작 이하이면 익일)';

alter table public.jobs
  add column if not exists van_company text,
  add column if not exists pos_program text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'jobs_reference_fields_length_check'
      and conrelid = 'public.jobs'::regclass
  ) then
    alter table public.jobs
      add constraint jobs_reference_fields_length_check check (
        (van_company is null or char_length(van_company) <= 50)
        and (pos_program is null or char_length(pos_program) <= 50)
      );
  end if;
end;
$$;

comment on column public.jobs.van_company is '의뢰서 선택 참조: 밴 사 (목록 카드 비노출, 상세 전용)';
comment on column public.jobs.pos_program is '의뢰서 선택 참조: 포스프로그램 (목록 카드 비노출, 상세 전용)';

notify pgrst, 'reload schema';

-- 누오서포트(NUO Support) 직거래 상태 2단계 단순화 마이그레이션
-- 예약중(reserved)을 제거하고 판매중(selling) / 거래완료(sold)만 허용합니다.
-- Supabase SQL Editor에서 이 파일 전체를 1회 실행합니다. 다시 실행해도 안전(idempotent)합니다.
-- completed_at 컬럼이 아직 없는 환경에서도 동작합니다.

-- 1) 기존 예약중 레코드는 판매중으로 안전하게 되돌립니다.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'direct_trade_posts'
      and column_name = 'completed_at'
  ) then
    update public.direct_trade_posts
    set
      status = 'selling',
      completed_at = null,
      updated_at = now()
    where status = 'reserved';
  else
    update public.direct_trade_posts
    set
      status = 'selling',
      updated_at = now()
    where status = 'reserved';
  end if;
end;
$$;

-- 2) 상태 CHECK 제약을 2단계로 갱신합니다.
alter table public.direct_trade_posts
  drop constraint if exists direct_trade_posts_status_valid;

alter table public.direct_trade_posts
  add constraint direct_trade_posts_status_valid check (
    status in ('selling', 'sold')
  );

notify pgrst, 'reload schema';

-- 검증 쿼리 (실행 후 확인용)
-- select status, count(*)::int as count
-- from public.direct_trade_posts
-- group by status
-- order by status;
--
-- select conname, pg_get_constraintdef(oid) as definition
-- from pg_constraint
-- where conrelid = 'public.direct_trade_posts'::regclass
--   and conname = 'direct_trade_posts_status_valid';

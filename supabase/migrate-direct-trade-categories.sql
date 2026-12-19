-- 누오서포트(NUO Support) 직거래 장터 카테고리 6종 개편 마이그레이션
-- (POS, 키오스크, 카드단말기, 프린터, 소모품, 기타)
-- Supabase SQL Editor에서 1회 실행합니다. 다시 실행해도 안전(idempotent)합니다.

alter table public.direct_trade_posts
  drop constraint if exists direct_trade_posts_category_valid;

update public.direct_trade_posts
set category = case category
  when '단말기' then '카드단말기'
  when '프린터·스캐너' then '프린터'
  when '케이블·부품' then '소모품'
  when 'POS' then 'POS'
  when '키오스크' then '키오스크'
  when '카드단말기' then '카드단말기'
  when '프린터' then '프린터'
  when '소모품' then '소모품'
  else '기타'
end
where category not in ('POS', '키오스크', '카드단말기', '프린터', '소모품', '기타');

alter table public.direct_trade_posts
  add constraint direct_trade_posts_category_valid check (
    category in ('POS', '키오스크', '카드단말기', '프린터', '소모품', '기타')
  );

-- 작성자 본인(승인 회원) 또는 관리자만 수정 가능하도록 UPDATE RLS 정책 보강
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

-- 기존 직거래 회원 간 앱 내 문의·가격제안(direct_trade_inquiries) 기능 비활성화:
-- 판매자 연락은 외부 전화·문자만 유지하고 회원 간 앱 내 소통 경로를 차단합니다.
do $$
begin
  if to_regclass('public.direct_trade_inquiries') is not null then
    alter table public.direct_trade_inquiries enable row level security;
    drop policy if exists direct_trade_inquiries_select on public.direct_trade_inquiries;
    drop policy if exists direct_trade_inquiries_insert on public.direct_trade_inquiries;
    drop policy if exists direct_trade_inquiries_delete on public.direct_trade_inquiries;
    revoke all on public.direct_trade_inquiries from anon, authenticated;
  end if;
end;
$$;

notify pgrst, 'reload schema';

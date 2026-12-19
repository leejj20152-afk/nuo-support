-- 누오서포트(NUO Support) 직거래 안전장치 · 거래주의 업체 마이그레이션
-- Supabase SQL Editor에서 이 파일 전체를 1회 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- ---------------------------------------------------------------------------
-- 1. 승인 회원 판별 보조 함수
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
        and (p.status = 'approved' or p.is_admin = true)
    )
  end;
$$;

grant execute on function public.is_approved_member(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. 직거래 게시글: 거래 방식 복수 선택 컬럼
-- ---------------------------------------------------------------------------

alter table public.direct_trade_posts
  add column if not exists completed_at timestamptz;

alter table public.direct_trade_posts
  add column if not exists trade_methods text[] not null default '{}'::text[];

update public.direct_trade_posts
set trade_methods = case
  when trade_method = '택배 가능' then array['대면 직거래', '택배 착불']::text[]
  else array['대면 직거래']::text[]
end
where coalesce(array_length(trade_methods, 1), 0) = 0;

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

-- ---------------------------------------------------------------------------
-- 3. 거래주의(블랙리스트) 업체 테이블
-- ---------------------------------------------------------------------------

create table if not exists public.direct_trade_blacklist (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  company_name text not null,
  person_name text not null default '',
  region text not null default '',
  phone text not null default '',
  mask_phone boolean not null default true,
  incident_date date,
  reason text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint direct_trade_blacklist_company_len check (char_length(company_name) between 1 and 80),
  constraint direct_trade_blacklist_person_len check (char_length(person_name) <= 40),
  constraint direct_trade_blacklist_region_len check (char_length(region) <= 80),
  constraint direct_trade_blacklist_phone_len check (char_length(phone) <= 30),
  constraint direct_trade_blacklist_reason_len check (char_length(reason) between 2 and 2000)
);

create index if not exists direct_trade_blacklist_created_idx
  on public.direct_trade_blacklist (created_at desc);

create index if not exists direct_trade_blacklist_profile_idx
  on public.direct_trade_blacklist (profile_id)
  where profile_id is not null;

drop trigger if exists direct_trade_blacklist_touch on public.direct_trade_blacklist;
create trigger direct_trade_blacklist_touch
  before update on public.direct_trade_blacklist
  for each row execute function public.touch_updated_at();

alter table public.direct_trade_blacklist enable row level security;

drop policy if exists direct_trade_blacklist_select on public.direct_trade_blacklist;
create policy direct_trade_blacklist_select on public.direct_trade_blacklist
  for select to authenticated
  using (public.is_approved_member(auth.uid()));

drop policy if exists direct_trade_blacklist_insert on public.direct_trade_blacklist;
create policy direct_trade_blacklist_insert on public.direct_trade_blacklist
  for insert to authenticated
  with check (public.is_admin_user());

drop policy if exists direct_trade_blacklist_update on public.direct_trade_blacklist;
create policy direct_trade_blacklist_update on public.direct_trade_blacklist
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists direct_trade_blacklist_delete on public.direct_trade_blacklist;
create policy direct_trade_blacklist_delete on public.direct_trade_blacklist
  for delete to authenticated
  using (public.is_admin_user());

revoke all on public.direct_trade_blacklist from anon, public;
grant select, insert, update, delete on public.direct_trade_blacklist to authenticated;
grant all on public.direct_trade_blacklist to service_role;

notify pgrst, 'reload schema';

-- 검증 쿼리
-- select column_name, data_type, column_default
-- from information_schema.columns
-- where table_schema = 'public' and table_name = 'direct_trade_posts' and column_name = 'trade_methods';
--
-- select conname, pg_get_constraintdef(oid)
-- from pg_constraint
-- where conrelid = 'public.direct_trade_posts'::regclass
--   and conname = 'direct_trade_posts_trade_methods_valid';
--
-- select relrowsecurity from pg_class where oid = 'public.direct_trade_blacklist'::regclass;
--
-- select polname, polcmd, pg_get_expr(polqual, polrelid) as using_expr, pg_get_expr(polwithcheck, polrelid) as check_expr
-- from pg_policy
-- where polrelid = 'public.direct_trade_blacklist'::regclass
-- order by polname;

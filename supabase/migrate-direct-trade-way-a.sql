-- 누오서포트(NUO Support) 직거래 방식 A 마이그레이션
-- 공개 거래주의 명단을 제거하고, 관리자 이용정지·게시물 숨김·비공개 이력으로 전환합니다.
-- Supabase SQL Editor에서 이 파일 전체를 1회 실행합니다. 다시 실행해도 안전(idempotent)합니다.

alter table public.profiles
  add column if not exists suspended_at timestamptz;

alter table public.profiles
  add column if not exists suspended_reason text;

alter table public.profiles
  add column if not exists suspended_by uuid references public.profiles (id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_suspended_reason_len'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_suspended_reason_len
      check (suspended_reason is null or char_length(suspended_reason) between 2 and 500);
  end if;
end $$;

create index if not exists profiles_suspended_at_idx
  on public.profiles (suspended_at)
  where suspended_at is not null;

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

drop table if exists public.direct_trade_blacklist cascade;

notify pgrst, 'reload schema';

-- 검증 쿼리
-- select column_name from information_schema.columns
-- where table_schema = 'public' and table_name = 'profiles'
--   and column_name in ('suspended_at', 'suspended_reason', 'suspended_by')
-- order by column_name;
-- select to_regclass('public.direct_trade_blacklist') as blacklist_table,
--        to_regclass('public.member_suspension_history') as history_table;
-- select relrowsecurity from pg_class where oid = 'public.member_suspension_history'::regclass;
-- select polname, polcmd, pg_get_expr(polqual, polrelid)
-- from pg_policy where polrelid = 'public.direct_trade_posts'::regclass and polname = 'direct_trade_posts_select';
-- select pg_get_functiondef('public.is_approved_member(uuid)'::regprocedure);
-- select has_column_privilege('authenticated', 'public.profiles', 'suspended_reason', 'SELECT') as reason_select,
--        has_column_privilege('authenticated', 'public.profiles', 'suspended_by', 'SELECT') as by_select,
--        has_column_privilege('authenticated', 'public.profiles', 'suspended_at', 'SELECT') as at_select,
--        has_column_privilege('service_role', 'public.profiles', 'suspended_reason', 'SELECT') as service_reason_select;

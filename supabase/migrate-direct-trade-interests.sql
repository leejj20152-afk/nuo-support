-- 누오서포트(NUO Support) 직거래 구매희망 신청 마이그레이션
-- Supabase SQL Editor에서 이 파일 전체를 1회 실행합니다. 다시 실행해도 안전(idempotent)합니다.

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

notify pgrst, 'reload schema';

-- 검증 쿼리
-- select relrowsecurity from pg_class where oid = 'public.direct_trade_interests'::regclass;
-- select polname, polcmd, pg_get_expr(polqual, polrelid) as using_expr, pg_get_expr(polwithcheck, polrelid) as check_expr
-- from pg_policy where polrelid = 'public.direct_trade_interests'::regclass order by polname;
-- select conname, pg_get_constraintdef(oid) from pg_constraint
-- where conrelid = 'public.direct_trade_interests'::regclass order by conname;

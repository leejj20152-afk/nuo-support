-- 누오서포트(NUO Support) 직거래 평점·구매자 지정·7일 보존 마이그레이션
-- 거래완료 구매 회원 지정, 직거래 전용 평점 영구 보존, 3일 리마인드, 7일 자동 8점 후 게시글 삭제.
-- Supabase SQL Editor에서 이 파일 전체를 1회 실행합니다. 다시 실행해도 안전(idempotent)합니다.

alter table public.direct_trade_posts
  add column if not exists buyer_id uuid references public.profiles (id) on delete set null;

alter table public.direct_trade_posts
  add column if not exists completed_at timestamptz;

alter table public.direct_trade_posts
  add column if not exists rating_reminder_sent_at timestamptz;

update public.direct_trade_posts
set completed_at = coalesce(updated_at, created_at)
where status = 'sold'
  and completed_at is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'direct_trade_posts_buyer_not_seller'
      and conrelid = 'public.direct_trade_posts'::regclass
  ) then
    alter table public.direct_trade_posts
      add constraint direct_trade_posts_buyer_not_seller
      check (buyer_id is null or buyer_id <> seller_id);
  end if;
end $$;

create index if not exists direct_trade_posts_buyer_idx
  on public.direct_trade_posts (buyer_id)
  where buyer_id is not null;

create index if not exists direct_trade_posts_sold_rating_reminder_idx
  on public.direct_trade_posts (completed_at asc)
  where status = 'sold' and rating_reminder_sent_at is null;

create or replace function public.sync_direct_trade_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'sold' then
    if tg_op = 'INSERT' or old.status is distinct from 'sold' or new.completed_at is null then
      new.completed_at := coalesce(new.completed_at, now());
    end if;
  else
    new.completed_at := null;
    new.rating_reminder_sent_at := null;
    new.buyer_id := null;
  end if;
  return new;
end;
$$;

drop trigger if exists direct_trade_posts_sync_completed on public.direct_trade_posts;
create trigger direct_trade_posts_sync_completed
  before insert or update on public.direct_trade_posts
  for each row execute function public.sync_direct_trade_completed_at();

create table if not exists public.direct_trade_ratings (
  id uuid primary key default gen_random_uuid(),
  post_id uuid unique references public.direct_trade_posts (id) on delete set null,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  score smallint not null,
  comment text,
  is_auto_rated boolean not null default false,
  post_title_snapshot text,
  created_at timestamptz not null default now(),
  constraint direct_trade_ratings_score_range check (score between 1 and 10),
  constraint direct_trade_ratings_buyer_not_seller check (buyer_id <> seller_id),
  constraint direct_trade_ratings_comment_len check (
    comment is null or char_length(comment) <= 80
  ),
  constraint direct_trade_ratings_title_snapshot_len check (
    post_title_snapshot is null or char_length(post_title_snapshot) <= 100
  )
);

-- 기존 테이블이 이미 있으면 FK/UNIQUE/NULLS DISTINCT를 요청 규격으로 맞춥니다.
do $$
declare
  fk_name text;
  unique_name text;
begin
  select c.conname into fk_name
  from pg_constraint c
  where c.conrelid = 'public.direct_trade_ratings'::regclass
    and c.contype = 'f'
    and pg_get_constraintdef(c.oid) like '%post_id%';

  if fk_name is not null then
    execute format('alter table public.direct_trade_ratings drop constraint %I', fk_name);
  end if;

  alter table public.direct_trade_ratings
    alter column post_id drop not null;

  alter table public.direct_trade_ratings
    add constraint direct_trade_ratings_post_id_fkey
    foreign key (post_id) references public.direct_trade_posts (id) on delete set null;

  select c.conname into unique_name
  from pg_constraint c
  where c.conrelid = 'public.direct_trade_ratings'::regclass
    and c.contype = 'u'
    and pg_get_constraintdef(c.oid) like '%post_id%';

  if unique_name is null then
    alter table public.direct_trade_ratings
      add constraint direct_trade_ratings_post_id_key unique (post_id);
  end if;
end $$;

create index if not exists direct_trade_ratings_seller_idx
  on public.direct_trade_ratings (seller_id, created_at desc);

create index if not exists direct_trade_ratings_buyer_idx
  on public.direct_trade_ratings (buyer_id, created_at desc);

alter table public.direct_trade_ratings enable row level security;

drop policy if exists direct_trade_ratings_select on public.direct_trade_ratings;
create policy direct_trade_ratings_select on public.direct_trade_ratings
  for select to authenticated
  using (
    public.is_admin_user()
    or public.is_approved_member()
  );

drop policy if exists direct_trade_ratings_insert on public.direct_trade_ratings;
create policy direct_trade_ratings_insert on public.direct_trade_ratings
  for insert to authenticated
  with check (
    public.is_approved_member()
    and auth.uid() = buyer_id
    and buyer_id <> seller_id
    and exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id
        and p.status = 'sold'
        and p.buyer_id = auth.uid()
        and p.seller_id = direct_trade_ratings.seller_id
    )
  );

drop policy if exists direct_trade_ratings_update on public.direct_trade_ratings;
create policy direct_trade_ratings_update on public.direct_trade_ratings
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists direct_trade_ratings_delete on public.direct_trade_ratings;
create policy direct_trade_ratings_delete on public.direct_trade_ratings
  for delete to authenticated
  using (public.is_admin_user());

revoke all on public.direct_trade_ratings from anon, public;
grant select, insert, update, delete on public.direct_trade_ratings to authenticated;
grant all on public.direct_trade_ratings to service_role;

-- 관심 목록은 게시글 삭제 시 함께 정리됩니다.
do $$
declare
  fk_name text;
begin
  select c.conname into fk_name
  from pg_constraint c
  where c.conrelid = 'public.direct_trade_interests'::regclass
    and c.contype = 'f'
    and pg_get_constraintdef(c.oid) like '%post_id%';

  if fk_name is not null then
    execute format('alter table public.direct_trade_interests drop constraint %I', fk_name);
  end if;

  alter table public.direct_trade_interests
    add constraint direct_trade_interests_post_id_fkey
    foreign key (post_id) references public.direct_trade_posts (id) on delete cascade;
end $$;

notify pgrst, 'reload schema';

-- 검증 쿼리
-- select column_name, data_type
-- from information_schema.columns
-- where table_schema = 'public' and table_name = 'direct_trade_posts'
--   and column_name in ('buyer_id', 'completed_at', 'rating_reminder_sent_at')
-- order by column_name;
-- select column_name from information_schema.columns
-- where table_schema = 'public' and table_name = 'direct_trade_ratings'
--   and column_name = 'is_auto_rated';
-- select c.conname, c.confdeltype
-- from pg_constraint c
-- where c.conrelid = 'public.direct_trade_ratings'::regclass
--   and c.contype = 'f'
--   and pg_get_constraintdef(c.oid) like '%post_id%';
-- select c.conname, c.confdeltype
-- from pg_constraint c
-- where c.conrelid = 'public.direct_trade_interests'::regclass
--   and c.contype = 'f'
--   and pg_get_constraintdef(c.oid) like '%post_id%';

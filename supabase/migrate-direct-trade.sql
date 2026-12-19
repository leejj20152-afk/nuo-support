-- 누오서포트(NUO Support) 회원 간 물건 직거래 장터 1차 마이그레이션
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
-- 2. 직거래 게시글 테이블 (direct_trade_posts)
-- ---------------------------------------------------------------------------

create table if not exists public.direct_trade_posts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles (id) on delete cascade,
  seller_label text not null default '',
  title text not null,
  category text not null,
  item_condition text not null default '중',
  is_free boolean not null default false,
  price integer not null default 0,
  sido text not null,
  sigungu text not null default '전체',
  trade_method text not null default '직거래',
  description text not null,
  image_urls text[] not null default '{}'::text[],
  status text not null default 'selling',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint direct_trade_posts_title_len check (char_length(title) between 2 and 100),
  constraint direct_trade_posts_seller_label_len check (char_length(seller_label) <= 80),
  constraint direct_trade_posts_category_valid check (
    category in ('POS', '키오스크', '카드단말기', '프린터', '소모품', '기타')
  ),
  constraint direct_trade_posts_condition_valid check (
    item_condition in ('상', '중', '하')
  ),
  constraint direct_trade_posts_price_valid check (
    price >= 0
    and price <= 100000000
    and ((is_free = true and price = 0) or (is_free = false and price > 0))
  ),
  constraint direct_trade_posts_sido_len check (char_length(sido) between 2 and 30),
  constraint direct_trade_posts_sigungu_len check (char_length(sigungu) between 1 and 40),
  constraint direct_trade_posts_method_valid check (
    trade_method in ('직거래', '택배 가능')
  ),
  constraint direct_trade_posts_desc_len check (char_length(description) between 2 and 3000),
  constraint direct_trade_posts_images_max check (
    coalesce(array_length(image_urls, 1), 0) <= 4
  ),
  constraint direct_trade_posts_status_valid check (
    status in ('selling', 'reserved', 'sold')
  )
);

alter table public.direct_trade_posts
  add column if not exists completed_at timestamptz;

alter table public.direct_trade_posts
  drop constraint if exists direct_trade_posts_images_max;

alter table public.direct_trade_posts
  add constraint direct_trade_posts_images_max check (
    coalesce(array_length(image_urls, 1), 0) <= 4
  );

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

create index if not exists direct_trade_posts_created_idx
  on public.direct_trade_posts (created_at desc);

create index if not exists direct_trade_posts_status_created_idx
  on public.direct_trade_posts (status, created_at desc);

create index if not exists direct_trade_posts_region_idx
  on public.direct_trade_posts (sido, sigungu, created_at desc);

create index if not exists direct_trade_posts_seller_idx
  on public.direct_trade_posts (seller_id, created_at desc);

create index if not exists direct_trade_posts_sold_completed_idx
  on public.direct_trade_posts (completed_at asc)
  where status = 'sold' and completed_at is not null;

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
  end if;
  return new;
end;
$$;

drop trigger if exists direct_trade_posts_sync_completed on public.direct_trade_posts;
create trigger direct_trade_posts_sync_completed
  before insert or update on public.direct_trade_posts
  for each row execute function public.sync_direct_trade_completed_at();

drop trigger if exists direct_trade_posts_touch on public.direct_trade_posts;
create trigger direct_trade_posts_touch
  before update on public.direct_trade_posts
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 3. 직거래 문의 · 거래 제안 테이블 (direct_trade_inquiries)
-- ---------------------------------------------------------------------------

create table if not exists public.direct_trade_inquiries (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.direct_trade_posts (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  buyer_label text not null default '',
  message text not null,
  offer_price integer,
  created_at timestamptz not null default now(),
  constraint direct_trade_inquiries_buyer_label_len check (char_length(buyer_label) <= 80),
  constraint direct_trade_inquiries_message_len check (char_length(message) between 2 and 500),
  constraint direct_trade_inquiries_offer_price_valid check (
    offer_price is null or (offer_price >= 0 and offer_price <= 100000000)
  )
);

create index if not exists direct_trade_inquiries_post_idx
  on public.direct_trade_inquiries (post_id, created_at desc);

create index if not exists direct_trade_inquiries_buyer_idx
  on public.direct_trade_inquiries (buyer_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. RLS 정책
-- ---------------------------------------------------------------------------

alter table public.direct_trade_posts enable row level security;
alter table public.direct_trade_inquiries enable row level security;

drop policy if exists direct_trade_posts_select on public.direct_trade_posts;
create policy direct_trade_posts_select on public.direct_trade_posts
  for select to anon, authenticated
  using (true);

drop policy if exists direct_trade_posts_insert on public.direct_trade_posts;
create policy direct_trade_posts_insert on public.direct_trade_posts
  for insert to authenticated
  with check (
    seller_id = auth.uid()
    and public.is_approved_member(auth.uid())
  );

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

drop policy if exists direct_trade_posts_delete on public.direct_trade_posts;
create policy direct_trade_posts_delete on public.direct_trade_posts
  for delete to authenticated
  using (
    public.is_admin_user()
    or seller_id = auth.uid()
  );

drop policy if exists direct_trade_inquiries_select on public.direct_trade_inquiries;
create policy direct_trade_inquiries_select on public.direct_trade_inquiries
  for select to authenticated
  using (
    buyer_id = auth.uid()
    or public.is_admin_user()
    or exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id and p.seller_id = auth.uid()
    )
  );

drop policy if exists direct_trade_inquiries_insert on public.direct_trade_inquiries;
create policy direct_trade_inquiries_insert on public.direct_trade_inquiries
  for insert to authenticated
  with check (
    buyer_id = auth.uid()
    and public.is_approved_member(auth.uid())
    and exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id
        and p.seller_id <> auth.uid()
        and p.status <> 'sold'
    )
  );

drop policy if exists direct_trade_inquiries_delete on public.direct_trade_inquiries;
create policy direct_trade_inquiries_delete on public.direct_trade_inquiries
  for delete to authenticated
  using (
    buyer_id = auth.uid()
    or public.is_admin_user()
    or exists (
      select 1
      from public.direct_trade_posts p
      where p.id = post_id and p.seller_id = auth.uid()
    )
  );

grant select on public.direct_trade_posts to anon, authenticated, service_role;
grant insert, update, delete on public.direct_trade_posts to authenticated, service_role;
grant select, insert, delete on public.direct_trade_inquiries to authenticated, service_role;
grant all on public.direct_trade_posts to service_role;
grant all on public.direct_trade_inquiries to service_role;

-- ---------------------------------------------------------------------------
-- 5. Supabase Storage 버킷 (direct-trade-media) 및 객체 RLS 정책
-- 허용 포맷: image/jpeg, image/png, image/webp / 최대 1MB (1,048,576 bytes)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'direct-trade-media',
  'direct-trade-media',
  true,
  1048576,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists direct_trade_media_public_read on storage.objects;
create policy direct_trade_media_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'direct-trade-media');

drop policy if exists direct_trade_media_auth_insert on storage.objects;
create policy direct_trade_media_auth_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'direct-trade-media'
    and (
      public.is_admin_user()
      or (
        public.is_approved_member(auth.uid())
        and (storage.foldername(name))[1] = 'posts'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists direct_trade_media_auth_update on storage.objects;
create policy direct_trade_media_auth_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'direct-trade-media'
    and (
      public.is_admin_user()
      or (
        public.is_approved_member(auth.uid())
        and (storage.foldername(name))[1] = 'posts'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists direct_trade_media_auth_delete on storage.objects;
create policy direct_trade_media_auth_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'direct-trade-media'
    and (
      public.is_admin_user()
      or (
        (storage.foldername(name))[1] = 'posts'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

notify pgrst, 'reload schema';

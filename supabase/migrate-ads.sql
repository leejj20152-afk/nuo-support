-- 누오서포트(NUO Support) 슬라이드 광고 배너 · 세부 랜딩페이지 · 일반회원 기간제 권한 마이그레이션
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- ---------------------------------------------------------------------------
-- 1. 테이블: 일반회원 광고 권한 (1~6개월) 및 슬라이드 광고 배너
-- ---------------------------------------------------------------------------

create table if not exists public.ad_permissions (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  enabled boolean not null default true,
  duration_months smallint not null default 1,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_permissions_months_range check (duration_months between 1 and 6),
  constraint ad_permissions_period_valid check (expires_at > starts_at)
);

create table if not exists public.ad_slides (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  slot_order smallint not null default 1,
  category text not null default '기타',
  badge text not null default '제휴 안내',
  title text not null,
  subtitle text not null default '',
  banner_image_url text,
  body text not null default '',
  detail_image_urls text[] not null default '{}'::text[],
  cta_label text not null default '상담·문의하기',
  cta_url text,
  contact_name text not null default '',
  contact_phone text not null default '',
  active boolean not null default true,
  duration_months smallint not null default 1,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_slides_slot_range check (slot_order between 1 and 4),
  constraint ad_slides_category_valid check (category in ('POS 및 주변기기', '소모품', '대행.서비스', '업무제휴', '기타')),
  constraint ad_slides_months_range check (duration_months between 1 and 6),
  constraint ad_slides_badge_len check (char_length(badge) between 1 and 24),
  constraint ad_slides_title_len check (char_length(title) between 1 and 80),
  constraint ad_slides_subtitle_len check (char_length(subtitle) <= 140),
  constraint ad_slides_body_len check (char_length(body) <= 5000),
  constraint ad_slides_detail_images_max check (coalesce(array_length(detail_image_urls, 1), 0) <= 5),
  constraint ad_slides_cta_label_len check (char_length(cta_label) <= 30),
  constraint ad_slides_contact_name_len check (char_length(contact_name) <= 60),
  constraint ad_slides_contact_phone_len check (char_length(contact_phone) <= 30),
  constraint ad_slides_period_valid check (expires_at > starts_at)
);

create index if not exists ad_slides_active_window_idx
  on public.ad_slides (slot_order asc, updated_at desc)
  where active = true;

create index if not exists ad_slides_expires_idx
  on public.ad_slides (expires_at);

create index if not exists ad_slides_owner_idx
  on public.ad_slides (owner_id);

create index if not exists ad_permissions_expires_idx
  on public.ad_permissions (expires_at)
  where enabled = true;

drop trigger if exists ad_permissions_touch on public.ad_permissions;
create trigger ad_permissions_touch
  before update on public.ad_permissions
  for each row execute function public.touch_updated_at();

drop trigger if exists ad_slides_touch on public.ad_slides;
create trigger ad_slides_touch
  before update on public.ad_slides
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. 권한 판별 함수 및 기간 강제 트리거
-- ---------------------------------------------------------------------------

create or replace function public.has_active_ad_permission(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_uid is null then false
    when exists (
      select 1 from public.profiles p
      where p.id = p_uid and p.is_admin = true
    ) then true
    else exists (
      select 1 from public.ad_permissions ap
      where ap.profile_id = p_uid
        and ap.enabled = true
        and ap.starts_at <= now()
        and ap.expires_at > now()
    )
  end;
$$;

create or replace function public.is_ad_owner_active(p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_owner_id is null then true
    when exists (
      select 1 from public.profiles p
      where p.id = p_owner_id and p.is_admin = true
    ) then true
    else exists (
      select 1 from public.ad_permissions ap
      where ap.profile_id = p_owner_id
        and ap.enabled = true
        and ap.starts_at <= now()
        and ap.expires_at > now()
    )
  end;
$$;

create or replace function public.ad_slides_enforce_member_bounds()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_perm public.ad_permissions%rowtype;
begin
  -- service_role 또는 관리자는 지정한 소유자·기간을 그대로 허용합니다.
  if v_uid is null or public.is_admin_user() then
    return new;
  end if;

  select * into v_perm
  from public.ad_permissions
  where profile_id = v_uid
    and enabled = true
    and starts_at <= now()
    and expires_at > now();

  if not found then
    raise exception '유효한 광고 등록/편집 권한이 없습니다';
  end if;

  new.owner_id := v_uid;
  if tg_op = 'INSERT' then
    new.created_by := v_uid;
  else
    new.created_by := old.created_by;
  end if;

  if new.expires_at > v_perm.expires_at then
    new.expires_at := v_perm.expires_at;
  end if;

  return new;
end;
$$;

drop trigger if exists ad_slides_enforce_bounds on public.ad_slides;
create trigger ad_slides_enforce_bounds
  before insert or update on public.ad_slides
  for each row execute function public.ad_slides_enforce_member_bounds();

-- ---------------------------------------------------------------------------
-- 3. RLS 정책
-- ---------------------------------------------------------------------------

alter table public.ad_permissions enable row level security;
alter table public.ad_slides enable row level security;

drop policy if exists ad_permissions_select on public.ad_permissions;
create policy ad_permissions_select on public.ad_permissions
  for select to authenticated
  using (profile_id = auth.uid() or public.is_admin_user());

drop policy if exists ad_permissions_admin_write on public.ad_permissions;
create policy ad_permissions_admin_write on public.ad_permissions
  for all to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists ad_slides_select on public.ad_slides;
create policy ad_slides_select on public.ad_slides
  for select to anon, authenticated
  using (
    (
      active = true
      and starts_at <= now()
      and expires_at > now()
      and public.is_ad_owner_active(owner_id)
    )
    or public.is_admin_user()
    or owner_id = auth.uid()
  );

drop policy if exists ad_slides_insert on public.ad_slides;
create policy ad_slides_insert on public.ad_slides
  for insert to authenticated
  with check (
    public.is_admin_user()
    or (owner_id = auth.uid() and public.has_active_ad_permission(auth.uid()))
  );

drop policy if exists ad_slides_update on public.ad_slides;
create policy ad_slides_update on public.ad_slides
  for update to authenticated
  using (
    public.is_admin_user()
    or (owner_id = auth.uid() and public.has_active_ad_permission(auth.uid()))
  )
  with check (
    public.is_admin_user()
    or (owner_id = auth.uid() and public.has_active_ad_permission(auth.uid()))
  );

drop policy if exists ad_slides_delete on public.ad_slides;
create policy ad_slides_delete on public.ad_slides
  for delete to authenticated
  using (
    public.is_admin_user()
    or owner_id = auth.uid()
  );

grant execute on function public.has_active_ad_permission(uuid) to anon, authenticated, service_role;
grant execute on function public.is_ad_owner_active(uuid) to anon, authenticated, service_role;
grant select, insert, update, delete on public.ad_permissions to anon, authenticated, service_role;
grant select, insert, update, delete on public.ad_slides to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Supabase Storage 버킷 (ad-media) 및 객체 RLS 정책
-- 허용 포맷: image/jpeg, image/png, image/webp / 최대 1MB (1,048,576 bytes)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ad-media',
  'ad-media',
  true,
  1048576,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ad_media_public_read on storage.objects;
create policy ad_media_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'ad-media');

drop policy if exists ad_media_auth_insert on storage.objects;
create policy ad_media_auth_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ad-media'
    and (
      public.is_admin_user()
      or (
        public.has_active_ad_permission(auth.uid())
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists ad_media_auth_update on storage.objects;
create policy ad_media_auth_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ad-media'
    and (
      public.is_admin_user()
      or (
        public.has_active_ad_permission(auth.uid())
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists ad_media_auth_delete on storage.objects;
create policy ad_media_auth_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ad-media'
    and (
      public.is_admin_user()
      or (storage.foldername(name))[2] = auth.uid()::text
    )
  );

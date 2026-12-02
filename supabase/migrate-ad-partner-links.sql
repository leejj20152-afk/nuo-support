-- 제휴사 전용 광고 편집 링크
-- 다시 실행해도 안전합니다.
-- 토큰은 관리자만 조회하고, 제휴사 화면은 서버에서 토큰을 확인한 뒤 배정된 배너만 수정합니다.

create table if not exists public.ad_partner_links (
  id uuid primary key default gen_random_uuid(),
  partner_name text not null,
  token text not null,
  placement text not null,
  slot_order smallint not null,
  category text not null default '기타',
  slide_id uuid unique references public.ad_slides (id) on delete cascade,
  duration_months smallint not null,
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  enabled boolean not null default true,
  content_published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ad_partner_links_name_len check (char_length(partner_name) between 2 and 60),
  constraint ad_partner_links_token_len check (char_length(token) between 43 and 80),
  constraint ad_partner_links_placement check (placement in ('home', 'market', 'jobs')),
  constraint ad_partner_links_slot check (
    (placement in ('home', 'jobs') and slot_order between 1 and 4)
    or (placement = 'market' and slot_order between 1 and 99)
  ),
  constraint ad_partner_links_category_valid check (
    category in ('POS 및 주변기기', '소모품', '대행.서비스', '업무제휴', '기타')
  ),
  constraint ad_partner_links_months check (duration_months between 1 and 6),
  constraint ad_partner_links_period check (expires_at > starts_at)
);

create unique index if not exists ad_partner_links_token_uidx
  on public.ad_partner_links (token);

drop trigger if exists ad_partner_links_touch on public.ad_partner_links;
create trigger ad_partner_links_touch
  before update on public.ad_partner_links
  for each row execute function public.touch_updated_at();

alter table public.ad_partner_links enable row level security;

drop policy if exists ad_partner_links_admin_all on public.ad_partner_links;
create policy ad_partner_links_admin_all on public.ad_partner_links
  for all to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

revoke all on table public.ad_partner_links from anon;
grant select, insert, update, delete on table public.ad_partner_links to authenticated, service_role;

notify pgrst, 'reload schema';

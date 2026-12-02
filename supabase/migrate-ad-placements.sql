-- 누오서포트 광고 배너 위치 분리 (홈 상단 / 마켓 / 내 의뢰)
-- 다시 실행해도 안전합니다.
-- 기존 행은 홈 슬라이드로 유지하고, 같은 내용을 마켓 배너로 한 번 복제해 현재 마켓 노출을 보존합니다.
-- 이후 위치별 수정·삭제는 서로 덮어쓰지 않습니다.

alter table public.ad_slides
  add column if not exists placement text not null default 'home';

update public.ad_slides
set placement = 'home'
where placement is null or placement not in ('home', 'market', 'jobs');

alter table public.ad_slides drop constraint if exists ad_slides_placement_valid;
alter table public.ad_slides
  add constraint ad_slides_placement_valid
  check (placement in ('home', 'market', 'jobs'));

alter table public.ad_slides drop constraint if exists ad_slides_slot_range;
alter table public.ad_slides
  add constraint ad_slides_slot_range
  check (
    (placement in ('home', 'jobs') and slot_order between 1 and 4)
    or (placement = 'market' and slot_order between 1 and 99)
  );

create index if not exists ad_slides_placement_idx
  on public.ad_slides (placement, slot_order asc, updated_at desc);

insert into public.ad_slides (
  owner_id,
  created_by,
  slot_order,
  category,
  badge,
  title,
  subtitle,
  banner_image_url,
  body,
  detail_image_urls,
  cta_label,
  cta_url,
  contact_name,
  contact_phone,
  active,
  duration_months,
  starts_at,
  expires_at,
  placement
)
select
  s.owner_id,
  s.created_by,
  s.slot_order,
  s.category,
  s.badge,
  s.title,
  s.subtitle,
  s.banner_image_url,
  s.body,
  s.detail_image_urls,
  s.cta_label,
  s.cta_url,
  s.contact_name,
  s.contact_phone,
  s.active,
  s.duration_months,
  s.starts_at,
  s.expires_at,
  'market'
from public.ad_slides s
where s.placement = 'home'
  and not exists (
    select 1
    from public.ad_slides m
    where m.placement = 'market'
      and m.title = s.title
      and m.slot_order = s.slot_order
      and m.owner_id is not distinct from s.owner_id
      and m.banner_image_url is not distinct from s.banner_image_url
  );

notify pgrst, 'reload schema';

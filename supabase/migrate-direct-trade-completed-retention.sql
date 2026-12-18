-- 누오서포트(NUO Support) 직거래 거래완료 시각(completed_at), 사진 최대 4장 제한 및 3개월(90일) 순차 영구 삭제 보강 마이그레이션
-- Supabase SQL Editor에서 1회 실행합니다. 다시 실행해도 안전(idempotent)합니다.

alter table public.direct_trade_posts
  add column if not exists completed_at timestamptz;

update public.direct_trade_posts
set completed_at = coalesce(completed_at, updated_at, created_at)
where status = 'sold'
  and completed_at is null;

update public.direct_trade_posts
set image_urls = image_urls[1:4]
where coalesce(array_length(image_urls, 1), 0) > 4;

alter table public.direct_trade_posts
  drop constraint if exists direct_trade_posts_images_max;

alter table public.direct_trade_posts
  add constraint direct_trade_posts_images_max check (
    coalesce(array_length(image_urls, 1), 0) <= 4
  );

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

notify pgrst, 'reload schema';

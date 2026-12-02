-- POS 소식 (홈 헤더와 배너 사이 5줄 슬라이더)
-- 다시 실행해도 안전합니다. 기존 소식 행은 바꾸지 않습니다.

create table if not exists public.pos_news (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  tag text,
  link_url text,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pos_news_title_len check (char_length(title) between 1 and 80),
  constraint pos_news_tag_len check (tag is null or char_length(tag) between 1 and 20),
  constraint pos_news_link check (
    link_url is null
    or (char_length(link_url) between 8 and 500 and link_url ~ '^https?://')
  ),
  constraint pos_news_sort check (sort_order between 0 and 9999)
);

create index if not exists pos_news_live_idx
  on public.pos_news (active, sort_order, created_at);

drop trigger if exists pos_news_touch on public.pos_news;
create trigger pos_news_touch
  before update on public.pos_news
  for each row execute function public.touch_updated_at();

alter table public.pos_news enable row level security;

drop policy if exists pos_news_select on public.pos_news;
create policy pos_news_select on public.pos_news
  for select to authenticated
  using (active or public.is_admin_user());

drop policy if exists pos_news_insert on public.pos_news;
create policy pos_news_insert on public.pos_news
  for insert to authenticated
  with check (public.is_admin_user());

drop policy if exists pos_news_update on public.pos_news;
create policy pos_news_update on public.pos_news
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists pos_news_delete on public.pos_news;
create policy pos_news_delete on public.pos_news
  for delete to authenticated
  using (public.is_admin_user());

grant select, insert, update, delete on public.pos_news to authenticated;
grant all on public.pos_news to service_role;

notify pgrst, 'reload schema';

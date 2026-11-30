-- 누오서포트 웹 푸시 구독 저장소 (작업희망 접수 시 의뢰자 푸시 알림용)
-- Supabase SQL Editor에서 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists push_subscriptions_profile_idx
  on public.push_subscriptions (profile_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (profile_id = auth.uid());

drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (profile_id = auth.uid());

revoke all on public.push_subscriptions from anon;
grant select, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

notify pgrst, 'reload schema';

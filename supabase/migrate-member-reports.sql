-- 불량회원 신고 접수
-- 다시 실행해도 안전합니다. 기존 신고 행은 바꾸지 않습니다.

create table if not exists public.member_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  business_number text not null,
  company_name text not null,
  reason text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id) on delete set null,
  constraint member_reports_status check (status in ('pending', 'reviewing', 'resolved')),
  constraint member_reports_biz check (business_number ~ '^[0-9]{10}$'),
  constraint member_reports_company check (char_length(company_name) between 2 and 80),
  constraint member_reports_reason check (char_length(reason) between 10 and 2000)
);

create index if not exists member_reports_status_idx
  on public.member_reports (status, created_at desc);

create index if not exists member_reports_reporter_idx
  on public.member_reports (reporter_id, created_at desc);

drop trigger if exists member_reports_touch on public.member_reports;
create trigger member_reports_touch
  before update on public.member_reports
  for each row execute function public.touch_updated_at();

alter table public.member_reports enable row level security;

drop policy if exists member_reports_select on public.member_reports;
create policy member_reports_select on public.member_reports
  for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin_user());

drop policy if exists member_reports_insert on public.member_reports;
create policy member_reports_insert on public.member_reports
  for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'pending');

drop policy if exists member_reports_update on public.member_reports;
create policy member_reports_update on public.member_reports
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

grant select, insert, update on public.member_reports to authenticated, service_role;

notify pgrst, 'reload schema';

-- 의뢰서 제출 잠금 (회원 사전 모집)
-- 기본값은 잠금입니다. 이미 등록된 의뢰는 바꾸지 않습니다.

create table if not exists public.app_settings (
  id text primary key,
  request_submission_locked boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  constraint app_settings_singleton check (id = 'default')
);

insert into public.app_settings (id, request_submission_locked)
values ('default', true)
on conflict (id) do nothing;

drop trigger if exists app_settings_touch on public.app_settings;
create trigger app_settings_touch
  before update on public.app_settings
  for each row execute function public.touch_updated_at();

create or replace function public.jobs_reject_when_submission_locked()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_locked boolean;
  v_admin boolean;
begin
  select s.request_submission_locked into v_locked
  from public.app_settings s
  where s.id = 'default';

  if coalesce(v_locked, true) = false then
    return new;
  end if;

  select coalesce(p.is_admin, false) into v_admin
  from public.profiles p
  where p.id = new.requester_id;

  if coalesce(v_admin, false) then
    return new;
  end if;

  raise exception 'request_submission_locked';
end;
$$;

drop trigger if exists jobs_reject_when_submission_locked on public.jobs;
create trigger jobs_reject_when_submission_locked
  before insert on public.jobs
  for each row execute function public.jobs_reject_when_submission_locked();

drop policy if exists jobs_insert on public.jobs;
create policy jobs_insert on public.jobs
  for insert to authenticated
  with check (
    requester_id = auth.uid()
    and status = 'open'
    and matched_profile_id is null
    and fee > 0
    and char_length(description) > 0
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'approved'
    )
    and (
      public.is_admin_user()
      or coalesce(
        (select s.request_submission_locked from public.app_settings s where s.id = 'default'),
        true
      ) = false
    )
  );

alter table public.app_settings enable row level security;

drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to authenticated
  using (true);

drop policy if exists app_settings_admin_write on public.app_settings;
create policy app_settings_admin_write on public.app_settings
  for all to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

grant select, insert, update on public.app_settings to authenticated, service_role;

notify pgrst, 'reload schema';

-- 직급, 활성 사업자번호 1계정, 연대(크루) 가입

alter table public.profiles
  add column if not exists job_title text;

do $$ begin
  alter table public.profiles
    add constraint profiles_job_title_len
    check (job_title is null or char_length(job_title) between 1 and 30);
exception when duplicate_object then null;
end $$;

create unique index if not exists profiles_active_business_number_uidx
  on public.profiles (business_number)
  where business_number is not null and withdrawn_at is null;

create table if not exists public.business_crew_members (
  id uuid primary key default gen_random_uuid(),
  business_number text not null,
  owner_profile_id uuid not null references public.profiles (id) on delete cascade,
  member_profile_id uuid not null references public.profiles (id) on delete cascade,
  job_title text not null,
  status text not null default 'pending',
  liability_agreed boolean not null default false,
  liability_statement text,
  liability_agreed_at timestamptz,
  liability_agreed_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_crew_members_biz check (business_number ~ '^[0-9]{10}$'),
  constraint business_crew_members_title check (char_length(job_title) between 1 and 30),
  constraint business_crew_members_status check (status in ('pending', 'approved', 'removed')),
  constraint business_crew_members_not_self check (owner_profile_id <> member_profile_id),
  constraint business_crew_members_member_uidx unique (member_profile_id)
);

create index if not exists business_crew_members_owner_idx
  on public.business_crew_members (owner_profile_id, status);

alter table public.business_crew_members enable row level security;

drop policy if exists business_crew_members_select on public.business_crew_members;
create policy business_crew_members_select on public.business_crew_members
  for select to authenticated
  using (
    owner_profile_id = auth.uid()
    or member_profile_id = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.is_admin = true
    )
  );

revoke all on public.business_crew_members from anon, authenticated;
grant select on public.business_crew_members to authenticated;
grant all on public.business_crew_members to service_role;

create or replace function public.release_crew_when_owner_business_cleared()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.business_number is not null
     and old.business_number is distinct from new.business_number then
    update public.business_crew_members
    set status = 'removed',
        updated_at = now()
    where owner_profile_id = new.id
      and status in ('pending', 'approved');
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_release_crew_on_business_clear on public.profiles;
create trigger profiles_release_crew_on_business_clear
  after update of business_number on public.profiles
  for each row execute function public.release_crew_when_owner_business_cleared();

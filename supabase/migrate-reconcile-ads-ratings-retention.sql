-- 누오서포트 운영 DB 정리: 광고 · 별점/탈퇴 · 목록 보관 마이그레이션 통합 반영 (운영 반영본)
-- migrate-ads.sql + migrate-ratings-withdraw-kst.sql + migrate-job-list-retention.sql 을
-- 현재 운영 함수/정책과 충돌하지 않도록 조율한 버전입니다. 다시 실행해도 안전(idempotent)합니다.
--
-- 조율 사항
-- - apply_for_job: 재정의하지 않습니다. 운영본(migrate-job-applications-fix.sql)이 unique_violation 처리까지 포함한 최신본입니다.
-- - accept_job / select_job_applicant / delete_requester_job / list_my_region_jobs / 포인트 RPC: 손대지 않습니다.
-- - jobs_select: 전체 승인회원 열람으로 넓히지 않고, 기존 지역 한정 정책에 archived_at is null 조건만 추가합니다.
--   (홈/완료 열람은 서버 service_role 조회로 동작하므로 REST 직접 조회 범위를 넓힐 필요가 없습니다.)

-- ===========================================================================
-- A. 광고 (migrate-ads.sql, 전부 신규 객체)
-- ===========================================================================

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
  on public.ad_slides (slot_order asc, updated_at desc) where active = true;
create index if not exists ad_slides_expires_idx on public.ad_slides (expires_at);
create index if not exists ad_slides_owner_idx on public.ad_slides (owner_id);
create index if not exists ad_permissions_expires_idx
  on public.ad_permissions (expires_at) where enabled = true;

drop trigger if exists ad_permissions_touch on public.ad_permissions;
create trigger ad_permissions_touch
  before update on public.ad_permissions
  for each row execute function public.touch_updated_at();

drop trigger if exists ad_slides_touch on public.ad_slides;
create trigger ad_slides_touch
  before update on public.ad_slides
  for each row execute function public.touch_updated_at();

create or replace function public.has_active_ad_permission(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_uid is null then false
    when exists (select 1 from public.profiles p where p.id = p_uid and p.is_admin = true) then true
    else exists (
      select 1 from public.ad_permissions ap
      where ap.profile_id = p_uid and ap.enabled = true
        and ap.starts_at <= now() and ap.expires_at > now()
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
    when exists (select 1 from public.profiles p where p.id = p_owner_id and p.is_admin = true) then true
    else exists (
      select 1 from public.ad_permissions ap
      where ap.profile_id = p_owner_id and ap.enabled = true
        and ap.starts_at <= now() and ap.expires_at > now()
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
  if v_uid is null or public.is_admin_user() then
    return new;
  end if;

  select * into v_perm
  from public.ad_permissions
  where profile_id = v_uid and enabled = true
    and starts_at <= now() and expires_at > now();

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
    (active = true and starts_at <= now() and expires_at > now() and public.is_ad_owner_active(owner_id))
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
  using (public.is_admin_user() or owner_id = auth.uid());

grant execute on function public.has_active_ad_permission(uuid) to anon, authenticated, service_role;
grant execute on function public.is_ad_owner_active(uuid) to anon, authenticated, service_role;
grant select on public.ad_permissions to authenticated;
grant select, insert, update, delete on public.ad_permissions to service_role;
grant insert, update, delete on public.ad_permissions to authenticated;
grant select on public.ad_slides to anon, authenticated;
grant insert, update, delete on public.ad_slides to authenticated;
grant select, insert, update, delete on public.ad_slides to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ad-media', 'ad-media', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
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
      or (public.has_active_ad_permission(auth.uid()) and (storage.foldername(name))[2] = auth.uid()::text)
    )
  );

drop policy if exists ad_media_auth_update on storage.objects;
create policy ad_media_auth_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ad-media'
    and (
      public.is_admin_user()
      or (public.has_active_ad_permission(auth.uid()) and (storage.foldername(name))[2] = auth.uid()::text)
    )
  );

drop policy if exists ad_media_auth_delete on storage.objects;
create policy ad_media_auth_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ad-media'
    and (public.is_admin_user() or (storage.foldername(name))[2] = auth.uid()::text)
  );

-- ===========================================================================
-- B. 별점 · 수행 건수 · 탈퇴 (migrate-ratings-withdraw-kst.sql, apply_for_job 제외)
-- ===========================================================================

alter table public.profiles
  add column if not exists rating_total_score integer not null default 0,
  add column if not exists rating_count integer not null default 0,
  add column if not exists completed_job_count integer not null default 0,
  add column if not exists withdrawn_at timestamptz,
  add column if not exists withdraw_reason text;

do $$ begin
  alter table public.profiles add constraint profiles_rating_total_non_negative check (rating_total_score >= 0);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles add constraint profiles_rating_count_non_negative check (rating_count >= 0);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.profiles add constraint profiles_completed_count_non_negative check (completed_job_count >= 0);
exception when duplicate_object then null;
end $$;

create index if not exists profiles_active_rating_idx
  on public.profiles (status, activity_purpose, rating_total_score desc, rating_count desc)
  where withdrawn_at is null;

create table if not exists public.job_ratings (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.jobs (id) on delete cascade,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  worker_id uuid not null references public.profiles (id) on delete cascade,
  score smallint not null,
  created_at timestamptz not null default now(),
  constraint job_ratings_score_range check (score between 1 and 10)
);

create index if not exists job_ratings_worker_idx on public.job_ratings (worker_id, created_at desc);
create index if not exists job_ratings_requester_idx on public.job_ratings (requester_id, created_at desc);

alter table public.job_ratings enable row level security;

drop policy if exists job_ratings_select on public.job_ratings;
create policy job_ratings_select on public.job_ratings
  for select to authenticated
  using (public.is_admin_user() or requester_id = auth.uid() or worker_id = auth.uid());

grant select on public.job_ratings to authenticated;
grant select, insert on public.job_ratings to service_role;

-- 폴백 원장(worker_rating:<score>:<requester_id>) 평가 이관
do $$
begin
  insert into public.job_ratings (job_id, requester_id, worker_id, score, created_at)
  select distinct on (pt.job_id)
    pt.job_id, j.requester_id, pt.profile_id,
    least(10, greatest(1, (split_part(pt.reason, ':', 2))::smallint)),
    pt.created_at
  from public.point_transactions pt
  join public.jobs j on j.id = pt.job_id
  where pt.job_id is not null and pt.reason ~ '^worker_rating:[0-9]+(:|$)'
  order by pt.job_id, pt.created_at asc
  on conflict (job_id) do nothing;
exception when others then
  null;
end $$;

-- 누적 별점 · 평가 건수 · 수행 완료 건수 재집계
update public.profiles p
set rating_total_score = coalesce(r.total_score, 0),
    rating_count = coalesce(r.cnt, 0),
    completed_job_count = coalesce(c.completed_cnt, 0)
from public.profiles base
left join (
  select worker_id, sum(score)::integer as total_score, count(*)::integer as cnt
  from public.job_ratings group by worker_id
) r on r.worker_id = base.id
left join (
  select matched_profile_id as worker_id, count(*)::integer as completed_cnt
  from public.jobs
  where matched_profile_id is not null and completed_at is not null and status <> 'cancelled'
  group by matched_profile_id
) c on c.worker_id = base.id
where p.id = base.id;

create or replace function public.kst_rating_open_at(p_completed_at timestamptz)
returns timestamptz
language sql
immutable
as $$
  select ((((p_completed_at at time zone 'Asia/Seoul')::date + 1) + time '12:00:00') at time zone 'Asia/Seoul');
$$;

grant execute on function public.kst_rating_open_at(timestamptz) to anon, authenticated, service_role;

create or replace function public.submit_job_rating(p_job_id uuid, p_score integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_open_at timestamptz;
  v_existing_id uuid;
  v_rating_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_score is null or p_score < 1 or p_score > 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid_score');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_job.requester_id <> v_uid then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_job.completed_at is null or v_job.matched_profile_id is null or v_job.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'not_completed');
  end if;

  v_open_at := public.kst_rating_open_at(v_job.completed_at);
  if now() < v_open_at then
    return jsonb_build_object('ok', false, 'code', 'too_early', 'open_at', v_open_at);
  end if;

  select id into v_existing_id from public.job_ratings where job_id = p_job_id;
  if v_existing_id is not null then
    return jsonb_build_object('ok', false, 'code', 'already_rated');
  end if;

  insert into public.job_ratings (job_id, requester_id, worker_id, score, created_at)
  values (p_job_id, v_uid, v_job.matched_profile_id, p_score::smallint, now())
  returning id into v_rating_id;

  update public.profiles
  set rating_total_score = rating_total_score + p_score,
      rating_count = rating_count + 1
  where id = v_job.matched_profile_id;

  return jsonb_build_object('ok', true, 'code', 'rated', 'rating_id', v_rating_id,
    'score', p_score, 'worker_id', v_job.matched_profile_id);
end;
$$;

revoke all on function public.submit_job_rating(uuid, integer) from public;
grant execute on function public.submit_job_rating(uuid, integer) to authenticated;

-- 운영본과 동일 + 완료 시 작업자 수행 건수 +1
create or replace function public.complete_job(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_updated integer;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_job.matched_profile_id is distinct from v_user then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_job.status <> 'matched' or v_job.completed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  update public.jobs
  set completed_at = now()
  where id = p_job_id and status = 'matched' and matched_profile_id = v_user and completed_at is null;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  update public.profiles
  set completed_job_count = completed_job_count + 1
  where id = v_user;

  return jsonb_build_object('ok', true, 'code', 'completed');
end;
$$;

revoke all on function public.complete_job(uuid) from public;
grant execute on function public.complete_job(uuid) to authenticated;

-- 운영본 + 탈퇴 회원 · 의뢰 전용(request) 회원 제외 (lib/matching.ts 서버 필터와 동일 기준)
create or replace function public.matching_members(p_sido text, p_sigungu text, p_exclude uuid default null)
returns table (
  profile_id uuid,
  member_type public.member_type,
  company_name text,
  contact_name text,
  phone text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.member_type, p.company_name, p.contact_name, p.phone
  from public.profiles p
  where p.status = 'approved'
    and p.withdrawn_at is null
    and p.activity_purpose in ('perform', 'both')
    and (p_exclude is null or p.id <> p_exclude)
    and exists (
      select 1 from public.profile_regions r
      where r.profile_id = p.id and r.sido = p_sido and r.sigungu = p_sigungu
    )
  order by p.created_at asc;
$$;

revoke all on function public.matching_members(text, text, uuid) from public, anon, authenticated;
grant execute on function public.matching_members(text, text, uuid) to service_role;

create or replace function public.withdraw_my_account(p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_placeholder_phone text;
  v_try integer := 0;
  v_company_tombstone text;
  v_contact_tombstone text;
  v_open_deleted integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_me from public.profiles where id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_me.withdrawn_at is not null then
    return jsonb_build_object('ok', true, 'code', 'already_withdrawn');
  end if;

  delete from public.job_applications where applicant_id = v_uid and status = 'pending';

  delete from public.job_applications
  where job_id in (
    select id from public.jobs
    where requester_id = v_uid and status = 'open' and completed_at is null
  );

  with del_open as (
    delete from public.jobs
    where requester_id = v_uid and status = 'open' and completed_at is null
    returning id
  )
  select count(*) into v_open_deleted from del_open;

  delete from public.profile_regions where profile_id = v_uid;
  delete from public.push_subscriptions where profile_id = v_uid;

  begin
    update public.ad_slides set active = false where owner_id = v_uid;
    update public.ad_permissions set enabled = false where profile_id = v_uid;
  exception when undefined_table then
    null;
  end;

  if v_me.points > 0 then
    insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
    values (v_uid, null, -v_me.points, 0, 'account_withdrawal');
  end if;

  loop
    v_try := v_try + 1;
    v_placeholder_phone := '019' || lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    exit when not exists (
      select 1 from public.profiles where phone = v_placeholder_phone and id <> v_uid
    ) or v_try > 30;
  end loop;

  v_company_tombstone := case
    when v_me.member_type = 'freelancer' then '프리랜서'
    else left(regexp_replace(v_me.company_name, '\s*\(탈퇴회원\)$', ''), 70) || ' (탈퇴회원)'
  end;
  v_contact_tombstone := left(regexp_replace(v_me.contact_name, '\s*\(탈퇴회원\)$', ''), 30) || ' (탈퇴회원)';

  update public.profiles
  set status = 'rejected',
      activity_purpose = 'request',
      is_admin = false,
      points = 0,
      id_photo_path = null,
      id_photo_kind = 'id_photo',
      business_number = null,
      company_phone = null,
      postcode = null,
      company_address = null,
      company_address_detail = null,
      base_location = '탈퇴회원',
      company_name = v_company_tombstone,
      contact_name = v_contact_tombstone,
      phone = v_placeholder_phone,
      withdrawn_at = now(),
      withdraw_reason = nullif(left(trim(coalesce(p_reason, '')), 200), '')
  where id = v_uid;

  return jsonb_build_object('ok', true, 'code', 'withdrawn',
    'deleted_open_jobs', v_open_deleted, 'old_photo_path', v_me.id_photo_path);
end;
$$;

revoke all on function public.withdraw_my_account(text) from public;
grant execute on function public.withdraw_my_account(text) to authenticated;

-- ===========================================================================
-- C. 목록 보관 · 분쟁 증빙 아카이브 (migrate-job-list-retention.sql, jobs_select 조율)
-- ===========================================================================

alter table public.jobs alter column address_detail set default '매칭 후 당사자 직접 안내';

alter table public.jobs drop constraint if exists jobs_address_len;
alter table public.jobs add constraint jobs_address_len check (char_length(address_detail) <= 200);

alter table public.jobs add column if not exists archived_at timestamptz;

create index if not exists jobs_active_created_idx
  on public.jobs (created_at desc) where archived_at is null;

drop policy if exists jobs_insert on public.jobs;
create policy jobs_insert on public.jobs
  for insert to authenticated
  with check (
    requester_id = auth.uid()
    and status = 'open'
    and matched_profile_id is null
    and fee > 0
    and char_length(description) > 0
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'approved')
  );

drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs
  for select to authenticated
  using (
    public.is_admin_user()
    or requester_id = auth.uid()
    or matched_profile_id = auth.uid()
    or (
      status in ('open', 'matched')
      and completed_at is null
      and archived_at is null
      and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'approved')
      and exists (
        select 1 from public.profile_regions r
        where r.profile_id = auth.uid() and r.sido = jobs.sido and r.sigungu = jobs.sigungu
      )
    )
  );

create table if not exists public.job_dispute_archives (
  job_id uuid primary key,
  requester_id uuid not null,
  requester_name text not null,
  worker_id uuid,
  worker_name text,
  region text not null,
  work_type text not null,
  fee integer not null,
  final_status text not null,
  summary text not null,
  cancel_reason text,
  created_at timestamptz not null,
  matched_at timestamptz,
  completed_at timestamptz,
  retain_until timestamptz not null,
  archived_at timestamptz not null default now(),
  constraint job_dispute_archives_status check (final_status in ('completed', 'cancelled')),
  constraint job_dispute_archives_summary_len check (char_length(summary) <= 300)
);

create index if not exists job_dispute_archives_retain_idx on public.job_dispute_archives (retain_until);
create index if not exists job_dispute_archives_parties_idx
  on public.job_dispute_archives (requester_id, worker_id, archived_at desc);

alter table public.job_dispute_archives enable row level security;

drop policy if exists job_dispute_archives_select on public.job_dispute_archives;
create policy job_dispute_archives_select on public.job_dispute_archives
  for select to authenticated
  using (public.is_admin_user() or requester_id = auth.uid() or worker_id = auth.uid());

create or replace function public.maintain_job_retention(
  p_archive_after_days integer default 180,
  p_retain_years integer default 3,
  p_batch_limit integer default 500
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_archived_count integer := 0;
  v_purged_count integer := 0;
  v_cutoff timestamptz := now() - make_interval(days => greatest(30, p_archive_after_days));
  v_retain_years integer := greatest(2, least(10, p_retain_years));
  v_limit integer := greatest(1, least(2000, p_batch_limit));
begin
  with candidates as (
    select
      j.id, j.requester_id, j.matched_profile_id, j.sido, j.sigungu, j.work_type, j.fee,
      case when j.completed_at is not null then 'completed' else 'cancelled' end as final_status,
      left(regexp_replace(coalesce(j.description, ''), '\s+', ' ', 'g'), 300) as summary,
      left(coalesce(j.last_cancel_reason, ''), 300) as cancel_reason,
      j.created_at, j.matched_at, j.completed_at,
      coalesce(j.completed_at, j.last_cancelled_at, j.created_at) + make_interval(years => v_retain_years) as retain_until
    from public.jobs j
    where j.archived_at is null
      and (
        (j.completed_at is not null and j.completed_at < v_cutoff)
        or (j.status = 'cancelled' and coalesce(j.last_cancelled_at, j.created_at) < v_cutoff)
      )
    order by coalesce(j.completed_at, j.last_cancelled_at, j.created_at) asc
    limit v_limit
  ),
  inserted as (
    insert into public.job_dispute_archives (
      job_id, requester_id, requester_name, worker_id, worker_name, region, work_type, fee,
      final_status, summary, cancel_reason, created_at, matched_at, completed_at, retain_until
    )
    select
      c.id, c.requester_id,
      coalesce(public.profile_label(req.member_type, req.company_name, req.contact_name), '회원사'),
      c.matched_profile_id,
      case when acc.id is not null then public.profile_label(acc.member_type, acc.company_name, acc.contact_name) end,
      c.sido || ' ' || c.sigungu, c.work_type, c.fee, c.final_status, c.summary,
      nullif(c.cancel_reason, ''), c.created_at, c.matched_at, c.completed_at, c.retain_until
    from candidates c
    left join public.profiles req on req.id = c.requester_id
    left join public.profiles acc on acc.id = c.matched_profile_id
    on conflict (job_id) do nothing
    returning job_id
  ),
  marked as (
    update public.jobs j
    set archived_at = now(),
        description = left(regexp_replace(coalesce(j.description, ''), '\s+', ' ', 'g'), 300)
    where j.id in (select id from candidates)
    returning j.id
  )
  select count(*) into v_archived_count from marked;

  with deleted as (
    delete from public.job_dispute_archives where retain_until < now() returning job_id
  )
  select count(*) into v_purged_count from deleted;

  return jsonb_build_object('ok', true, 'archived_count', v_archived_count,
    'purged_count', v_purged_count, 'retain_years', v_retain_years);
end;
$$;

revoke all on function public.maintain_job_retention(integer, integer, integer) from public, anon, authenticated;
grant execute on function public.maintain_job_retention(integer, integer, integer) to service_role;

-- 보강: 트리거 전용 함수 RPC 노출 차단, 검색 경로 고정
revoke all on function public.ad_slides_enforce_member_bounds() from public, anon, authenticated;
alter function public.kst_rating_open_at(timestamptz) set search_path = '';

notify pgrst, 'reload schema';

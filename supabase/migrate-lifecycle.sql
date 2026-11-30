alter table public.jobs add column if not exists completed_at timestamptz;
alter table public.jobs add column if not exists last_cancel_reason text;
alter table public.jobs add column if not exists last_cancelled_by uuid references public.profiles (id);
alter table public.jobs add column if not exists last_cancelled_at timestamptz;

create or replace function public.jobs_force_open()
returns trigger
language plpgsql
as $$
begin
  new.status := 'open';
  new.matched_profile_id := null;
  new.matched_at := null;
  new.completed_at := null;
  new.last_cancel_reason := null;
  new.last_cancelled_by := null;
  new.last_cancelled_at := null;
  new.notified_count := 0;
  return new;
end;
$$;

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
      and exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.status = 'approved'
      )
      and exists (
        select 1 from public.profile_regions r
        where r.profile_id = auth.uid()
          and r.sido = jobs.sido
          and r.sigungu = jobs.sigungu
      )
    )
  );

create or replace function public.list_my_region_jobs()
returns setof public.jobs
language sql
stable
security invoker
set search_path = public
as $$
  select j.*
  from public.jobs j
  where j.requester_id <> auth.uid()
    and j.completed_at is null
    and j.status in ('open', 'matched')
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid() and p.status = 'approved'
    )
    and exists (
      select 1
      from public.profile_regions r
      where r.profile_id = auth.uid()
        and r.sido = j.sido
        and r.sigungu = j.sigungu
    )
  order by j.created_at desc;
$$;

create or replace function public.accept_job(p_job_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_job public.jobs%rowtype;
  v_label text;
  v_updated integer;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_profile from public.profiles where id = v_user;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_profile');
  end if;

  if v_profile.status <> 'approved' then
    return jsonb_build_object('ok', false, 'code', 'not_approved');
  end if;

  select * into v_job
  from public.jobs
  where id = p_job_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_job.requester_id = v_user then
    return jsonb_build_object('ok', false, 'code', 'own_job');
  end if;

  if not exists (
    select 1 from public.profile_regions r
    where r.profile_id = v_user
      and r.sido = v_job.sido
      and r.sigungu = v_job.sigungu
  ) then
    return jsonb_build_object('ok', false, 'code', 'outside_region');
  end if;

  if v_job.status = 'matched' or v_job.completed_at is not null then
    select public.profile_label(p.member_type, p.company_name, p.contact_name)
      into v_label
    from public.profiles p
    where p.id = v_job.matched_profile_id;

    return jsonb_build_object(
      'ok', false,
      'code', 'already_matched',
      'accepter_label', coalesce(v_label, '다른 회원')
    );
  end if;

  if v_job.status <> 'open' then
    return jsonb_build_object('ok', false, 'code', 'not_open');
  end if;

  update public.jobs
  set status = 'matched',
      matched_profile_id = v_user,
      matched_at = now()
  where id = p_job_id
    and status = 'open'
    and requester_id <> v_user;

  get diagnostics v_updated = row_count;

  if v_updated <> 1 then
    select * into v_job from public.jobs where id = p_job_id;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'not_found');
    end if;
    if v_job.status = 'matched' then
      select public.profile_label(p.member_type, p.company_name, p.contact_name)
        into v_label
      from public.profiles p
      where p.id = v_job.matched_profile_id;

      return jsonb_build_object(
        'ok', false,
        'code', 'already_matched',
        'accepter_label', coalesce(v_label, '다른 회원')
      );
    end if;
    return jsonb_build_object('ok', false, 'code', 'not_open');
  end if;

  return jsonb_build_object('ok', true, 'code', 'matched');
end;
$$;

create or replace function public.get_job_detail(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_job public.jobs%rowtype;
  v_req public.profiles%rowtype;
  v_acc_label text;
  v_acc_phone text;
  v_acc_name text;
  v_acc_company text;
  v_show boolean := false;
  v_in_region boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select * into v_me from public.profiles where id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_profile');
  end if;

  select * into v_job from public.jobs where id = p_job_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_in_region := exists (
    select 1 from public.profile_regions r
    where r.profile_id = v_uid
      and r.sido = v_job.sido
      and r.sigungu = v_job.sigungu
  );

  if not (
    v_me.is_admin
    or v_job.requester_id = v_uid
    or v_job.matched_profile_id = v_uid
    or (
      v_me.status = 'approved'
      and v_in_region
      and v_job.completed_at is null
      and v_job.status in ('open', 'matched')
    )
  ) then
    if v_me.status <> 'approved' and v_job.requester_id <> v_uid then
      return jsonb_build_object('ok', false, 'code', 'not_approved');
    end if;
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  select * into v_req from public.profiles where id = v_job.requester_id;
  select
    public.profile_label(p.member_type, p.company_name, p.contact_name),
    p.phone,
    p.contact_name,
    p.company_name
  into v_acc_label, v_acc_phone, v_acc_name, v_acc_company
  from public.profiles p
  where p.id = v_job.matched_profile_id;

  v_show := v_job.status = 'matched'
    and (
      v_uid = v_job.requester_id
      or v_uid = v_job.matched_profile_id
      or v_me.is_admin
    );

  return jsonb_build_object(
    'ok', true,
    'job', jsonb_build_object(
      'id', v_job.id,
      'sido', v_job.sido,
      'sigungu', v_job.sigungu,
      'address_detail', v_job.address_detail,
      'work_type', v_job.work_type,
      'visit_at', v_job.visit_at,
      'description', v_job.description,
      'fee', v_job.fee,
      'status', v_job.status,
      'created_at', v_job.created_at,
      'notified_count', v_job.notified_count,
      'requester_id', v_job.requester_id,
      'matched_profile_id', v_job.matched_profile_id,
      'completed_at', v_job.completed_at,
      'last_cancelled_at', v_job.last_cancelled_at,
      'last_cancel_reason', case
        when v_uid = v_job.requester_id
          or v_uid = v_job.last_cancelled_by
          or v_me.is_admin
          then v_job.last_cancel_reason
        else null
      end,
      'is_requester', v_uid = v_job.requester_id,
      'is_accepter', v_job.matched_profile_id is not null and v_uid = v_job.matched_profile_id,
      'show_contacts', v_show,
      'requester_label', case
        when v_show or v_uid = v_job.requester_id
          then public.profile_label(v_req.member_type, v_req.company_name, v_req.contact_name)
        else null
      end,
      'accepter_label', case
        when v_show or v_job.status = 'matched' then v_acc_label
        else null
      end,
      'requester_phone', case when v_show then v_req.phone else null end,
      'accepter_phone', case when v_show then v_acc_phone else null end,
      'requester_name', case when v_show then v_req.contact_name else null end,
      'accepter_name', case when v_show then v_acc_name else null end,
      'requester_company', case when v_show then v_req.company_name else null end,
      'accepter_company', case when v_show then v_acc_company else null end
    )
  );
end;
$$;

create or replace function public.review_member(p_profile_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_status not in ('approved', 'rejected') then
    return jsonb_build_object('ok', false, 'code', 'bad_status');
  end if;
  if p_profile_id = auth.uid() then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;

  update public.profiles
  set status = p_status::public.member_status
  where id = p_profile_id
    and is_admin = false
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

-- ---------------------------------------------------------------------------
-- 작업 완료 / 수락 취소 후 재오픈
-- 완료는 수락자만. 취소도 수락자만 할 수 있고, 사유가 있어야 다시 open 이 됩니다.
-- ---------------------------------------------------------------------------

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
  where id = p_job_id
    and status = 'matched'
    and matched_profile_id = v_user
    and completed_at is null;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  return jsonb_build_object('ok', true, 'code', 'completed');
end;
$$;

create or replace function public.cancel_job(p_job_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_reason text := trim(coalesce(p_reason, ''));
  v_job public.jobs%rowtype;
  v_updated integer;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if v_reason = '' or char_length(v_reason) > 500 then
    return jsonb_build_object('ok', false, 'code', 'bad_reason');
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
  set status = 'open',
      matched_profile_id = null,
      matched_at = null,
      completed_at = null,
      last_cancel_reason = v_reason,
      last_cancelled_by = v_user,
      last_cancelled_at = now()
  where id = p_job_id
    and status = 'matched'
    and matched_profile_id = v_user
    and completed_at is null;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return jsonb_build_object('ok', false, 'code', 'not_matched');
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', 'reopened',
    'sido', v_job.sido,
    'sigungu', v_job.sigungu,
    'requester_id', v_job.requester_id
  );
end;
$$;

-- 즉시 수락은 비활성화되었습니다. supabase/migrate-disable-instant-accept.sql 참고.
revoke all on function public.accept_job(uuid) from public;
revoke all on function public.accept_job(uuid) from authenticated;

revoke all on function public.complete_job(uuid) from public;
grant execute on function public.complete_job(uuid) to authenticated;

revoke all on function public.cancel_job(uuid, text) from public;
grant execute on function public.cancel_job(uuid, text) to authenticated;

revoke all on function public.get_job_detail(uuid) from public;
grant execute on function public.get_job_detail(uuid) to authenticated;

revoke all on function public.review_member(uuid, text) from public;
grant execute on function public.review_member(uuid, text) to authenticated;

revoke all on function public.list_my_region_jobs() from public;
grant execute on function public.list_my_region_jobs() to authenticated;

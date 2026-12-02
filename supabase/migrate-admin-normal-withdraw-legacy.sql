-- admin_withdraw_member_legacy_compat
-- 일반탈퇴는 거절 회원, 사업자번호가 없는 회원, 국세청 확인 기록이 없는 기존 가입 회원도 처리합니다.
-- 일반탈퇴는 차단 목록에 사업자번호를 남기지 않습니다.
create or replace function public.admin_withdraw_member(
  p_profile_id uuid,
  p_mode text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles%rowtype;
  v_placeholder_phone text;
  v_try integer := 0;
  v_company_tombstone text;
  v_contact_tombstone text;
  v_open_deleted integer := 0;
  v_biz text;
  v_reason text := nullif(left(trim(coalesce(p_reason, '')), 200), '');
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not public.is_admin_user() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_mode not in ('normal', 'permanent') then
    return jsonb_build_object('ok', false, 'code', 'bad_mode');
  end if;
  if p_profile_id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;

  select * into v_target from public.profiles where id = p_profile_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_target.is_admin then
    return jsonb_build_object('ok', false, 'code', 'admin_target');
  end if;
  if v_target.withdrawn_at is not null or v_target.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'already_withdrawn');
  end if;

  -- 일반탈퇴는 가입 상태(거절 포함), 사업자번호 유무, 국세청 확인 기록과 관계없이 처리합니다.
  -- 사업자번호가 없거나 형식이 달라도 번호를 비우고, 차단 목록에는 넣지 않습니다.
  loop
    v_try := v_try + 1;
    v_placeholder_phone := '010' || lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    exit when not exists (
      select 1 from public.profiles where phone = v_placeholder_phone and id <> p_profile_id
    );
    if v_try > 30 then
      return jsonb_build_object('ok', false, 'code', 'phone_unavailable');
    end if;
  end loop;

  v_biz := nullif(regexp_replace(coalesce(v_target.business_number, ''), '[^0-9]', '', 'g'), '');
  if p_mode = 'permanent' then
    if v_biz is null or v_biz !~ '^[0-9]{10}$' then
      return jsonb_build_object('ok', false, 'code', 'no_business_number');
    end if;
    insert into public.blocked_business_numbers (
      business_number, profile_id, company_name, blocked_by, reason
    ) values (
      v_biz, p_profile_id, v_target.company_name, v_uid, v_reason
    )
    on conflict (business_number) do update
    set profile_id = excluded.profile_id,
        company_name = excluded.company_name,
        blocked_by = excluded.blocked_by,
        blocked_at = now(),
        reason = excluded.reason;
  end if;

  delete from public.job_applications where applicant_id = p_profile_id and status = 'pending';
  delete from public.job_applications
  where job_id in (
    select id from public.jobs
    where requester_id = p_profile_id and status = 'open' and completed_at is null
  );
  with del_open as (
    delete from public.jobs
    where requester_id = p_profile_id and status = 'open' and completed_at is null
    returning id
  )
  select count(*) into v_open_deleted from del_open;

  delete from public.profile_regions where profile_id = p_profile_id;

  begin
    update public.ad_slides set active = false where owner_id = p_profile_id;
    update public.ad_permissions set enabled = false where profile_id = p_profile_id;
  exception when undefined_table then null;
  end;

  begin
    delete from public.push_subscriptions where profile_id = p_profile_id;
  exception when undefined_table then null;
  end;

  if v_target.points > 0 then
    insert into public.point_transactions (profile_id, job_id, amount, balance_after, reason)
    values (p_profile_id, null, -v_target.points, 0, 'admin_account_withdrawal');
  end if;

  v_company_tombstone := case
    when v_target.member_type = 'freelancer' then '프리랜서'
    else left(coalesce(nullif(regexp_replace(coalesce(v_target.company_name, ''), '\s*\(탈퇴회원\)$', ''), ''), '회원'), 70) || ' (탈퇴회원)'
  end;
  v_contact_tombstone := left(coalesce(nullif(regexp_replace(coalesce(v_target.contact_name, ''), '\s*\(탈퇴회원\)$', ''), ''), '회원'), 30) || ' (탈퇴회원)';

  update public.profiles
  set status = 'rejected',
      activity_purpose = 'request',
      is_admin = false,
      points = 0,
      id_photo_path = null,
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
      withdraw_reason = coalesce(v_reason, case when p_mode = 'permanent' then 'admin_permanent' else 'admin_normal' end)
  where id = p_profile_id;

  return jsonb_build_object(
    'ok', true,
    'code', 'withdrawn',
    'mode', p_mode,
    'deleted_open_jobs', v_open_deleted,
    'old_photo_path', v_target.id_photo_path
  );
end;
$$;

revoke all on function public.admin_withdraw_member(uuid, text, text) from public;
grant execute on function public.admin_withdraw_member(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';

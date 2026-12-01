-- 누오서포트 보유 포인트 타 회원 이관
-- Supabase SQL Editor 또는 Management API로 이 파일 전체를 실행합니다. 다시 실행해도 안전(idempotent)합니다.
--
-- 1) point_transfers: 이관 내역 (송신·수신 회원 라벨 스냅샷 포함, 요청 키로 중복 처리 방지)
-- 2) lookup_point_recipient(p_email): 가입 이메일로 이관 가능한 수신 회원 표시명 확인
-- 3) transfer_points(...): 송신자 차감 · 수신자 적립 · 양측 point_transactions 원장 기록을 단일 트랜잭션으로 처리
--    원장 reason: point_transfer_out:<transfer_id> / point_transfer_in:<transfer_id>

create table if not exists public.point_transfers (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references public.profiles (id) on delete set null,
  recipient_id uuid references public.profiles (id) on delete set null,
  sender_label text not null,
  recipient_label text not null,
  amount integer not null,
  memo text,
  request_key uuid not null,
  sender_balance_after integer not null,
  created_at timestamptz not null default now(),
  constraint point_transfers_amount_positive check (amount > 0),
  constraint point_transfers_memo_len check (memo is null or char_length(memo) <= 100),
  constraint point_transfers_not_self check (sender_id is null or recipient_id is null or sender_id <> recipient_id)
);

create unique index if not exists point_transfers_sender_request_key
  on public.point_transfers (sender_id, request_key);
create index if not exists point_transfers_sender_idx
  on public.point_transfers (sender_id, created_at desc);
create index if not exists point_transfers_recipient_idx
  on public.point_transfers (recipient_id, created_at desc);

alter table public.point_transfers enable row level security;

drop policy if exists point_transfers_select on public.point_transfers;
create policy point_transfers_select on public.point_transfers
  for select using (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_admin_user());

revoke all on public.point_transfers from anon, authenticated;
grant select on public.point_transfers to authenticated;
grant all on public.point_transfers to service_role;

drop function if exists public.lookup_point_recipient(text);
create or replace function public.lookup_point_recipient(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles%rowtype;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select p.* into v_target from public.profiles p join auth.users u on u.id = p.id
  where lower(u.email) = lower(trim(p_email)) limit 1;
  if not found or v_target.withdrawn_at is not null or v_target.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_found');
  end if;
  if v_target.id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'self_transfer');
  end if;
  if v_target.status <> 'approved' then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_approved');
  end if;

  return jsonb_build_object(
    'ok', true,
    'label', public.profile_label(v_target.member_type, v_target.company_name, v_target.contact_name),
    'contact', left(v_target.contact_name, 1) || repeat('*', greatest(char_length(v_target.contact_name) - 1, 1))
  );
end;
$$;

revoke all on function public.lookup_point_recipient(text) from public, anon;
grant execute on function public.lookup_point_recipient(text) to authenticated;

drop function if exists public.transfer_points(text, integer, uuid, text);
create or replace function public.transfer_points(
  p_recipient_email text,
  p_amount integer,
  p_request_key uuid,
  p_memo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_recipient_id uuid;
  v_sender public.profiles%rowtype;
  v_recipient public.profiles%rowtype;
  v_existing public.point_transfers%rowtype;
  v_transfer_id uuid := gen_random_uuid();
  v_sender_after integer;
  v_recipient_after integer;
  v_sender_label text;
  v_recipient_label text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_request_key is null then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 1000000 then
    return jsonb_build_object('ok', false, 'code', 'bad_amount');
  end if;

  select u.id into v_recipient_id from auth.users u join public.profiles p on p.id = u.id
  where lower(u.email) = lower(trim(p_recipient_email)) limit 1;
  if v_recipient_id is null then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_found');
  end if;
  if v_recipient_id = v_uid then
    return jsonb_build_object('ok', false, 'code', 'self_transfer');
  end if;

  -- 교착 방지: 두 회원 행을 항상 id 순서로 잠급니다.
  perform 1 from public.profiles where id in (v_uid, v_recipient_id) order by id for update;

  select * into v_existing from public.point_transfers where sender_id = v_uid and request_key = p_request_key;
  if found then
    return jsonb_build_object('ok', true, 'code', 'duplicate', 'transfer_id', v_existing.id,
      'amount', v_existing.amount, 'balance_after', v_existing.sender_balance_after, 'recipient_label', v_existing.recipient_label);
  end if;

  select * into v_sender from public.profiles where id = v_uid;
  select * into v_recipient from public.profiles where id = v_recipient_id;

  if v_sender.id is null or v_sender.withdrawn_at is not null or v_sender.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'sender_inactive');
  end if;
  if v_sender.status <> 'approved' then
    return jsonb_build_object('ok', false, 'code', 'sender_not_approved');
  end if;
  if v_recipient.id is null or v_recipient.withdrawn_at is not null or v_recipient.base_location = '탈퇴회원' then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_found');
  end if;
  if v_recipient.status <> 'approved' then
    return jsonb_build_object('ok', false, 'code', 'recipient_not_approved');
  end if;
  if v_sender.points < p_amount then
    return jsonb_build_object('ok', false, 'code', 'insufficient_points', 'balance', v_sender.points);
  end if;

  v_sender_after := v_sender.points - p_amount;
  v_recipient_after := v_recipient.points + p_amount;
  v_sender_label := public.profile_label(v_sender.member_type, v_sender.company_name, v_sender.contact_name);
  v_recipient_label := public.profile_label(v_recipient.member_type, v_recipient.company_name, v_recipient.contact_name);

  update public.profiles set points = v_sender_after where id = v_uid;
  update public.profiles set points = v_recipient_after where id = v_recipient_id;

  insert into public.point_transfers (id, sender_id, recipient_id, sender_label, recipient_label, amount, memo, request_key, sender_balance_after)
  values (v_transfer_id, v_uid, v_recipient_id, v_sender_label, v_recipient_label, p_amount,
          nullif(left(trim(coalesce(p_memo, '')), 100), ''), p_request_key, v_sender_after);

  insert into public.point_transactions (profile_id, amount, balance_after, reason)
  values
    (v_uid, -p_amount, v_sender_after, 'point_transfer_out:' || v_transfer_id),
    (v_recipient_id, p_amount, v_recipient_after, 'point_transfer_in:' || v_transfer_id);

  return jsonb_build_object('ok', true, 'code', 'transferred', 'transfer_id', v_transfer_id,
    'amount', p_amount, 'balance_after', v_sender_after, 'recipient_label', v_recipient_label);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'duplicate_in_progress');
end;
$$;

revoke all on function public.transfer_points(text, integer, uuid, text) from public, anon;
grant execute on function public.transfer_points(text, integer, uuid, text) to authenticated;

notify pgrst, 'reload schema';

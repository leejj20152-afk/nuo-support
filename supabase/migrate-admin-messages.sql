-- 누오서포트(NUO Support) 건의·제안 및 관리자 1:1 / 전체 공지 쪽지 마이그레이션
-- 회원 ↔ 회원 간 댓글·채팅 없이, 회원 ↔ 관리자 텍스트 소통(1:1 및 관리자 전체 공지 일괄 발송)만 허용합니다.
-- Supabase SQL Editor에서 이 파일 전체를 1회 실행합니다. 다시 실행해도 안전(idempotent)합니다.

-- ---------------------------------------------------------------------------
-- 1. 텍스트 전용 쪽지 테이블 (public.admin_messages)
-- ---------------------------------------------------------------------------

create table if not exists public.admin_messages (
  id uuid primary key default gen_random_uuid(),
  member_profile_id uuid not null references public.profiles (id) on delete cascade,
  sender_profile_id uuid not null references public.profiles (id) on delete cascade,
  sender_role text not null,
  category text not null,
  title text not null,
  body text not null,
  parent_id uuid references public.admin_messages (id) on delete set null,
  broadcast_batch_id uuid,
  read_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  constraint admin_messages_sender_role_valid check (
    sender_role in ('member', 'admin')
  ),
  constraint admin_messages_category_valid check (
    category in ('건의사항', '제안사항', '이용문의', '관리자안내', '전체공지', '기타')
  ),
  constraint admin_messages_member_sender_match check (
    (
      sender_role = 'member'
      and sender_profile_id = member_profile_id
      and broadcast_batch_id is null
      and category in ('건의사항', '제안사항', '이용문의', '기타')
    )
    or (
      sender_role = 'admin'
    )
  ),
  constraint admin_messages_title_len check (
    char_length(btrim(title)) between 2 and 100
  ),
  constraint admin_messages_body_len check (
    char_length(btrim(body)) between 2 and 2000
  )
);

-- 기존 테이블이 이미 생성되어 있을 경우를 대비한 멱등 컬럼·제약 동기화
alter table public.admin_messages
  add column if not exists broadcast_batch_id uuid;

alter table public.admin_messages
  drop constraint if exists admin_messages_category_valid;

alter table public.admin_messages
  add constraint admin_messages_category_valid check (
    category in ('건의사항', '제안사항', '이용문의', '관리자안내', '전체공지', '기타')
  );

alter table public.admin_messages
  drop constraint if exists admin_messages_member_sender_match;

alter table public.admin_messages
  add constraint admin_messages_member_sender_match check (
    (
      sender_role = 'member'
      and sender_profile_id = member_profile_id
      and broadcast_batch_id is null
      and category in ('건의사항', '제안사항', '이용문의', '기타')
    )
    or (
      sender_role = 'admin'
    )
  );

create index if not exists admin_messages_member_created_idx
  on public.admin_messages (member_profile_id, created_at desc);

create index if not exists admin_messages_role_created_idx
  on public.admin_messages (sender_role, created_at desc);

create index if not exists admin_messages_unread_idx
  on public.admin_messages (member_profile_id, sender_role)
  where read_at is null;

create index if not exists admin_messages_parent_idx
  on public.admin_messages (parent_id)
  where parent_id is not null;

create index if not exists admin_messages_broadcast_batch_idx
  on public.admin_messages (broadcast_batch_id, created_at desc)
  where broadcast_batch_id is not null;

-- ---------------------------------------------------------------------------
-- 2. 열람 처리 전용 RPC (일반 회원은 본인이 수신한 관리자 쪽지의 read_at만 갱신 가능)
--    일반 회원의 직접 UPDATE 권한을 차단하여 제목·본문·수신자 변조를 원천 봉쇄합니다.
-- ---------------------------------------------------------------------------

create or replace function public.mark_admin_message_read(p_message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_admin_user();
  v_updated integer := 0;
begin
  if v_uid is null then
    return false;
  end if;

  if v_is_admin then
    update public.admin_messages
    set read_at = coalesce(read_at, now())
    where id = p_message_id
      and sender_role = 'member'
      and read_at is null;
    get diagnostics v_updated = row_count;
    return v_updated > 0;
  else
    update public.admin_messages
    set read_at = coalesce(read_at, now())
    where id = p_message_id
      and member_profile_id = v_uid
      and sender_role = 'admin'
      and read_at is null;
    get diagnostics v_updated = row_count;
    return v_updated > 0;
  end if;
end;
$$;

grant execute on function public.mark_admin_message_read(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. RLS 정책 (일반 회원 ↔ 일반 회원 간 쪽지 전송·열람 원천 차단)
-- ---------------------------------------------------------------------------

alter table public.admin_messages enable row level security;

-- 조회: 관리자는 전체 조회, 일반 회원은 오직 본인(member_profile_id = auth.uid()) 쪽지만 조회
drop policy if exists admin_messages_select on public.admin_messages;
create policy admin_messages_select on public.admin_messages
  for select to authenticated
  using (
    public.is_admin_user()
    or member_profile_id = auth.uid()
  );

-- 발송(INSERT):
-- 1) 관리자: sender_role = 'admin', sender_profile_id = auth.uid() 로 개별 승인 회원 발송/답장 및 전체 승인 회원 일괄 공지 발송 가능
-- 2) 일반 회원: 오직 본인 계정(member_profile_id = auth.uid() AND sender_profile_id = auth.uid(), sender_role = 'member')으로
--    관리자 앞으로만 발송 가능 (타 회원을 member_profile_id로 지정하거나 전체 공지를 발송하는 행위 원천 차단)
drop policy if exists admin_messages_insert on public.admin_messages;
create policy admin_messages_insert on public.admin_messages
  for insert to authenticated
  with check (
    (
      public.is_admin_user()
      and sender_role = 'admin'
      and sender_profile_id = auth.uid()
    )
    or (
      not public.is_admin_user()
      and sender_role = 'member'
      and member_profile_id = auth.uid()
      and sender_profile_id = auth.uid()
      and broadcast_batch_id is null
      and category in ('건의사항', '제안사항', '이용문의', '기타')
      and exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.withdrawn_at is null
      )
    )
  );

-- 수정(UPDATE): 관리자만 허용 (read_at / replied_at 관리용; 일반 회원은 mark_admin_message_read RPC만 허용)
drop policy if exists admin_messages_update on public.admin_messages;
create policy admin_messages_update on public.admin_messages
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

-- 삭제(DELETE): 관리자만 허용
drop policy if exists admin_messages_delete on public.admin_messages;
create policy admin_messages_delete on public.admin_messages
  for delete to authenticated
  using (public.is_admin_user());

grant select, insert, update, delete on public.admin_messages to authenticated;
grant all on public.admin_messages to service_role;

notify pgrst, 'reload schema';

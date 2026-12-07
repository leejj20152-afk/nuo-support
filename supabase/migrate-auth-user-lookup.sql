-- 로그인 실패 원인 구분용: 이메일로 auth 사용자 상태(인증 여부·차단 여부)를 조회합니다.
-- 서버(service_role)에서만 호출할 수 있으며 비밀번호·토큰 등 민감 값은 반환하지 않습니다.
create or replace function public.auth_user_by_email(p_email text)
returns table (id uuid, email_confirmed boolean, banned boolean)
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id,
         u.email_confirmed_at is not null,
         (u.banned_until is not null and u.banned_until > now())
  from auth.users u
  where lower(u.email) = lower(p_email)
  limit 1;
$$;

revoke all on function public.auth_user_by_email(text) from public, anon, authenticated;
grant execute on function public.auth_user_by_email(text) to service_role;

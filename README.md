# 누오서포트 (NUO Support)

전국 POS·키오스크·네트워크 업체와 프리랜서를 위한 현장 출동 매칭 모바일 웹앱입니다. 화면은 스마트폰 너비(`max-w-md`)에 맞추고, 홈 화면 추가가 되도록 PWA manifest와 아이콘을 포함합니다.

## 폴더 구조

```text
nuo-support/
├── app/
│   ├── page.tsx                 메인 (상·하단 배너, 승인 상태, 내 지역 의뢰)
│   ├── layout.tsx               모바일 프레임, PWA 메타
│   ├── manifest.ts              홈 화면 추가용 매니페스트
│   ├── login/                   로그인
│   ├── signup/                  회원 유형·활동 지역 가입
│   ├── me/                      내 정보, 로그아웃
│   ├── jobs/page.tsx            내 지역 의뢰 / 내가 올린 의뢰
│   ├── jobs/new/                의뢰 등록 (승인 회원)
│   ├── jobs/[id]/               수락 페이지. 선착순 1명
│   ├── admin/                   승인·거절, 배너 수정
│   └── actions/                 가입, 의뢰, 수락, 관리자 서버 액션
├── components/                  하단 탭, 지역 선택, 배너 슬롯, 승인 잠금
├── lib/
│   ├── solapi.ts                알림톡 발송. 키 없으면 dry-run
│   ├── matching.ts              지역+승인 회원 조회
│   ├── notifications.ts         의뢰 등록/수락 알림 문구
│   ├── regions.ts               시/도 · 시/군/구
│   └── supabase/                브라우저 세션용 서버 클라이언트, 서비스 롤
├── proxy.ts                     로그인 세션 쿠키 갱신
├── public/sw.js                 PWA 서비스 워커
├── public/icons/                192·512·애플 터치 아이콘
└── supabase/schema.sql          테이블, RLS, 선착순 RPC
```

## 준비

1. `cp .env.example .env.local` 후 Supabase URL, anon key, service role key를 넣습니다.
2. 신규 프로젝트는 Supabase SQL Editor에서 `supabase/schema.sql` 전체를 실행합니다. (기존 운영 프로젝트에 홈 슬라이드 광고·일반회원 기간제 광고 권한·`ad-media` 스토리지 버킷만 추가할 때는 `supabase/migrate-ads.sql`만 1회 실행합니다.)
3. 테스트가 빠르려면 Authentication → Email 의 Confirm email을 잠시 끕니다.
4. 관리자는 `ADMIN_EMAILS=관리자이메일` 로 지정합니다. 그 계정으로 로그인하면 승인 상태가 되고 `/admin`에 들어갑니다. 서비스 롤 키가 없으면 SQL로 직접 지정합니다.

```sql
update public.profiles
set is_admin = true, status = 'approved'
where id = '<auth.users.id>';
```

```bash
npm run dev
```

## 동작

- 가입 직후 `profiles.status`는 `pending`입니다. 트리거와 화면, RLS, `accept_job`이 모두 승인 전 등록·수락을 막습니다.
- 프리랜서 업체명은 `프리랜서`로 저장되고, 선착순 안내 이름은 담당자 이름을 씁니다.
- 의뢰 등록 시 `matching_members(시/도, 시/군/구)`가 그 지역을 활동 지역으로 둔 `approved` 회원만 고릅니다.
- 수락은 `accept_job` 한 트랜잭션에서 의뢰 행을 `FOR UPDATE`로 잠급니다. 먼저 잠근 사람만 `matched`가 되고, 이어서 들어온 호출은 `{이름}이/가 이미 수락하였습니다`를 받습니다.
- 연락처는 매칭된 의뢰자와 수락자(그리고 관리자)에게만 `get_job_detail`이 돌려줍니다.
- `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`, `SOLAPI_FROM`, `SOLAPI_PF_ID`, 템플릿 ID 중 하나라도 없으면 예외 없이 서버 콘솔에 `[solapi:dry-run]` 문구가 출력됩니다.

새 의뢰 알림 변수는 `#{가맹점명}` `#{업무희망일}` `#{의뢰유형}` `#{연락처}` `#{의뢰내용}` 입니다. 현재 템플릿에는 링크 변수가 없어 수락은 앱의 내 지역 의뢰로 들어갑니다. 수락 알림은 `#{수락자}` `#{담당자}` `#{연락처}` `#{지역}` `#{작업}` `#{링크}` 입니다. 완료·취소 알림은 템플릿 ID가 없으면 dry-run입니다.

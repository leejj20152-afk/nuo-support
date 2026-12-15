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
│   ├── jobs/[id]/               의뢰 상세·작업희망 신청·지원자 선택
│   ├── admin/                   승인·거절, 배너 수정
│   └── actions/                 가입, 의뢰, 수락, 관리자 서버 액션
├── components/                  하단 탭, 지역 선택, 배너 슬롯, 승인 잠금
├── lib/
│   ├── push.ts                  웹 푸시 발송(개별·일괄, 만료 구독 정리, 중복 방지)
│   ├── matching.ts              지역+승인 회원 조회
│   ├── notifications.ts         의뢰 등록/매칭/취소 앱 푸시 알림 문구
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
- 프리랜서 업체명은 `프리랜서`로 저장되고, 작업희망 목록 표시 이름은 담당자 이름을 씁니다.
- 의뢰 등록 시 `matching_members(시/도, 시/군/구)`가 그 지역을 활동 지역으로 둔 `approved` 회원만 고릅니다.
- 작업자의 `작업희망`은 `apply_for_job`으로 `job_applications`(pending)만 기록합니다. 지원자가 1명이어도 자동 매칭되지 않으며, 의뢰자가 `select_job_applicant`로 직접 선택할 때만 `matched` 전환과 매칭 완료 알림이 발생합니다. 선착순 `accept_job`은 `supabase/migrate-disable-instant-accept.sql`로 실행 권한이 회수됩니다.
- 지원자는 매칭 확정 전(pending·의뢰 open)에만 cancel_job_application으로 본인 지원을 취소(삭제)할 수 있으며, 이 함수는 supabase/migrate-cancel-job-application.sql을 SQL Editor에서 1회 실행해 반영합니다(미반영이어도 서버 액션 보조 경로로 동작). 매칭 확정 시 선정되지 않은 지원자에게는 매칭이 마감되었습니다 푸시가 발송됩니다.
- 연락처는 매칭된 의뢰자와 수락자(그리고 관리자)에게만 `get_job_detail`이 돌려줍니다.
- 의뢰 알림은 **앱 푸시(웹 푸시)로만** 전달되며 무료입니다. 의뢰를 등록하면 해당 지역(시/도·시/군/구)을 활동 지역으로 둔 `approved`·수행/모두 목적 회원 중 의뢰 요청시각이 본인 활동 요일·시간대에 포함되는 회원 전원(의뢰자 본인 제외, 인원 제한 없음)에게 푸시가 발송됩니다. 푸시 발송은 응답 이후(`after()`)에 처리되어 발송 실패가 의뢰 등록·상태 변경을 되돌리지 않습니다.
- 알림을 받으려면 회원이 기기에서 푸시 알림 허용을 켜야 합니다(`내 정보 > 푸시 알림`). 구독은 `push_subscriptions`에 저장되고, 404/410/401/403 응답을 받은 만료 구독은 자동 삭제됩니다.

### 푸시 알림 설정

`npx web-push generate-vapid-keys` 로 키를 만들어 아래 환경변수를 설정합니다. 값은 저장소에 커밋하지 않습니다.

| 키 | 역할 |
| --- | --- |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | 웹 푸시 VAPID 키. 없으면 푸시를 보내지 않고 서버 로그에 오류만 남깁니다(의뢰 등록은 정상) |
| `VAPID_SUBJECT` | (선택) `mailto:` 또는 `https:` 주소. 미지정 시 앱 URL 사용 |

- `lib/push.ts`의 `sendPushToProfiles` 가 구독을 묶음 조회하고 동시 실행 수를 제한해 발송하며, 기기별 오류를 격리합니다. 수신 대상이 0명이어도 예외 없이 종료합니다.
- 같은 의뢰·같은 사유의 중복 호출은 같은 회원에게 다시 보내지 않습니다(서버 인스턴스 단위 보호 + 기기 알림 `tag` 병합).
- 과거 알림톡·포인트 기능의 DB 컬럼/테이블(`profiles.points`, `point_transactions` 등)은 이력 보존을 위해 남겨 두었으며 앱에서는 사용하지 않습니다.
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
- 작업자의 `작업희망`은 `apply_for_job`으로 `job_applications`(pending)만 기록합니다. 지원자가 1명이어도 자동 매칭되지 않으며, 의뢰자가 `select_job_applicant`로 직접 선택할 때만 `matched` 전환과 매칭 완료 알림이 발생합니다. 선착순 `accept_job`은 `supabase/migrate-disable-instant-accept.sql`로 실행 권한이 회수됩니다.
- 연락처는 매칭된 의뢰자와 수락자(그리고 관리자)에게만 `get_job_detail`이 돌려줍니다.
- `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`, `SOLAPI_FROM` 중 하나라도 없으면 예외 없이 서버 콘솔에 `[solapi:dry-run]` 문구가 출력됩니다.

### 알림톡 템플릿

템플릿 원문(본문·변수·버튼)은 `lib/alimtalk-templates.ts` 한 곳에서 관리합니다.

| 용도 | 환경변수 | 변수 |
| --- | --- | --- |
| 신규 의뢰 접수 | `SOLAPI_NUO_TPL_JOB_OPEN` | `#{의뢰업체}` `#{연락처}` `#{의뢰지역}` `#{작업희망일}` `#{의뢰유형}` `#{의뢰내용}` `#{의뢰금액}` `#{의뢰번호}` |
| 작업자 매칭 완료 | `SOLAPI_NUO_TPL_JOB_MATCHED` | `#{의뢰업체명}` `#{의뢰자전화번호}` `#{의뢰자명}` `#{작업희망자명}` `#{의뢰번호}` |

두 템플릿 모두 본문 하단과 `의뢰 상세 보기` 웹링크 버튼에 `https://nuo.positkorea.co.kr/jobs/#{의뢰번호}` 가 들어갑니다.

발송 직전 솔라피에서 템플릿을 조회해 `SOLAPI_NUO_PF_ID` 채널 소속이고 `APPROVED` 이며 본문이 `lib/alimtalk-templates.ts` 와 같을 때만 알림톡으로 보냅니다. 새 템플릿이 미승인·구버전이면 같은 본문을 LMS로 대체 발송합니다(`SOLAPI_LMS_FALLBACK=off` 로 끌 수 있음). 완료·취소 알림은 승인 템플릿이 없어 서버 로그로만 남습니다.

```bash
node scripts/solapi-templates.mjs list            # 등록 템플릿·승인 상태·변수 조회 (ID 마스킹)
node scripts/solapi-templates.mjs create open     # 원문으로 템플릿 등록, ID는 .env.solapi-nuo-open 에 저장
node scripts/solapi-templates.mjs inspect open    # 카카오 검수 요청
```

#### 채널·템플릿 분리 (포스IT코리아 채널 사용 금지)

| 키 | 역할 |
| --- | --- |
| `SOLAPI_API_KEY`, `SOLAPI_API_SECRET` | 솔라피 API 인증. 없으면 dry-run |
| `SOLAPI_FROM` | 발신번호(숫자만). 없으면 dry-run |
| `SOLAPI_NUO_PF_ID` | **누오서포트 전용** 카카오 발신프로필 ID |
| `SOLAPI_NUO_TPL_JOB_OPEN` | 위 채널에서 승인된 신규 의뢰 접수 템플릿 ID (의뢰 등록·요청중 금액 조정 재발송·매칭 취소 재공개에 사용) |
| `SOLAPI_NUO_TPL_JOB_MATCHED` | 위 채널에서 승인된 작업자 매칭 완료 템플릿 ID |
| `SOLAPI_BLOCKED_PF_IDS`, `SOLAPI_BLOCKED_TEMPLATE_IDS` | (선택) 사용 금지 채널/템플릿 ID 목록(쉼표). 새 설정과 같으면 발송 차단 |
| `SOLAPI_LMS_FALLBACK` | `off` 면 새 템플릿 미승인·거절 시 LMS 대체 발송 안 함 |

- 기존 `SOLAPI_PF_ID`, `SOLAPI_TPL_JOB_*` 는 더 이상 발송에 쓰이지 않습니다. 남아 있어도 새 키 값과 같으면 차단하는 비교용으로만 읽습니다.
- `SOLAPI_NUO_PF_ID` / `SOLAPI_NUO_TPL_JOB_*` 가 비었거나 구 채널·구 템플릿과 같거나 템플릿이 다른 채널 소속이면 알림톡·LMS 모두 보내지 않고 `[solapi] ... 알림톡 발송 차단` 오류 로그를 남깁니다. 이때 의뢰 등록은 유지되며 선차감된 건당 30P는 즉시 환불됩니다.
- 요청중 의뢰 금액 조정 후 재발송도 같은 `open` 템플릿·변수로 동작하고, 실제 발송 성공 건만 건당 30P가 차감됩니다.
```

import { PageHeader } from "@/components/ui";

export function SetupGuide({ schemaMissing = false }: { schemaMissing?: boolean }) {
  return (
    <div className="pb-8">
      <PageHeader
        title="연결 후 시작할 수 있습니다"
        description={
          schemaMissing
            ? "Supabase에는 접속했지만 테이블이 없습니다. SQL Editor에서 schema.sql을 실행해 주세요."
            : "누오서포트는 Supabase 인증과 데이터베이스가 연결된 뒤에 가입·의뢰·작업희망 신청·매칭이 동작합니다."
        }
      />
      <ol className="space-y-3 px-4 pt-4 text-sm leading-6 text-[#122033]">
        <li className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          1. <code className="font-semibold text-[#092044]">.env.local</code>에 Supabase URL과 anon key를 설정합니다.
        </li>
        <li className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          2. <code className="font-semibold text-[#092044]">supabase/schema.sql</code> 전체를 SQL Editor에서 실행합니다.
        </li>
        <li className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          3. VAPID 키(VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)가 비어 있으면 앱 푸시 알림이 발송되지 않습니다.
        </li>
      </ol>
    </div>
  );
}

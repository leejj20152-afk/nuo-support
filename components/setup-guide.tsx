export function SetupGuide({ schemaMissing = false }: { schemaMissing?: boolean }) {
  return (
    <div className="px-5 py-6">
      <p className="text-[11px] font-bold tracking-[0.16em] text-navy">NUO SUPPORT</p>
      <h1 className="mt-2 text-2xl font-extrabold">연결 후 시작할 수 있습니다</h1>
      <p className="mt-3 text-sm leading-6 text-mute">
        {schemaMissing
          ? "Supabase에는 접속했지만 테이블이 없습니다. SQL Editor에서 schema.sql을 실행해 주세요."
          : "누오서포트는 Supabase 인증과 데이터베이스가 연결된 뒤에 가입·의뢰·선착순 수락이 동작합니다."}
      </p>
      <ol className="mt-5 space-y-3 text-sm leading-6">
        <li className="rounded-2xl bg-white p-4">1. nuo-support/.env.local에 Supabase URL과 anon key를 넣습니다.</li>
        <li className="rounded-2xl bg-white p-4">2. supabase/schema.sql 전체를 SQL Editor에서 실행합니다.</li>
        <li className="rounded-2xl bg-white p-4">3. 알림톡은 키가 비어 있으면 서버 콘솔 dry-run으로 출력됩니다.</li>
      </ol>
    </div>
  );
}

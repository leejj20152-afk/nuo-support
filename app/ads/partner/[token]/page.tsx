import { notFound } from "next/navigation";
import { PartnerBannerEditor } from "@/app/ads/partner/[token]/partner-editor";
import { Notice } from "@/components/ui";
import { formatDateDot } from "@/lib/format";
import { getPartnerEditorState } from "@/lib/partner-ads";
import { placementSlotLabel } from "@/lib/partner-link-status";

export const metadata = {
  title: "제휴 배너 수정",
  robots: { index: false, follow: false },
};

export default async function PartnerAdEditPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const state = await getPartnerEditorState(token);

  if (state.schemaMissing) {
    return (
      <main className="min-h-full bg-[#f8fafc] px-4 py-8">
        <Notice tone="warn">제휴 편집 링크 기능이 아직 준비되지 않았습니다.</Notice>
      </main>
    );
  }

  if (state.access === "invalid" || !state.link) notFound();

  const period = `${formatDateDot(state.link.starts_at)} ~ ${formatDateDot(state.link.expires_at)}`;

  return (
    <main className="min-h-full bg-[#f8fafc] px-4 py-6 pb-10">
      <div className="mx-auto max-w-lg space-y-4">
        <header className="rounded-2xl border border-[#e3eaf0] bg-white px-4 py-4">
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">제휴사 배너 수정</p>
          <h1 className="mt-2 text-lg font-extrabold text-[#092044]">{state.link.partner_name}</h1>
          <p className="mt-1 text-sm text-[#5c6d7e]">
            {placementSlotLabel(state.link.placement, state.link.slot_order)} · {state.link.category}
          </p>
          <p className="mt-1 text-xs font-bold text-[#092044]">게재 기간 {period}</p>
        </header>

        {state.access === "disabled" ? (
          <Notice tone="danger">이 편집 링크는 사용할 수 없습니다. 배정된 배너 외의 화면에는 접근할 수 없습니다.</Notice>
        ) : null}

        {state.access === "expired" ? (
          <Notice tone="danger">
            게재 기간이 만료되어 등록·수정이 차단되었습니다. 만료된 배너는 홈, 마켓, 내 의뢰에 노출되지 않습니다.
            기간 연장은 누오 관리자에게 요청해 주세요.
          </Notice>
        ) : null}

        {state.access === "pending" ? (
          <Notice tone="warn">
            게재 기간이 {formatDateDot(state.link.starts_at)}에 시작됩니다. 시작 전에는 이미지를 등록하거나 문구를 수정할 수 없습니다.
          </Notice>
        ) : null}

        {state.access === "active" && state.draft ? (
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-4">
            <PartnerBannerEditor token={token} initial={state.draft} />
          </section>
        ) : null}
      </div>
    </main>
  );
}

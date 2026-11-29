import Link from "next/link";
import { PageHeader } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="pb-8">
      <PageHeader title="페이지를 찾지 못했습니다" description="요청하신 경로가 변경되었거나 존재하지 않습니다." />
      <div className="px-4 pt-4">
        <div className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <p className="text-sm leading-6 text-[#5c6d7e]">
            하단 탭 메뉴 또는 아래 버튼을 눌러 홈 화면으로 이동해 주세요.
          </p>
          <Link
            href="/"
            className="mt-4 flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163]"
          >
            홈으로 이동
          </Link>
        </div>
      </div>
    </div>
  );
}

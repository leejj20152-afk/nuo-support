import Link from "next/link";

export default function NotFound() {
  return (
    <div className="px-5 py-16">
      <p className="text-[11px] font-bold tracking-[0.16em] text-navy">NUO SUPPORT</p>
      <h1 className="mt-2 text-2xl font-extrabold">페이지를 찾지 못했습니다</h1>
      <Link href="/" className="mt-6 flex h-12 items-center justify-center rounded-2xl bg-navy text-sm font-bold text-white">
        홈으로
      </Link>
    </div>
  );
}

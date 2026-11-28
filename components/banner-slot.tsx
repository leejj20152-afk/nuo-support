import type { Banner } from "@/lib/types";

export function BannerSlot({ banner }: { banner: Banner | null }) {
  if (!banner?.active) return null;
  const title = banner.title.trim();
  const body = banner.body.trim();
  if (!title && !body && !banner.image_url) return null;

  const content = (
    <div className="overflow-hidden rounded-2xl border border-amber/30 bg-[#fff7f0]">
      {banner.image_url ? (
        // 관리자가 넣은 외부 광고 이미지라 next/image 도메인 목록에 넣지 않습니다.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={banner.image_url} alt="" className="h-24 w-full object-cover" />
      ) : null}
      <div className="px-4 py-3">
        <p className="text-[11px] font-bold tracking-wide text-amber-2">AD</p>
        {title ? <p className="mt-0.5 text-sm font-bold text-ink">{title}</p> : null}
        {body ? <p className="mt-1 text-sm leading-5 text-mute">{body}</p> : null}
      </div>
    </div>
  );

  if (!banner.link_url) return content;
  return (
    <a href={banner.link_url} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}

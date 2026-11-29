import type { Banner } from "@/lib/types";

export function BannerSlot({ banner }: { banner: Banner | null }) {
  if (!banner?.active) return null;
  const title = banner.title.trim();
  const body = banner.body.trim();
  if (!title && !body && !banner.image_url) return null;

  const content = (
    <div className="overflow-hidden rounded-2xl border border-[#dfe6ee] bg-white shadow-[0_2px_8px_rgba(9,32,68,0.04)]">
      {banner.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={banner.image_url} alt="" className="h-24 w-full object-cover" />
      ) : null}
      <div className="px-4 py-3">
        <span className="inline-flex rounded border border-[#c89516]/35 bg-[#fdf8ed] px-2 py-0.5 text-[10px] font-bold text-[#092044]">
          공지·안내
        </span>
        {title ? <p className="mt-1.5 text-sm font-bold text-[#092044]">{title}</p> : null}
        {body ? <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">{body}</p> : null}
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

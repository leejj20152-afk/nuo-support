"use client";

import { useState } from "react";

export function DirectTradeSellerAvatar({
  sellerId,
  label,
  hasLogo,
}: {
  sellerId: string;
  label: string;
  hasLogo: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const initials = label.trim().slice(0, 2) || "회원";

  if (hasLogo && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/rank-logo/${sellerId}`}
        alt=""
        className="h-12 w-12 shrink-0 rounded-xl border border-[#e3eaf0] bg-white object-cover"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#e3eaf0] bg-[#f8fafc] text-sm font-extrabold text-[#092044]"
    >
      {initials}
    </div>
  );
}

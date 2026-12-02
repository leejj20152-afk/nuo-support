export type PartnerAccess = "active" | "pending" | "expired" | "disabled";

export function isPartnerToken(value: string) {
  return /^[A-Za-z0-9_-]{43,80}$/.test(value);
}

export function partnerAccessStatus(
  link: { enabled: boolean; starts_at: string; expires_at: string },
  nowMs = Date.now(),
): PartnerAccess {
  if (!link.enabled) return "disabled";
  const startsMs = Date.parse(link.starts_at);
  const expiresMs = Date.parse(link.expires_at);
  if (Number.isNaN(startsMs) || Number.isNaN(expiresMs) || expiresMs <= startsMs) return "expired";
  if (expiresMs <= nowMs) return "expired";
  if (startsMs > nowMs) return "pending";
  return "active";
}

export function placementSlotLabel(placement: "home" | "market" | "jobs", slotOrder: number) {
  if (placement === "jobs") return `내 의뢰 ${slotOrder}번`;
  if (placement === "market") return `마켓 ${slotOrder}번`;
  return `홈 ${slotOrder}번`;
}

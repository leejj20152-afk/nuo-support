export function isServiceApproved(
  profile:
    | {
        status?: string | null;
        is_admin?: boolean | null;
        suspended_at?: string | null;
      }
    | null
    | undefined,
) {
  if (!profile || profile.suspended_at) return false;
  return profile.status === "approved" || Boolean(profile.is_admin);
}

export function isDirectTradeSellerVisible(seller: {
  status?: string | null;
  is_admin?: boolean | null;
  withdrawn_at?: string | null;
  suspended_at?: string | null;
} | null) {
  if (!seller || seller.withdrawn_at || seller.suspended_at) return false;
  return seller.status === "approved" || Boolean(seller.is_admin);
}

import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeBusinessNumber } from "@/lib/format";

export type AdminSuspensionFields = {
  suspended_at: string | null;
  suspended_reason: string | null;
  suspended_by: string | null;
  prior_suspension_match: boolean;
};

function digitsOnly(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "");
}

export async function loadAdminSuspensionOverlay(
  members: Array<{
    id: string;
    phone: string;
    business_number?: string | null;
    status: string;
  }>,
): Promise<Map<string, AdminSuspensionFields>> {
  const overlay = new Map<string, AdminSuspensionFields>();
  const admin = createAdminClient();
  if (!admin || members.length === 0) return overlay;

  const ids = members.map((member) => member.id);
  const { data: profileRows, error: profileError } = await admin
    .from("profiles")
    .select("id, suspended_at, suspended_reason, suspended_by")
    .in("id", ids);

  if (profileError) {
    if (
      profileError.code !== "42703" &&
      profileError.code !== "PGRST204" &&
      !profileError.message.includes("suspended_")
    ) {
      console.error(`[admin] 이용정지 상태 조회 실패 (${profileError.message})`);
    }
    return overlay;
  }

  for (const row of (profileRows ?? []) as Array<{
    id: string;
    suspended_at?: string | null;
    suspended_reason?: string | null;
    suspended_by?: string | null;
  }>) {
    overlay.set(row.id, {
      suspended_at: row.suspended_at ?? null,
      suspended_reason: row.suspended_reason ?? null,
      suspended_by: row.suspended_by ?? null,
      prior_suspension_match: false,
    });
  }

  const pending = members.filter((member) => member.status === "pending");
  if (pending.length === 0) return overlay;

  const { data: historyRows, error: historyError } = await admin
    .from("member_suspension_history")
    .select("phone, business_number");

  if (historyError) {
    if (
      historyError.code !== "42P01" &&
      historyError.code !== "PGRST205" &&
      !historyError.message.includes("member_suspension_history")
    ) {
      console.error(`[admin] 이용정지 이력 조회 실패 (${historyError.message})`);
    }
    return overlay;
  }

  const phones = new Set<string>();
  const businesses = new Set<string>();
  for (const row of (historyRows ?? []) as Array<{
    phone?: string | null;
    business_number?: string | null;
  }>) {
    const phone = digitsOnly(row.phone);
    if (phone) phones.add(phone);
    const business = normalizeBusinessNumber(row.business_number ?? "");
    if (business.length === 10) businesses.add(business);
  }

  for (const member of pending) {
    const current = overlay.get(member.id) ?? {
      suspended_at: null,
      suspended_reason: null,
      suspended_by: null,
      prior_suspension_match: false,
    };
    const phoneMatch = phones.has(digitsOnly(member.phone));
    const business = normalizeBusinessNumber(member.business_number ?? "");
    const businessMatch = business.length === 10 && businesses.has(business);
    overlay.set(member.id, {
      ...current,
      prior_suspension_match: phoneMatch || businessMatch,
    });
  }

  return overlay;
}

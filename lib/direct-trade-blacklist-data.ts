import "server-only";

import { displayLabel, formatPhone, maskPhoneMiddle, shortSido } from "@/lib/format";
import type {
  DirectTradeBlacklistItem,
  DirectTradeBlacklistMemberHit,
} from "@/lib/direct-trade-blacklist";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { MemberType } from "@/lib/types";

const UUID_RE = /^[0-9a-f-]{36}$/i;

type RawBlacklistRow = {
  id: string;
  profile_id: string | null;
  company_name: string;
  person_name: string | null;
  region: string | null;
  phone: string | null;
  mask_phone: boolean | null;
  incident_date: string | null;
  reason: string;
  created_at: string;
};

export function isDirectTradeBlacklistTableMissing(message: string, code?: string) {
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("direct_trade_blacklist")
  );
}

function displayPhone(phone: string, maskPhone: boolean) {
  const trimmed = phone.trim();
  if (!trimmed) return "";
  return maskPhone ? maskPhoneMiddle(trimmed) : formatPhone(trimmed) || trimmed;
}

function mapBlacklistRow(row: RawBlacklistRow, includeRawPhone: boolean): DirectTradeBlacklistItem {
  const phone = (row.phone ?? "").trim();
  const maskPhone = row.mask_phone !== false;
  return {
    id: row.id,
    profileId: row.profile_id,
    companyName: row.company_name.trim() || "업체",
    personName: (row.person_name ?? "").trim(),
    region: (row.region ?? "").trim(),
    phoneDisplay: displayPhone(phone, maskPhone),
    phoneRaw: includeRawPhone ? phone : undefined,
    maskPhone,
    incidentDate: row.incident_date,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

export async function listDirectTradeBlacklist(options: {
  approved: boolean;
  isAdmin: boolean;
}): Promise<{
  items: DirectTradeBlacklistItem[];
  count: number;
  schemaReady: boolean;
  error: string | null;
}> {
  if (!options.approved && !options.isAdmin) {
    return { items: [], count: 0, schemaReady: true, error: null };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("direct_trade_blacklist")
    .select(
      "id, profile_id, company_name, person_name, region, phone, mask_phone, incident_date, reason, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(300);

  if (error) {
    if (isDirectTradeBlacklistTableMissing(error.message, error.code)) {
      return { items: [], count: 0, schemaReady: false, error: null };
    }
    console.error(`[direct-trade] 거래주의 목록 조회 실패 (${error.message})`);
    return {
      items: [],
      count: 0,
      schemaReady: true,
      error: "거래주의 업체 목록을 불러오지 못했습니다.",
    };
  }

  const items = ((data ?? []) as RawBlacklistRow[]).map((row) =>
    mapBlacklistRow(row, options.isAdmin),
  );
  return { items, count: items.length, schemaReady: true, error: null };
}

export async function isSellerOnDirectTradeBlacklist(sellerId: string): Promise<boolean> {
  if (!UUID_RE.test(sellerId)) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("direct_trade_blacklist")
    .select("id")
    .eq("profile_id", sellerId)
    .limit(1);

  if (error) {
    if (!isDirectTradeBlacklistTableMissing(error.message, error.code)) {
      console.error(`[direct-trade] 거래주의 판매자 조회 실패 (${error.message})`);
    }
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

export async function searchDirectTradeBlacklistMembers(
  query: string,
): Promise<DirectTradeBlacklistMemberHit[]> {
  const admin = createAdminClient();
  if (!admin) return [];

  const q = query.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
  if (q.length < 1) return [];

  const digits = q.replace(/\D/g, "");
  let request = admin
    .from("profiles")
    .select("id, member_type, company_name, contact_name, phone, status, withdrawn_at")
    .is("withdrawn_at", null)
    .neq("base_location", "탈퇴회원")
    .limit(20);

  if (digits.length >= 4) {
    request = request.or(
      `company_name.ilike.%${q}%,contact_name.ilike.%${q}%,phone.ilike.%${digits}%`,
    );
  } else {
    request = request.or(`company_name.ilike.%${q}%,contact_name.ilike.%${q}%`);
  }

  const { data, error } = await request;
  if (error) {
    console.error(`[direct-trade] 거래주의 회원 검색 실패 (${error.message})`);
    return [];
  }

  const rows = (data ?? []) as Array<{
    id: string;
    member_type: MemberType;
    company_name: string;
    contact_name: string;
    phone: string | null;
  }>;
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const { data: regionRows } = await admin
    .from("profile_regions")
    .select("profile_id, sido")
    .in("profile_id", ids);

  const regionMap = new Map<string, string[]>();
  for (const row of (regionRows ?? []) as Array<{ profile_id: string; sido: string }>) {
    const short = shortSido(row.sido);
    if (!short) continue;
    const list = regionMap.get(row.profile_id) ?? [];
    if (!list.includes(short)) list.push(short);
    regionMap.set(row.profile_id, list);
  }

  return rows.map((row) => {
    const regions = regionMap.get(row.id) ?? [];
    const region =
      regions.length <= 3
        ? regions.join(" · ")
        : `${regions.slice(0, 3).join(" · ")} 외 ${regions.length - 3}곳`;
    return {
      id: row.id,
      companyName: (row.company_name ?? "").trim(),
      personName: (row.contact_name ?? "").trim(),
      region,
      phone: (row.phone ?? "").trim(),
      label: displayLabel(row.member_type, row.company_name, row.contact_name),
    };
  });
}

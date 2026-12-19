"use server";

import { revalidatePath } from "next/cache";
import {
  searchDirectTradeBlacklistMembers,
} from "@/lib/direct-trade-blacklist-data";
import type {
  DirectTradeBlacklistMemberHit,
  DirectTradeBlacklistSaveInput,
} from "@/lib/direct-trade-blacklist";
import { normalizePhone } from "@/lib/format";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f-]{36}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function requireAdmin() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 거래주의 업체를 등록·수정할 수 있습니다." };
  }
  return { ok: true as const, userId: session.user.id };
}

function validateSaveInput(input: DirectTradeBlacklistSaveInput) {
  const companyName = (input.companyName ?? "").replace(/\s+/g, " ").trim();
  if (companyName.length < 1 || companyName.length > 80) {
    return { ok: false as const, message: "업체명은 1자 이상 80자 이하로 입력해 주세요." };
  }

  const personName = (input.personName ?? "").replace(/\s+/g, " ").trim();
  if (personName.length > 40) {
    return { ok: false as const, message: "대표자/이름은 40자 이하로 입력해 주세요." };
  }

  const region = (input.region ?? "").replace(/\s+/g, " ").trim();
  if (region.length > 80) {
    return { ok: false as const, message: "지역은 80자 이하로 입력해 주세요." };
  }

  const phoneDigits = normalizePhone(input.phone ?? "");
  if (phoneDigits && (phoneDigits.length < 8 || phoneDigits.length > 12)) {
    return { ok: false as const, message: "연락처 형식이 올바르지 않습니다." };
  }

  const incidentDate = (input.incidentDate ?? "").trim();
  if (incidentDate && !DATE_RE.test(incidentDate)) {
    return { ok: false as const, message: "사고 발생일 형식이 올바르지 않습니다." };
  }

  const reason = (input.reason ?? "").trim();
  if (reason.length < 2 || reason.length > 2000) {
    return { ok: false as const, message: "사유/내용은 2자 이상 2,000자 이하로 입력해 주세요." };
  }

  const profileId =
    typeof input.profileId === "string" && UUID_RE.test(input.profileId) ? input.profileId : null;

  return {
    ok: true as const,
    payload: {
      profile_id: profileId,
      company_name: companyName,
      person_name: personName,
      region,
      phone: phoneDigits,
      mask_phone: input.maskPhone !== false,
      incident_date: incidentDate || null,
      reason,
    },
  };
}

export async function searchDirectTradeBlacklistMemberAction(query: string): Promise<{
  ok: boolean;
  members: DirectTradeBlacklistMemberHit[];
  message?: string;
}> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, members: [], message: admin.message };
  const members = await searchDirectTradeBlacklistMembers(query);
  return { ok: true, members };
}

export async function saveDirectTradeBlacklistEntry(input: DirectTradeBlacklistSaveInput) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, message: admin.message };

  const checked = validateSaveInput(input);
  if (!checked.ok) return { ok: false as const, message: checked.message };

  const supabase = await createClient();

  if (input.id) {
    if (!UUID_RE.test(input.id)) {
      return { ok: false as const, message: "수정할 거래주의 업체를 찾지 못했습니다." };
    }
    const { error } = await supabase
      .from("direct_trade_blacklist")
      .update(checked.payload)
      .eq("id", input.id);
    if (error) {
      console.error(`[direct-trade] 거래주의 수정 실패 (${error.message})`);
      return { ok: false as const, message: "거래주의 업체를 수정하지 못했습니다." };
    }
  } else {
    const { error } = await supabase.from("direct_trade_blacklist").insert({
      ...checked.payload,
      created_by: admin.userId,
    });
    if (error) {
      console.error(`[direct-trade] 거래주의 등록 실패 (${error.message})`);
      return { ok: false as const, message: "거래주의 업체를 등록하지 못했습니다." };
    }
  }

  revalidatePath("/market-direct");
  revalidatePath("/market-direct", "layout");
  return { ok: true as const };
}

export async function deleteDirectTradeBlacklistEntry(id: string) {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false as const, message: admin.message };
  if (!UUID_RE.test(id)) {
    return { ok: false as const, message: "해제할 거래주의 업체를 찾지 못했습니다." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("direct_trade_blacklist").delete().eq("id", id);
  if (error) {
    console.error(`[direct-trade] 거래주의 삭제 실패 (${error.message})`);
    return { ok: false as const, message: "거래주의 업체를 해제하지 못했습니다." };
  }

  revalidatePath("/market-direct");
  revalidatePath("/market-direct", "layout");
  return { ok: true as const };
}

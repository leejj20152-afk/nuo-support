import "server-only";

import { CREW_LIABILITY_STATEMENT, type CrewMemberRecord, type CrewStatus, type RegisteredBusinessHit } from "@/lib/crew";
import { normalizeBusinessNumber } from "@/lib/format";
import type { Region } from "@/lib/regions";
import { createAdminClient } from "@/lib/supabase/admin";

type OwnerRow = {
  id: string;
  company_name: string;
  business_number: string;
  company_phone?: string | null;
  postcode?: string | null;
  company_address?: string | null;
  company_address_detail?: string | null;
  base_location?: string | null;
};

export type BusinessOwnerDetails = RegisteredBusinessHit & {
  companyPhone: string | null;
  postcode: string | null;
  companyAddress: string | null;
  companyAddressDetail: string | null;
  baseLocation: string;
};

function adminOrNull() {
  return createAdminClient();
}

export async function findActiveBusinessOwner(businessNumber: string): Promise<BusinessOwnerDetails | null> {
  const digits = normalizeBusinessNumber(businessNumber);
  if (!/^\d{10}$/.test(digits)) return null;
  const admin = adminOrNull();
  if (!admin) return null;
  const { data, error } = await admin
    .from("profiles")
    .select(
      "id, company_name, business_number, company_phone, postcode, company_address, company_address_detail, base_location",
    )
    .eq("business_number", digits)
    .is("withdrawn_at", null)
    .maybeSingle();
  if (error || !data?.business_number) return null;
  const row = data as OwnerRow;
  return {
    ownerId: row.id,
    companyName: row.company_name,
    businessNumber: row.business_number,
    companyPhone: row.company_phone?.replace(/\D/g, "") || null,
    postcode: row.postcode ?? null,
    companyAddress: row.company_address ?? null,
    companyAddressDetail: row.company_address_detail ?? null,
    baseLocation: row.base_location ?? "",
  };
}

/**
 * 연대 가입자는 활동 지역을 따로 고르지 않으므로 소속 사업자(최초 가입자)의 활동 지역을 그대로 물려받습니다.
 * (가입 트리거가 활동 지역 1곳 이상을 요구합니다. 가입 후 내 정보에서 바꿀 수 있습니다.)
 */
export async function listOwnerRegions(ownerId: string): Promise<Region[]> {
  const admin = adminOrNull();
  if (!admin) return [];
  const { data, error } = await admin
    .from("profile_regions")
    .select("sido, sigungu")
    .eq("profile_id", ownerId)
    .limit(300);
  if (error) {
    console.error(
      `[crew] 소속 사업자 활동 지역 조회 실패 code=${error.code} message=${error.message} details=${error.details ?? ""} hint=${error.hint ?? ""} owner=${ownerId}`,
    );
    return [];
  }
  return (data ?? []) as Region[];
}

export async function searchRegisteredBusinesses(query: string): Promise<RegisteredBusinessHit[]> {
  const admin = adminOrNull();
  if (!admin) return [];
  const trimmed = query.trim();
  const digits = normalizeBusinessNumber(trimmed);
  const safeName = trimmed.slice(0, 40).replace(/[%_]/g, "");
  if (!/^\d{10}$/.test(digits) && safeName.length < 2) return [];
  let request = admin
    .from("profiles")
    .select("id, company_name, business_number")
    .eq("member_type", "company")
    .is("withdrawn_at", null)
    .not("business_number", "is", null)
    .limit(8);
  request = /^\d{10}$/.test(digits)
    ? request.eq("business_number", digits)
    : request.ilike("company_name", `%${safeName}%`);
  const { data, error } = await request;
  if (error || !data) return [];
  return (data as OwnerRow[])
    .filter((row) => row.business_number)
    .map((row) => ({
      ownerId: row.id,
      companyName: row.company_name,
      businessNumber: row.business_number,
    }));
}

export async function insertCrewMembership(input: {
  ownerId: string;
  memberId: string;
  businessNumber: string;
  jobTitle: string;
}) {
  const admin = adminOrNull();
  if (!admin) return { ok: false as const, message: "연대 가입을 저장하지 못했습니다." };
  const { error } = await admin.from("business_crew_members").insert({
    owner_profile_id: input.ownerId,
    member_profile_id: input.memberId,
    business_number: input.businessNumber,
    job_title: input.jobTitle,
    status: "pending",
    liability_agreed: false,
  });
  if (error) {
    if (error.code === "23505") {
      return { ok: false as const, message: "이미 연대 가입 신청이 있습니다." };
    }
    console.error(
      `[crew] 신청 저장 실패 code=${error.code} message=${error.message} details=${error.details ?? ""} hint=${error.hint ?? ""} owner=${input.ownerId} member=${input.memberId}`,
    );
    return { ok: false as const, message: "연대 가입 신청을 저장하지 못했습니다." };
  }
  return { ok: true as const };
}

type CrewRow = {
  id: string;
  owner_profile_id: string;
  member_profile_id: string;
  business_number: string;
  job_title: string;
  status: string;
  liability_agreed: boolean;
  liability_agreed_at: string | null;
};

function asStatus(value: string): CrewStatus {
  if (value === "approved" || value === "removed") return value;
  return "pending";
}

async function hydrateCrew(rows: CrewRow[]): Promise<CrewMemberRecord[]> {
  const admin = adminOrNull();
  if (!admin || rows.length === 0) return [];
  const ids = [...new Set(rows.flatMap((row) => [row.owner_profile_id, row.member_profile_id]))];
  const { data } = await admin.from("profiles").select("id, company_name, contact_name").in("id", ids);
  const names = new Map((data ?? []).map((row) => [row.id as string, row]));
  return rows.map((row) => {
    const owner = names.get(row.owner_profile_id);
    const member = names.get(row.member_profile_id);
    return {
      id: row.id,
      ownerProfileId: row.owner_profile_id,
      memberProfileId: row.member_profile_id,
      businessNumber: row.business_number,
      companyName: owner?.company_name ?? "",
      memberName: member?.contact_name ?? "회원",
      jobTitle: row.job_title,
      status: asStatus(row.status),
      liabilityAgreed: row.liability_agreed,
      liabilityAgreedAt: row.liability_agreed_at,
    };
  });
}

export async function listCrewByOwnerIds(ownerIds: string[]) {
  const admin = adminOrNull();
  if (!admin || ownerIds.length === 0) return [] as CrewMemberRecord[];
  const { data, error } = await admin
    .from("business_crew_members")
    .select("id, owner_profile_id, member_profile_id, business_number, job_title, status, liability_agreed, liability_agreed_at")
    .in("owner_profile_id", ownerIds)
    .order("created_at", { ascending: true });
  if (error || !data) return [];
  return hydrateCrew(data as CrewRow[]);
}

export async function listCrewForOwner(ownerId: string) {
  return listCrewByOwnerIds([ownerId]);
}

export async function listCrewForMember(memberId: string) {
  const admin = adminOrNull();
  if (!admin) return null as CrewMemberRecord | null;
  const { data, error } = await admin
    .from("business_crew_members")
    .select("id, owner_profile_id, member_profile_id, business_number, job_title, status, liability_agreed, liability_agreed_at")
    .eq("member_profile_id", memberId)
    .maybeSingle();
  if (error || !data) return null;
  const [row] = await hydrateCrew([data as CrewRow]);
  return row ?? null;
}

export async function approveCrewMembership(input: {
  crewId: string;
  ownerId: string;
  statement: string;
}) {
  if (input.statement.trim() !== CREW_LIABILITY_STATEMENT) {
    return { ok: false as const, message: "연대책임 동의 문구를 확인한 뒤 동의해 주세요." };
  }
  const admin = adminOrNull();
  if (!admin) return { ok: false as const, message: "연대 승인을 저장하지 못했습니다." };
  const { data, error } = await admin
    .from("business_crew_members")
    .update({
      status: "approved",
      liability_agreed: true,
      liability_statement: CREW_LIABILITY_STATEMENT,
      liability_agreed_at: new Date().toISOString(),
      liability_agreed_by: input.ownerId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.crewId)
    .eq("owner_profile_id", input.ownerId)
    .eq("status", "pending")
    .select("id, member_profile_id")
    .maybeSingle();
  if (error) {
    console.error(`[crew] 승인 실패 code=${error.code} message=${error.message} details=${error.details ?? ""} crew=${input.crewId}`);
    return { ok: false as const, message: "연대 승인을 저장하지 못했습니다." };
  }
  if (!data) return { ok: false as const, message: "승인할 연대 신청을 찾지 못했습니다." };

  // 귀속 가입자는 최초 가입자의 승인만으로 가입이 진행됩니다. 회원 프로필도 함께 승인 처리합니다.
  const memberId = data.member_profile_id as string;
  const { data: approvedProfile, error: profileErr } = await admin
    .from("profiles")
    .update({ status: "approved" })
    .eq("id", memberId)
    .eq("status", "pending")
    .is("withdrawn_at", null)
    .select("id")
    .maybeSingle();
  if (profileErr || !approvedProfile) {
    if (profileErr) {
      console.error(`[crew] 가입자 프로필 승인 실패 code=${profileErr.code} message=${profileErr.message} member=${memberId}`);
    }
    // 연대 승인만 남고 프로필이 대기로 남는 불일치를 막기 위해 되돌립니다.
    await admin
      .from("business_crew_members")
      .update({
        status: "pending",
        liability_agreed: false,
        liability_statement: null,
        liability_agreed_at: null,
        liability_agreed_by: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.crewId);
    return {
      ok: false as const,
      message: profileErr
        ? "연대 승인을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요."
        : "이미 처리됐거나 탈퇴·거절된 가입자라 승인할 수 없습니다.",
    };
  }

  // 인증 메일을 받지 못해도 로그인할 수 있도록 이메일 인증도 완료합니다.
  const { error: confirmErr } = await admin.auth.admin.updateUserById(memberId, { email_confirm: true });
  if (confirmErr) {
    console.error(`[crew] 이메일 인증 자동 완료 실패 message=${confirmErr.message} member=${memberId}`);
  }
  return { ok: true as const, memberId };
}

/** 관리자 화면용: 연대 가입자(승인 대기·승인)의 소속 사업자 정보를 회원 ID 기준으로 조회합니다. */
export async function listCrewByMemberIds(memberIds: string[]) {
  const admin = adminOrNull();
  if (!admin || memberIds.length === 0) return [] as CrewMemberRecord[];
  const { data, error } = await admin
    .from("business_crew_members")
    .select("id, owner_profile_id, member_profile_id, business_number, job_title, status, liability_agreed, liability_agreed_at")
    .in("member_profile_id", memberIds)
    .in("status", ["pending", "approved"]);
  if (error || !data) return [];
  return hydrateCrew(data as CrewRow[]);
}

/** 관리자가 연대 가입자를 거절하면 연대 신청도 함께 해제해 상태 불일치를 막습니다. */
export async function removeCrewForMember(memberId: string) {
  const admin = adminOrNull();
  if (!admin) return;
  const { error } = await admin
    .from("business_crew_members")
    .update({ status: "removed", updated_at: new Date().toISOString() })
    .eq("member_profile_id", memberId)
    .in("status", ["pending", "approved"]);
  if (error) {
    console.error(`[crew] 거절에 따른 연대 해제 실패 code=${error.code} message=${error.message} member=${memberId}`);
  }
}

export async function removeCrewMembership(input: { crewId: string; ownerId: string }) {
  const admin = adminOrNull();
  if (!admin) return { ok: false as const, message: "연대 해제를 저장하지 못했습니다." };
  const { data: before } = await admin
    .from("business_crew_members")
    .select("status, member_profile_id")
    .eq("id", input.crewId)
    .eq("owner_profile_id", input.ownerId)
    .maybeSingle();
  const { data, error } = await admin
    .from("business_crew_members")
    .update({ status: "removed", updated_at: new Date().toISOString() })
    .eq("id", input.crewId)
    .eq("owner_profile_id", input.ownerId)
    .in("status", ["pending", "approved"])
    .select("id")
    .maybeSingle();
  if (error) {
    console.error(`[crew] 해제 실패 code=${error.code} message=${error.message} crew=${input.crewId}`);
    return { ok: false as const, message: "연대 해제를 저장하지 못했습니다." };
  }
  if (!data) return { ok: false as const, message: "해제할 연대 직원을 찾지 못했습니다." };

  // 최초 가입자가 승인 전에 신청을 해제하면 가입도 거절 처리해, 승인 대기 상태로 남지 않게 합니다.
  if (before?.status === "pending" && before.member_profile_id) {
    const { error: rejectErr } = await admin
      .from("profiles")
      .update({ status: "rejected" })
      .eq("id", before.member_profile_id as string)
      .eq("status", "pending")
      .is("withdrawn_at", null);
    if (rejectErr) {
      console.error(`[crew] 해제에 따른 가입 거절 처리 실패 code=${rejectErr.code} message=${rejectErr.message}`);
    }
  }
  return { ok: true as const };
}

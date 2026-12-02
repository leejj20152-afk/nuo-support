"use server";

import { revalidatePath } from "next/cache";
import { formatBusinessNumber, normalizeBusinessNumber } from "@/lib/format";
import { isMemberReportStatus } from "@/lib/member-reports";
import { notifyAdminsOfMemberReport } from "@/lib/notifications";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function submitMemberReport(input: {
  businessNumber: string;
  companyName: string;
  reason: string;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 회원만 신고할 수 있습니다." };
  }

  const businessNumber = normalizeBusinessNumber(input.businessNumber);
  if (!/^\d{10}$/.test(businessNumber)) {
    return { ok: false as const, message: "사업자번호는 숫자 10자리로 입력해 주세요." };
  }
  const companyName = input.companyName.trim();
  if (companyName.length < 2 || companyName.length > 80) {
    return { ok: false as const, message: "업체명은 2자 이상 80자 이하로 입력해 주세요." };
  }
  const reason = input.reason.trim();
  if (reason.length < 10 || reason.length > 2000) {
    return { ok: false as const, message: "신고 사유는 10자 이상 2,000자 이하로 구체적으로 작성해 주세요." };
  }

  const supabase = await createClient();
  const existing = await supabase
    .from("member_reports")
    .select("id")
    .eq("reporter_id", session.user.id)
    .eq("business_number", businessNumber)
    .eq("status", "pending")
    .limit(1);
  if (!existing.error && (existing.data?.length ?? 0) > 0) {
    return { ok: false as const, message: "같은 사업자번호의 미확인 신고가 이미 접수되어 있습니다." };
  }

  const inserted = await supabase
    .from("member_reports")
    .insert({
      reporter_id: session.user.id,
      business_number: businessNumber,
      company_name: companyName,
      reason,
      status: "pending",
    })
    .select("id")
    .single();

  if (inserted.error || !inserted.data) {
    const missing =
      inserted.error?.code === "42P01" ||
      inserted.error?.code === "PGRST205" ||
      Boolean(inserted.error?.message.includes("member_reports"));
    return {
      ok: false as const,
      message: missing
        ? "신고 접수 기능이 아직 준비되지 않았습니다. 잠시 후 다시 시도해 주세요."
        : "신고를 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  await notifyAdminsOfMemberReport({
    reportId: inserted.data.id,
    reporterId: session.user.id,
    companyName,
    businessNumber,
    reason,
  });

  revalidatePath("/admin/reports");
  return {
    ok: true as const,
    id: inserted.data.id,
    businessNumber: formatBusinessNumber(businessNumber),
  };
}

export async function updateMemberReportStatus(input: { id: string; status: string }) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 신고 처리 상태를 변경할 수 있습니다." };
  }
  if (!/^[0-9a-f-]{36}$/i.test(input.id) || !isMemberReportStatus(input.status)) {
    return { ok: false as const, message: "신고 정보가 올바르지 않습니다." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("member_reports")
    .update({ status: input.status, reviewed_by: session.user.id })
    .eq("id", input.id);
  if (error) return { ok: false as const, message: "처리 상태를 저장하지 못했습니다." };

  revalidatePath("/admin/reports");
  return { ok: true as const };
}

"use server";

import { verifyBusinessRegistration } from "@/lib/business-verify";
import { normalizeBusinessNumber } from "@/lib/format";

/** 가입서의 '사업자 확인' 버튼용 사전 조회. 최종 가입 시에도 서버에서 다시 조회합니다. */
export async function checkBusinessNumber(raw: string) {
  const digits = normalizeBusinessNumber(raw);
  if (!/^\d{10}$/.test(digits)) {
    return { status: "blocked" as const, message: "사업자번호 10자리를 정확히 입력해 주세요." };
  }
  const result = await verifyBusinessRegistration(digits);
  if (result.kind === "active") {
    return { status: "active" as const, message: `국세청 확인 완료: ${result.statusLabel}` };
  }
  if (result.kind === "blocked") return { status: "blocked" as const, message: result.message };
  return { status: "unavailable" as const, message: result.message };
}

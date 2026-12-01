import "server-only";

import { validateBusinessNumber } from "@/lib/validators";

/**
 * 공공데이터포털 국세청 사업자등록정보 상태조회 API
 * (https://www.data.go.kr/data/15081808/openapi.do)
 * 인증키는 NTS_BUSINESS_API_KEY 환경변수(일반 인증키 Decoding/Encoding 모두 허용)로만 주입합니다.
 */
const NTS_STATUS_URL = "https://api.odcloud.kr/api/nts-businessman/v1/status";
const REQUEST_TIMEOUT_MS = 6000;

export type BusinessVerifyResult =
  | { kind: "active"; statusLabel: string }
  | { kind: "blocked"; code: "invalid_format" | "not_registered" | "suspended" | "closed"; message: string }
  | { kind: "unavailable"; code: "not_configured" | "check_failed"; message: string };

export function isBusinessVerifyConfigured() {
  return Boolean(process.env.NTS_BUSINESS_API_KEY?.trim());
}

function serviceKeyParam(rawKey: string) {
  return rawKey.includes("%") ? rawKey : encodeURIComponent(rawKey);
}

export async function verifyBusinessRegistration(digits: string): Promise<BusinessVerifyResult> {
  if (!validateBusinessNumber(digits)) {
    return {
      kind: "blocked",
      code: "invalid_format",
      message: "유효하지 않은 사업자등록번호입니다. 번호를 다시 확인해 주세요.",
    };
  }

  const key = process.env.NTS_BUSINESS_API_KEY?.trim() ?? "";
  if (!key) {
    return {
      kind: "unavailable",
      code: "not_configured",
      message: "사업자 상태 자동 조회가 아직 준비되지 않아 관리자가 가입 승인 시 직접 확인합니다.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${NTS_STATUS_URL}?serviceKey=${serviceKeyParam(key)}&returnType=JSON`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ b_no: [digits] }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`[business-verify] NTS status API HTTP ${res.status}`);
      return checkFailed();
    }
    const body = (await res.json()) as {
      status_code?: string;
      data?: Array<{ b_no?: string; b_stt?: string; b_stt_cd?: string; tax_type?: string }>;
    };
    const row = body.data?.find((item) => item.b_no === digits) ?? body.data?.[0];
    if (body.status_code !== "OK" || !row) {
      console.error(`[business-verify] unexpected NTS response status_code=${body.status_code ?? "?"}`);
      return checkFailed();
    }

    switch (row.b_stt_cd) {
      case "01":
        return { kind: "active", statusLabel: row.b_stt || "계속사업자" };
      case "02":
        return {
          kind: "blocked",
          code: "suspended",
          message: "국세청 조회 결과 휴업 중인 사업자입니다. 휴업 상태에서는 가입할 수 없습니다.",
        };
      case "03":
        return {
          kind: "blocked",
          code: "closed",
          message: "국세청 조회 결과 폐업한 사업자입니다. 폐업 사업자번호로는 가입할 수 없습니다.",
        };
      default:
        if (row.tax_type?.includes("등록되지 않은")) {
          return {
            kind: "blocked",
            code: "not_registered",
            message: "국세청에 등록되지 않은 사업자등록번호입니다. 번호를 다시 확인해 주세요.",
          };
        }
        console.error(`[business-verify] unknown b_stt_cd=${row.b_stt_cd ?? "?"}`);
        return checkFailed();
    }
  } catch (error) {
    const aborted = (error as { name?: string }).name === "AbortError";
    console.error(`[business-verify] NTS status API ${aborted ? "timeout" : "request failed"}`);
    return checkFailed();
  } finally {
    clearTimeout(timer);
  }
}

function checkFailed(): BusinessVerifyResult {
  return {
    kind: "unavailable",
    code: "check_failed",
    message: "국세청 조회가 일시적으로 원활하지 않아 관리자가 가입 승인 시 사업자 상태를 직접 확인합니다.",
  };
}

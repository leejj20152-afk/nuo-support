import {
  addKstCalendarMonths,
  formatKstDateDot,
  formatKstDateTime,
  formatKstVisit,
  seoulLocalToKstIso,
} from "@/lib/kst";
import type { JobStatus, MemberStatus, MemberType } from "@/lib/types";

export const WORK_TYPES = ["A/S", "설치", "수거", "기타작업"] as const;

export function subjectParticle(word: string) {
  const last = word.normalize("NFC").at(-1) ?? "";
  const code = last.charCodeAt(0);
  if (Number.isNaN(code) || code < 0xac00 || code > 0xd7a3) return "이";
  return (code - 0xac00) % 28 === 0 ? "가" : "이";
}

/**
 * 이미 매칭이 확정된 의뢰를 열었을 때의 안내 문구.
 * 선정되지 않은 지원자·다른 회원에게는 선정 업체명을 알리지 않습니다(푸시 문구와 동일한 수준).
 */
export function alreadyMatchedMessage() {
  return "다른 업체로 매칭이 확정되었습니다";
}

export function displayLabel(memberType: MemberType, companyName: string, contactName: string) {
  if (memberType === "freelancer") return contactName.trim() || "프리랜서";
  return companyName.trim() || "업체";
}

const SHORT_SIDO_MAP: Record<string, string> = {
  서울특별시: "서울",
  부산광역시: "부산",
  대구광역시: "대구",
  인천광역시: "인천",
  광주광역시: "광주",
  대전광역시: "대전",
  울산광역시: "울산",
  세종특별자치시: "세종",
  경기도: "경기",
  강원특별자치도: "강원",
  강원도: "강원",
  충청북도: "충북",
  충청남도: "충남",
  전북특별자치도: "전북",
  전라북도: "전북",
  전라남도: "전남",
  경상북도: "경북",
  경상남도: "경남",
  제주특별자치도: "제주",
  제주도: "제주",
};

export function shortSido(sido: string) {
  const trimmed = sido.trim();
  if (SHORT_SIDO_MAP[trimmed]) return SHORT_SIDO_MAP[trimmed];
  return trimmed
    .replace("특별자치시", "")
    .replace("특별자치도", "")
    .replace("특별시", "")
    .replace("광역시", "")
    .replace(/도$/, "");
}

export function formatBusinessNumber(input: string) {
  const digits = input.replace(/\D/g, "").slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

export function normalizeBusinessNumber(input: string) {
  return input.replace(/\D/g, "");
}

export function formatLandlineOrPhone(input: string) {
  const digits = input.replace(/\D/g, "").slice(0, 12);
  if (!digits) return "";
  if (digits.startsWith("02")) {
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    if (digits.length <= 9) return `${digits.slice(0, 2)}-${digits.slice(2, digits.length - 4)}-${digits.slice(-4)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}`;
  }
  if (digits.length === 8 && /^(15|16|18)\d{6}$/.test(digits)) {
    return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  }
  if (digits.startsWith("050") && digits.length >= 11) {
    return `${digits.slice(0, 4)}-${digits.slice(4, digits.length - 4)}-${digits.slice(-4)}`;
  }
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  if (digits.length <= 10) return `${digits.slice(0, 3)}-${digits.slice(3, digits.length - 4)}-${digits.slice(-4)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 11)}`;
}

const wonFormatter = new Intl.NumberFormat("ko-KR");

export function formatWon(value: number) {
  return wonFormatter.format(value);
}

export function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return phone;
}

/** 연락처 가운데 자리를 가립니다. 예: 010-****-1234 */
export function maskPhoneMiddle(phone: string) {
  const formatted = formatLandlineOrPhone(phone) || formatPhone(phone);
  const parts = formatted.split("-").filter(Boolean);
  if (parts.length >= 3) {
    const middle = parts[1] ?? "";
    return `${parts[0]}-${"*".repeat(Math.max(middle.length, 3))}-${parts[parts.length - 1]}`;
  }
  const digits = phone.replace(/\D/g, "");
  if (digits.length >= 8) {
    return `${digits.slice(0, 3)}-${"*".repeat(Math.max(digits.length - 7, 3))}-${digits.slice(-4)}`;
  }
  return formatted || phone;
}

export function formatJoinYearMonth(iso: string) {
  const formatted = formatKstDateDot(iso);
  if (!formatted || formatted === "-") return "";
  return formatted.slice(0, 7);
}

export function formatInterestDateTime(iso: string) {
  const formatted = formatKstDateTime(iso);
  if (!formatted || formatted === "-") return "";
  const match = formatted.match(/^\d{4}\.(\d{2})\.(\d{2}) (\d{2}:\d{2})$/);
  if (!match) return formatted;
  return `${match[1]}.${match[2]} ${match[3]}`;
}

export function normalizePhone(input: string) {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("82")) digits = `0${digits.slice(2)}`;
  return digits;
}

export function formatVisit(iso: string) {
  return formatKstVisit(iso);
}

export function formatDateTime(iso: string) {
  return formatKstDateTime(iso);
}

export function seoulLocalToIso(value: string) {
  return seoulLocalToKstIso(value);
}

export function memberStatusLabel(status: MemberStatus) {
  if (status === "approved") return "승인";
  if (status === "rejected") return "거절";
  return "승인 대기";
}

export function jobStatusLabel(status: JobStatus) {
  if (status === "matched") return "진행중";
  if (status === "completed") return "작업완료";
  if (status === "cancelled") return "취소";
  return "요청중";
}

export function appBaseUrl() {
  const raw = process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_URL || "http://localhost:3000";
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw.replace(/\/$/, "");
  return `https://${raw}`.replace(/\/$/, "");
}

export function formatDateDot(iso: string) {
  return formatKstDateDot(iso);
}

export function addCalendarMonths(base: Date, months: number) {
  return addKstCalendarMonths(base, months);
}

export function safeNextPath(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  return next;
}

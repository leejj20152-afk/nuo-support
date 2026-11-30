import type { JobStatus, MemberStatus, MemberType } from "@/lib/types";

export const WORK_TYPES = ["A/S", "설치", "수거", "기타작업"] as const;

export function subjectParticle(word: string) {
  const last = word.normalize("NFC").at(-1) ?? "";
  const code = last.charCodeAt(0);
  if (Number.isNaN(code) || code < 0xac00 || code > 0xd7a3) return "이";
  return (code - 0xac00) % 28 === 0 ? "가" : "이";
}

export function alreadyAcceptedMessage(label: string) {
  const name = label.trim() || "다른 회원";
  return `${name}${subjectParticle(name)} 이미 수락하였습니다`;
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

const visitFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatWon(value: number) {
  return wonFormatter.format(value);
}

export function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return phone;
}

export function normalizePhone(input: string) {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("82")) digits = `0${digits.slice(2)}`;
  return digits;
}

export function formatVisit(iso: string) {
  return visitFormatter.format(new Date(iso));
}

export function seoulLocalToIso(value: string) {
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  return new Date(`${withSeconds}+09:00`).toISOString();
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

const dateDotFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function formatDateDot(iso: string) {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "-";
  const parts = dateDotFormatter.formatToParts(parsed);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${year}.${month}.${day}`;
}

export function addCalendarMonths(base: Date, months: number) {
  const next = new Date(base.getTime());
  const targetDay = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const maxDayInMonth = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(targetDay, maxDayInMonth));
  return next;
}

export function safeNextPath(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  return next;
}

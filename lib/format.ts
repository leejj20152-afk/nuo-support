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

export function shortSido(sido: string) {
  return sido
    .replace("특별자치시", "")
    .replace("특별자치도", "")
    .replace("특별시", "")
    .replace("광역시", "")
    .replace(/도$/, "");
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
  if (status === "matched") return "매칭 완료";
  if (status === "completed") return "작업 완료";
  if (status === "cancelled") return "취소";
  return "모집 중";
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

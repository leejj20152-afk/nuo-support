/**
 * 전역 한국 표준시(KST, Asia/Seoul, UTC+9) 전용 시간 연산·포맷 유틸리티.
 *
 * 대한민국은 일광절약시간제(DST)를 사용하지 않으므로 UTC+09:00 고정 오프셋과
 * Intl.DateTimeFormat({ timeZone: "Asia/Seoul" })이 항상 일치합니다.
 * 서버(UTC/로컬)와 브라우저(사용자 기기 타임존) 환경 차이로 날짜 경계나
 * 익일 정오(12:00 KST) 평가 오픈 시각이 어긋나지 않도록 모든 계산을 KST로 수행합니다.
 */

export const KST_TIMEZONE = "Asia/Seoul" as const;
export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function pad3(n: number) {
  return String(n).padStart(3, "0");
}

function toEpochMs(input: Date | string | number = Date.now()): number {
  if (typeof input === "number") return input;
  if (input instanceof Date) return input.getTime();
  const trimmed = input.trim();
  // 타임존 오프셋이 없는 순수 로컬 문자열(YYYY-MM-DDTHH:mm[:ss])은 KST(+09:00)로 해석
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(trimmed)) {
    const normalized = trimmed.replace(" ", "T");
    const withSec = normalized.length === 16 ? `${normalized}:00` : normalized;
    return Date.parse(`${withSec}+09:00`);
  }
  return Date.parse(trimmed);
}

export type KstParts = {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  millisecond: number; // 0..999
  weekdayIndex: number; // 0(일)..6(토)
  weekdayKo: (typeof WEEKDAY_KO)[number];
};

/**
 * 임의 시각(Date | ISO 문자열 | epoch ms)을 KST 달력 구성요소로 분해합니다.
 */
export function getKstParts(input: Date | string | number = Date.now()): KstParts | null {
  const ms = toEpochMs(input);
  if (!Number.isFinite(ms)) return null;
  const shifted = new Date(ms + KST_OFFSET_MS);
  const weekdayIndex = shifted.getUTCDay();
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    millisecond: shifted.getUTCMilliseconds(),
    weekdayIndex,
    weekdayKo: WEEKDAY_KO[weekdayIndex],
  };
}

/**
 * KST 달력 구성요소(연·월·일·시·분·초·밀리초)를 UTC epoch ms로 변환합니다.
 * Date.UTC는 day 오버플로우(예: 월말 + 1일 -> 익월 1일)도 정확히 정규화합니다.
 */
export function kstPartsToEpochMs(parts: {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
  second?: number;
  millisecond?: number;
}): number {
  return (
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour ?? 0,
      parts.minute ?? 0,
      parts.second ?? 0,
      parts.millisecond ?? 0,
    ) - KST_OFFSET_MS
  );
}

/**
 * 명시적 +09:00 오프셋이 포함된 KST ISO-8601 문자열을 반환합니다.
 * 예: "2026-11-30T15:25:10.123+09:00" (PostgreSQL timestamptz 호환)
 */
export function toKstIsoString(input: Date | string | number = Date.now()): string {
  const parts = getKstParts(input);
  if (!parts) return new Date(Date.now() + KST_OFFSET_MS).toISOString().replace("Z", "+09:00");
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)}.${pad3(parts.millisecond)}+09:00`;
}

/**
 * 현재 시각을 KST +09:00 ISO 문자열로 반환합니다.
 */
export function nowKstIso(): string {
  return toKstIsoString(Date.now());
}

/**
 * <input type="datetime-local" /> 용 KST 기준 "YYYY-MM-DDTHH:mm" 문자열을 생성합니다.
 */
export function seoulLocalInputValue(offsetMs = 0, baseMs = Date.now()): string {
  const parts = getKstParts(baseMs + offsetMs);
  if (!parts) return "";
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/**
 * datetime-local 입력값("YYYY-MM-DDTHH:mm")을 KST(+09:00) 기준 ISO 문자열로 변환합니다.
 */
export function seoulLocalToKstIso(value: string): string {
  const trimmed = value.trim().replace(" ", "T");
  if (/([+-]\d{2}:\d{2}|Z)$/i.test(trimmed)) {
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? toKstIsoString(ms) : "";
  }
  const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const ms = Date.parse(`${withSeconds}+09:00`);
  if (!Number.isFinite(ms)) return "";
  return toKstIsoString(ms);
}

/**
 * KST 기준 "YYYY.MM.DD" 포맷
 */
export function formatKstDateDot(input: Date | string | number): string {
  const parts = getKstParts(input);
  if (!parts) return "-";
  return `${parts.year}.${pad2(parts.month)}.${pad2(parts.day)}`;
}

/**
 * KST 기준 "YYYY.MM.DD HH:mm" 포맷
 */
export function formatKstDateTime(input: Date | string | number): string {
  const parts = getKstParts(input);
  if (!parts) return "-";
  return `${parts.year}.${pad2(parts.month)}.${pad2(parts.day)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/**
 * KST 기준 방문·일시 표시 포맷 (분 단위 제외): "2026. 11. 30. (월) 15시"
 * 만약 값이 당일긴급을 의미하면 "당일긴급"을 반환합니다.
 */
export function formatKstVisit(input: Date | string | number): string {
  const ms = typeof input === "string" ? Date.parse(input) : (input instanceof Date ? input.getTime() : input);
  if (ms === 0) return "당일긴급";
  const parts = getKstParts(ms);
  if (!parts) return "-";
  return `${parts.year}. ${pad2(parts.month)}. ${pad2(parts.day)}. (${parts.weekdayKo}) ${pad2(parts.hour)}시`;
}

/**
 * KST 달력 기준으로 개월 수를 더합니다 (말일 클램핑 포함).
 */
export function addKstCalendarMonths(base: Date | string | number, months: number): Date {
  const parts = getKstParts(base);
  if (!parts) return new Date();
  const totalMonthIndex = (parts.month - 1) + months;
  const targetYear = parts.year + Math.floor(totalMonthIndex / 12);
  const targetMonthIndex = ((totalMonthIndex % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(parts.day, maxDay);
  const epochMs = kstPartsToEpochMs({
    year: targetYear,
    month: targetMonthIndex + 1,
    day: clampedDay,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
    millisecond: parts.millisecond,
  });
  return new Date(epochMs);
}

export type RatingEligibility = {
  isCompleted: boolean;
  canRate: boolean;
  openAtMs: number | null;
  openAtIso: string | null;
  openAtLabel: string | null;
  remainingMs: number;
};

/**
 * 별점 평가 오픈 시각 계산기.
 *
 * 작업 완료 시각(completedAt) 기준:
 * - KST 다음 날 12:00:00(익일 정오) 또는 완료 후 24시간 경과 시각 중 먼저 도래하는 시각부터 평가를 허용합니다.
 * - 따라서 오후·야간 완료 건은 익일 12:00 KST부터 평가할 수 있고,
 *   오전 완료 건도 완료 24시간 후 별점 독촉 푸시가 도착하는 시점에는 즉시 평가가 열려 있습니다.
 */
export function getRatingEligibility(
  completedAt: string | Date | number | null | undefined,
  nowMs = Date.now(),
): RatingEligibility {
  if (!completedAt) {
    return {
      isCompleted: false,
      canRate: false,
      openAtMs: null,
      openAtIso: null,
      openAtLabel: null,
      remainingMs: 0,
    };
  }

  const completedMs = toEpochMs(completedAt);
  const completedParts = Number.isFinite(completedMs) ? getKstParts(completedMs) : null;
  if (!completedParts) {
    return {
      isCompleted: false,
      canRate: false,
      openAtMs: null,
      openAtIso: null,
      openAtLabel: null,
      remainingMs: 0,
    };
  }

  const nextDayNoonMs = kstPartsToEpochMs({
    year: completedParts.year,
    month: completedParts.month,
    day: completedParts.day + 1,
    hour: 12,
    minute: 0,
    second: 0,
    millisecond: 0,
  });
  const after24hMs = completedMs + 24 * 60 * 60 * 1000;
  const openAtMs = Math.min(nextDayNoonMs, after24hMs);

  const openParts = getKstParts(openAtMs);
  const openAtLabel = openParts
    ? `${openParts.year}.${pad2(openParts.month)}.${pad2(openParts.day)} (${openParts.weekdayKo}) ${pad2(openParts.hour)}:${pad2(openParts.minute)} KST`
    : null;

  const remainingMs = Math.max(0, openAtMs - nowMs);
  return {
    isCompleted: true,
    canRate: nowMs >= openAtMs,
    openAtMs,
    openAtIso: toKstIsoString(openAtMs),
    openAtLabel,
    remainingMs,
  };
}

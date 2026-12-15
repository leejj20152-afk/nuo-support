import { getKstParts } from "@/lib/kst";

/**
 * 회원 푸시 알림 수신 요일·시간대 (KST 기준, 1시간 단위). 미설정이면 매일 24시간 수신.
 *
 * - days: 근무가 "시작"되는 요일 (0=일 … 6=토)
 * - startHour: 0..23, endHour: 1..24 (24 = 자정)
 * - endHour <= startHour 이면 자정을 넘기는 야간 시간대로, 종료 시각은 시작 요일의 다음 날입니다.
 *   예) 월요일 22시~6시 = 월 22:00 ~ 화 06:00 (화요일 02시 의뢰는 '월요일' 선택 회원에게 해당)
 * - 시작과 종료가 같은 값은 허용하지 않습니다. 24시간은 0시~24시로 설정합니다.
 */
export type ActivitySchedule = {
  days: number[];
  startHour: number;
  endHour: number;
};

/** 화면 표기 순서(월~일) */
export const ACTIVITY_DAY_OPTIONS = [
  { value: 1, label: "월" },
  { value: 2, label: "화" },
  { value: 3, label: "수" },
  { value: 4, label: "목" },
  { value: 5, label: "금" },
  { value: 6, label: "토" },
  { value: 0, label: "일" },
] as const;

const DAY_LABEL: Record<number, string> = { 0: "일", 1: "월", 2: "화", 3: "수", 4: "목", 5: "금", 6: "토" };

export const ACTIVITY_START_HOURS = Array.from({ length: 24 }, (_, i) => i);
export const ACTIVITY_END_HOURS = Array.from({ length: 24 }, (_, i) => i + 1);

/**
 * 푸시 알림 수신 요일·시간대의 기본값(= 미설정 회원에게 적용되는 값): 매일 24시간.
 * 회원이 수신 요일·시간대를 따로 저장하지 않으면 담당 지역 의뢰 푸시를 항상 받습니다.
 */
export const DEFAULT_ACTIVITY_SCHEDULE: ActivitySchedule = {
  days: [0, 1, 2, 3, 4, 5, 6],
  startHour: 0,
  endHour: 24,
};

function toInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^\d{1,2}$/.test(value.trim())) return Number(value.trim());
  return null;
}

/** DB·폼 원시값을 검증해 정규화합니다. 하나라도 유효하지 않으면 null(미설정)을 반환합니다. */
export function normalizeActivitySchedule(
  rawDays: unknown,
  rawStart: unknown,
  rawEnd: unknown,
): ActivitySchedule | null {
  if (!Array.isArray(rawDays) || rawDays.length === 0) return null;
  const days: number[] = [];
  for (const item of rawDays) {
    const day = toInt(item);
    if (day === null || day < 0 || day > 6) return null;
    if (!days.includes(day)) days.push(day);
  }
  days.sort((a, b) => a - b);

  const startHour = toInt(rawStart);
  const endHour = toInt(rawEnd);
  if (startHour === null || startHour < 0 || startHour > 23) return null;
  if (endHour === null || endHour < 1 || endHour > 24) return null;
  if (startHour === endHour) return null;

  return { days, startHour, endHour };
}

export function isOvernightSchedule(schedule: Pick<ActivitySchedule, "startHour" | "endHour">) {
  return schedule.endHour <= schedule.startHour;
}

/**
 * 의뢰 요청시각(epoch ms)이 푸시 수신 요일·시간대에 포함되는지 KST로 판정합니다. 종료 시각은 포함하지 않습니다.
 * 수신 요일·시간대가 미설정(null)이면 매일 24시간 수신으로 간주합니다.
 */
export function isWithinActivitySchedule(schedule: ActivitySchedule | null, requestAtMs: number): boolean {
  if (!schedule) return true;
  if (!Number.isFinite(requestAtMs)) return false;
  const parts = getKstParts(requestAtMs);
  if (!parts) return false;

  const minute = parts.hour * 60 + parts.minute;
  const start = schedule.startHour * 60;
  const end = schedule.endHour * 60;

  if (!isOvernightSchedule(schedule)) {
    return schedule.days.includes(parts.weekdayIndex) && minute >= start && minute < end;
  }

  const previousDay = (parts.weekdayIndex + 6) % 7;
  if (schedule.days.includes(parts.weekdayIndex) && minute >= start) return true;
  return schedule.days.includes(previousDay) && minute < end;
}

function hourLabel(hour: number) {
  return `${String(hour).padStart(2, "0")}:00`;
}

export function formatActivityDays(days: number[]) {
  if (days.length === 7) return "매일";
  return ACTIVITY_DAY_OPTIONS.filter((option) => days.includes(option.value))
    .map((option) => DAY_LABEL[option.value])
    .join("·");
}

export function formatActivityHours(schedule: Pick<ActivitySchedule, "startHour" | "endHour">) {
  if (schedule.startHour === 0 && schedule.endHour === 24) return "24시간";
  const end = schedule.endHour === 24 ? "24:00" : hourLabel(schedule.endHour);
  return `${hourLabel(schedule.startHour)} ~ ${isOvernightSchedule(schedule) ? "익일 " : ""}${end}`;
}

export function formatActivitySchedule(schedule: ActivitySchedule | null) {
  if (!schedule) return "매일 24시간 (미설정)";
  return `${formatActivityDays(schedule.days)} ${formatActivityHours(schedule)}`;
}

/** 당일긴급 의뢰는 visit_at을 epoch 0으로 저장합니다. */
export function isUrgentVisitAt(visitAt: string | null | undefined) {
  if (!visitAt) return false;
  return Date.parse(visitAt) === 0;
}

/**
 * 푸시 알림 대상 선정 기준이 되는 '의뢰 요청시각'.
 * 일반 의뢰는 희망 방문 일시, 당일긴급 의뢰는 의뢰서가 작성(등록)된 시각입니다.
 */
export function resolveJobRequestAtMs(visitAt: string, createdAt?: string | null, nowMs = Date.now()) {
  if (isUrgentVisitAt(visitAt)) {
    const created = createdAt ? Date.parse(createdAt) : NaN;
    return Number.isFinite(created) ? created : nowMs;
  }
  return Date.parse(visitAt);
}

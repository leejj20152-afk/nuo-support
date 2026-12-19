import { getKstParts, KST_OFFSET_MS } from "@/lib/kst";

/** 예정 일시(visit_at) 경과 후 최초 완료 독촉까지 대기 시간 (1시간) */
export const COMPLETION_REMINDER_FIRST_DELAY_HOURS = 1;
export const COMPLETION_REMINDER_FIRST_DELAY_MS =
  COMPLETION_REMINDER_FIRST_DELAY_HOURS * 60 * 60 * 1000;

/** 최초 독촉 이후 반복 발송 간격 (2시간) */
export const COMPLETION_REMINDER_REPEAT_INTERVAL_HOURS = 2;
export const COMPLETION_REMINDER_REPEAT_INTERVAL_MS =
  COMPLETION_REMINDER_REPEAT_INTERVAL_HOURS * 60 * 60 * 1000;

/** 장기 방치 의뢰 보호 상한 (14일) */
export const COMPLETION_REMINDER_MAX_AGE_DAYS = 14;

/**
 * 완료 독촉 푸시 전용 발송 허용 시간대 (Asia/Seoul, KST 기준):
 * - 09:00 이상 ~ 21:00 미만: 발송 허용
 * - 21:00 이상 ~ 익일 09:00 미만: 야간 발송 스킵 (오전 09:00 이후 20분 주기 크론에서 자동 재개)
 *
 * 주의: 회원의 지역 의뢰 수신 요일·시간대(isWithinActivitySchedule / DEFAULT_ACTIVITY_SCHEDULE)와는
 * 충돌하지 않도록 완전히 분리된 완료 독촉 전용 시간대 가드입니다.
 */
export const COMPLETION_REMINDER_ALLOW_START_HOUR_KST = 9;
export const COMPLETION_REMINDER_ALLOW_END_HOUR_KST = 21;

export type CompletionReminderWindowStatus = {
  allowed: boolean;
  kstHour: number;
  reason: "active_daytime_kst" | "night_quiet_hours_kst";
};

export function checkCompletionReminderWindowKst(
  nowMs: number = Date.now(),
): CompletionReminderWindowStatus {
  const parts = getKstParts(nowMs);
  const kstHour = parts ? parts.hour : new Date(nowMs + KST_OFFSET_MS).getUTCHours();
  const allowed =
    kstHour >= COMPLETION_REMINDER_ALLOW_START_HOUR_KST &&
    kstHour < COMPLETION_REMINDER_ALLOW_END_HOUR_KST;
  return {
    allowed,
    kstHour,
    reason: allowed ? "active_daytime_kst" : "night_quiet_hours_kst",
  };
}

export function isCompletionReminderAllowedKst(nowMs: number = Date.now()): boolean {
  return checkCompletionReminderWindowKst(nowMs).allowed;
}

/** 동일 2시간 슬롯 중복 발송 차단용 슬롯 인덱스 */
export function getCompletionReminderTwoHourSlot(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / COMPLETION_REMINDER_REPEAT_INTERVAL_MS);
}

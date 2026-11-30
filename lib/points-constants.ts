import type { ActivityPurpose } from "@/lib/types";

export const INITIAL_SIGNUP_POINTS = 1500;
export const ALIMTALK_POINT_COST = 30;

export const ACTIVITY_PURPOSE_OPTIONS: ReadonlyArray<{
  value: ActivityPurpose;
  label: string;
  shortDesc: string;
  alimtalkNote: string;
}> = [
  {
    value: "request",
    label: "의뢰 목적",
    shortDesc: "현장 출동 의뢰를 등록합니다.",
    alimtalkNote: "출동 의뢰 알림톡 수신 대상에서 제외됩니다.",
  },
  {
    value: "perform",
    label: "수행 목적",
    shortDesc: "활동 지역의 의뢰를 받아 수행합니다.",
    alimtalkNote: "활동 지역 의뢰 알림톡 수신 대상에 포함됩니다.",
  },
  {
    value: "both",
    label: "모두 목적",
    shortDesc: "의뢰 등록과 현장 수행을 모두 이용합니다.",
    alimtalkNote: "활동 지역 의뢰 알림톡 수신 대상에 포함됩니다.",
  },
];

export function isActivityPurpose(value: string): value is ActivityPurpose {
  return value === "request" || value === "perform" || value === "both";
}

export function activityPurposeLabel(purpose: ActivityPurpose) {
  if (purpose === "request") return "의뢰 목적";
  if (purpose === "perform") return "수행 목적";
  return "모두 목적";
}

export function isAlimtalkTargetPurpose(purpose: ActivityPurpose) {
  return purpose === "perform" || purpose === "both";
}

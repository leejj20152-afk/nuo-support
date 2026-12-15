export const SIGNUP_PURPOSE_NOTICE =
  "현장작업 희망업체가 아닌 제휴사 혹은 의뢰만 원하는 경우 가입 시 의뢰목적에 체크해주셔야 의뢰요청 푸시 알림이 전송되지 않습니다.";

const STORAGE_KEY = "nuo-signup-purpose-notice-ack";

export function markSignupPurposeNoticeSeen() {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // 저장소를 쓸 수 없는 브라우저에서는 매번 안내합니다.
  }
}

export function hasSeenSignupPurposeNotice() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

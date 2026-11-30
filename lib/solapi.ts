import "server-only";

import crypto from "node:crypto";

export type AlimtalkButton = {
  buttonType: "WL";
  buttonName: string;
  linkMo: string;
  linkPc: string;
};

export type AlimtalkMessage = {
  to: string;
  text: string;
  templateId?: string;
  variables?: Record<string, string>;
  buttons?: AlimtalkButton[];
};

function authorization(apiKey: string, apiSecret: string) {
  const date = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString("hex");
  const signature = crypto.createHmac("sha256", apiSecret).update(date + salt).digest("hex");
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

/**
 * 솔라피 카카오 알림톡 발송.
 * SOLAPI_API_KEY / SOLAPI_API_SECRET / SOLAPI_FROM / SOLAPI_PF_ID / 템플릿 ID 중
 * 하나라도 없으면 예외를 던지지 않고 콘솔에 발송 예정 문구를 남깁니다.
 */
export async function sendAlimtalk(message: AlimtalkMessage) {
  const apiKey = process.env.SOLAPI_API_KEY?.trim() ?? "";
  const apiSecret = process.env.SOLAPI_API_SECRET?.trim() ?? "";
  const from = (process.env.SOLAPI_FROM?.trim() ?? "").replace(/\D/g, "");
  const pfId = process.env.SOLAPI_PF_ID?.trim() ?? "";
  const templateId = message.templateId?.trim() ?? "";

  const reason = !apiKey || !apiSecret
    ? "SOLAPI_API_KEY 또는 SOLAPI_API_SECRET 없음"
    : !from
      ? "SOLAPI_FROM 없음"
      : !pfId
        ? "SOLAPI_PF_ID 없음"
        : !templateId
          ? "알림톡 템플릿 ID 없음"
          : "";

  if (reason) {
    const buttonSummary =
      message.buttons && message.buttons.length > 0
        ? `\n[버튼] ${message.buttons.map((btn) => `${btn.buttonName} -> ${btn.linkMo}`).join(" | ")}`
        : "";
    console.info(`[solapi:dry-run] to=${message.to} reason=${reason}\n${message.text}${buttonSummary}`);
    return { ok: true, dryRun: true, reason };
  }

  async function dispatch(includeButtons: boolean) {
    const kakaoOptions: Record<string, unknown> = {
      pfId,
      templateId,
      disableSms: true,
      variables: message.variables ?? {},
    };
    if (includeButtons && message.buttons && message.buttons.length > 0) {
      kakaoOptions.buttons = message.buttons;
    }

    return fetch("https://api.solapi.com/messages/v4/send", {
      method: "POST",
      headers: {
        Authorization: authorization(apiKey, apiSecret),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          to: message.to.replace(/\D/g, ""),
          from,
          text: message.text,
          kakaoOptions,
        },
      }),
      signal: AbortSignal.timeout(5000),
    });
  }

  try {
    const hasButtons = Boolean(message.buttons && message.buttons.length > 0);
    let response = await dispatch(hasButtons);
    let body = await response.text();

    // 등록된 카카오 템플릿이 변수형 버튼(#{링크}/#{프로필링크})만 허용하고 명시 buttons를 거부할 경우 안전 재시도
    if (!response.ok && hasButtons) {
      console.warn(`[solapi] 버튼 포함 발송 실패(${response.status}), 템플릿 변수만으로 재시도합니다.`);
      response = await dispatch(false);
      body = await response.text();
    }

    if (!response.ok) {
      console.error(`[solapi] ${response.status} ${body.slice(0, 500)}`);
      return { ok: false, dryRun: false, reason: `HTTP ${response.status}` };
    }

    console.info(`[solapi] ${response.status} ${body.slice(0, 500)}`);
    return { ok: true, dryRun: false, reason: "" };
  } catch (error) {
    const reasonText = error instanceof Error ? error.message : "발송 요청 실패";
    console.error(`[solapi] ${reasonText}`);
    return { ok: false, dryRun: false, reason: reasonText };
  }
}

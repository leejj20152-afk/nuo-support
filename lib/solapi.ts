import "server-only";

import crypto from "node:crypto";
import {
  ALIMTALK_TEMPLATES,
  renderAlimtalkButtons,
  renderTemplate,
  templateVariableNames,
  type AlimtalkTemplateKind,
} from "@/lib/alimtalk-templates";

export type AlimtalkMessage = {
  to: string;
  kind: AlimtalkTemplateKind;
  variables: Record<string, string>;
};

export type SendResult = {
  ok: boolean;
  dryRun: boolean;
  reason: string;
  channel?: "alimtalk" | "lms";
};

const SOLAPI_BASE = "https://api.solapi.com";
const TEMPLATE_CACHE_MS = 5 * 60 * 1000;
const LMS_SUBJECT = "[누오서포트] 알림";

function authorization(apiKey: string, apiSecret: string) {
  const date = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString("hex");
  const signature = crypto.createHmac("sha256", apiSecret).update(date + salt).digest("hex");
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

function normalize(text: string) {
  return text.replace(/\r\n/g, "\n").trim();
}

type TemplateCheck = { usable: true } | { usable: false; reason: string };

const templateCache = new Map<string, { at: number; check: TemplateCheck }>();

/**
 * 환경변수의 템플릿 ID가 카카오 승인 상태이고 본문이 lib/alimtalk-templates.ts 원문과 같은지 확인합니다.
 * 구버전 템플릿 ID가 남아 있어도 다른 양식이 발송되지 않도록 막습니다.
 */
async function checkTemplate(
  apiKey: string,
  apiSecret: string,
  templateId: string,
  kind: AlimtalkTemplateKind,
): Promise<TemplateCheck> {
  const cacheKey = `${kind}:${templateId}`;
  const cached = templateCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TEMPLATE_CACHE_MS) return cached.check;

  let check: TemplateCheck;
  try {
    const response = await fetch(`${SOLAPI_BASE}/kakao/v2/templates/${encodeURIComponent(templateId)}`, {
      headers: { Authorization: authorization(apiKey, apiSecret) },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!response.ok) {
      check = { usable: false, reason: `템플릿 조회 실패 HTTP ${response.status}` };
    } else {
      const body = (await response.json()) as { status?: string; content?: string };
      if (body.status !== "APPROVED") {
        check = { usable: false, reason: `템플릿 미승인(${body.status ?? "unknown"})` };
      } else if (normalize(body.content ?? "") !== normalize(ALIMTALK_TEMPLATES[kind].content)) {
        check = { usable: false, reason: "등록 템플릿 본문이 최신 양식과 다름" };
      } else {
        check = { usable: true };
      }
    }
  } catch (error) {
    return { usable: false, reason: error instanceof Error ? error.message : "템플릿 조회 오류" };
  }

  templateCache.set(cacheKey, { at: Date.now(), check });
  return check;
}

async function postMessage(apiKey: string, apiSecret: string, message: Record<string, unknown>) {
  const response = await fetch(`${SOLAPI_BASE}/messages/v4/send`, {
    method: "POST",
    headers: {
      Authorization: authorization(apiKey, apiSecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ message }),
    signal: AbortSignal.timeout(5000),
  });
  return { response, body: await response.text() };
}

function lmsFallbackEnabled() {
  return (process.env.SOLAPI_LMS_FALLBACK?.trim().toLowerCase() ?? "") !== "off";
}

/**
 * 솔라피 카카오 알림톡 발송.
 * - 본문·버튼은 lib/alimtalk-templates.ts 원문에 변수를 채워 만들며, 승인된 동일 원문 템플릿일 때만 알림톡으로 보냅니다.
 * - 템플릿이 미승인·구버전이거나 알림톡 발송이 거절되면 같은 본문(의뢰 상세 링크 포함)을 LMS로 대체 발송합니다.
 *   SOLAPI_LMS_FALLBACK=off 이면 대체 발송 없이 실패로 처리합니다.
 * - 키/발신번호/채널이 없으면 예외 없이 dry-run 로그만 남깁니다.
 */
export async function sendAlimtalk(message: AlimtalkMessage): Promise<SendResult> {
  const template = ALIMTALK_TEMPLATES[message.kind];
  const apiKey = process.env.SOLAPI_API_KEY?.trim() ?? "";
  const apiSecret = process.env.SOLAPI_API_SECRET?.trim() ?? "";
  const from = (process.env.SOLAPI_FROM?.trim() ?? "").replace(/\D/g, "");
  const pfId = process.env.SOLAPI_PF_ID?.trim() ?? "";
  const templateId = process.env[template.envKey]?.trim() ?? "";
  const to = message.to.replace(/\D/g, "");

  const missing = templateVariableNames(template.content).filter((key) => !(key in message.variables));
  if (missing.length > 0) {
    console.error(`[solapi] ${template.name} 변수 누락: ${missing.join(", ")}`);
    return { ok: false, dryRun: false, reason: `변수 누락: ${missing.join(", ")}` };
  }

  const text = renderTemplate(template.content, message.variables);
  const buttons = renderAlimtalkButtons(message.kind, message.variables);

  const reason = !apiKey || !apiSecret
    ? "SOLAPI_API_KEY 또는 SOLAPI_API_SECRET 없음"
    : !from
      ? "SOLAPI_FROM 없음"
      : "";
  if (reason) {
    console.info(`[solapi:dry-run] to=${to} reason=${reason}\n${text}`);
    return { ok: true, dryRun: true, reason };
  }

  try {
    let alimtalkSkipReason = !pfId ? "SOLAPI_PF_ID 없음" : !templateId ? `${template.envKey} 없음` : "";
    if (!alimtalkSkipReason) {
      const check = await checkTemplate(apiKey, apiSecret, templateId, message.kind);
      if (!check.usable) alimtalkSkipReason = check.reason;
    }

    if (!alimtalkSkipReason) {
      const kakaoOptions = { pfId, templateId, disableSms: true, variables: message.variables };
      let result = await postMessage(apiKey, apiSecret, { to, from, text, kakaoOptions: { ...kakaoOptions, buttons } });
      if (!result.response.ok) {
        console.warn(`[solapi] 버튼 포함 알림톡 발송 실패(${result.response.status}), 템플릿 버튼으로 재시도합니다.`);
        result = await postMessage(apiKey, apiSecret, { to, from, text, kakaoOptions });
      }
      if (result.response.ok) {
        console.info(`[solapi] alimtalk ${result.response.status} ${result.body.slice(0, 300)}`);
        return { ok: true, dryRun: false, reason: "", channel: "alimtalk" };
      }
      alimtalkSkipReason = `알림톡 HTTP ${result.response.status} ${result.body.slice(0, 200)}`;
    }

    if (!lmsFallbackEnabled()) {
      console.error(`[solapi] ${template.name} 알림톡 불가(${alimtalkSkipReason}), LMS 대체 발송 꺼짐`);
      return { ok: false, dryRun: false, reason: alimtalkSkipReason };
    }

    console.warn(`[solapi] ${template.name} 알림톡 불가(${alimtalkSkipReason}), LMS로 대체 발송합니다.`);
    const lms = await postMessage(apiKey, apiSecret, { to, from, text, subject: LMS_SUBJECT, type: "LMS" });
    if (!lms.response.ok) {
      console.error(`[solapi] LMS ${lms.response.status} ${lms.body.slice(0, 300)}`);
      return { ok: false, dryRun: false, reason: `LMS HTTP ${lms.response.status}` };
    }
    console.info(`[solapi] lms ${lms.response.status} ${lms.body.slice(0, 300)}`);
    return { ok: true, dryRun: false, reason: "", channel: "lms" };
  } catch (error) {
    const reasonText = error instanceof Error ? error.message : "발송 요청 실패";
    console.error(`[solapi] ${reasonText}`);
    return { ok: false, dryRun: false, reason: reasonText };
  }
}

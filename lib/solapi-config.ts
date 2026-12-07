import "server-only";

import { ALIMTALK_TEMPLATES, type AlimtalkTemplateKind } from "@/lib/alimtalk-templates";

/**
 * 누오서포트 전용 알림톡 채널/템플릿 설정.
 *
 * 기존 '포스IT코리아' 채널에서 쓰던 SOLAPI_PF_ID / SOLAPI_TPL_JOB_* 키는 더 이상 발송에 사용하지 않습니다.
 * 누오서포트 전용 키(SOLAPI_NUO_PF_ID, SOLAPI_NUO_TPL_JOB_*)가 비어 있으면 어떤 경우에도
 * 기존 채널·구 템플릿으로 대체 발송하지 않고 발송 자체를 막습니다.
 *
 * 이 파일은 환경변수 "값"을 로그·오류 문구에 절대 싣지 않고, 키 이름만 사용합니다.
 */

export const NUO_PF_ENV_KEY = "SOLAPI_NUO_PF_ID";

/** 이전(포스IT코리아) 설정 키. 새 설정과 같은 값이 들어오면 발송을 막는 용도로만 읽습니다. */
const LEGACY_PF_ENV_KEYS = ["SOLAPI_PF_ID"];
const LEGACY_TEMPLATE_ENV_KEYS = ["SOLAPI_TPL_JOB_OPEN", "SOLAPI_TPL_JOB_MATCHED", "SOLAPI_TPL_JOB_COMPLETED", "SOLAPI_TPL_JOB_CANCELLED"];
/** 운영자가 추가로 차단하고 싶은 채널/템플릿 ID 목록(쉼표 구분). */
const BLOCKED_PF_ENV_KEY = "SOLAPI_BLOCKED_PF_IDS";
const BLOCKED_TEMPLATE_ENV_KEY = "SOLAPI_BLOCKED_TEMPLATE_IDS";

export type AlimtalkTarget =
  | { ready: true; pfId: string; templateId: string }
  | { ready: false; reason: string };

function readEnv(key: string) {
  return process.env[key]?.trim() ?? "";
}

function readList(key: string) {
  return readEnv(key)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function blockedValues(envKeys: string[], listKey: string) {
  return new Set([...envKeys.map(readEnv), ...readList(listKey)].filter(Boolean));
}

/**
 * 알림톡 발송에 쓸 새 채널(pfId)·템플릿 ID를 확정합니다.
 * 설정 누락 또는 구 채널/구 템플릿 값과 동일하면 ready:false 로 돌려 발송을 막습니다.
 */
export function resolveAlimtalkTarget(kind: AlimtalkTemplateKind): AlimtalkTarget {
  const template = ALIMTALK_TEMPLATES[kind];
  const pfId = readEnv(NUO_PF_ENV_KEY);
  const templateId = readEnv(template.envKey);

  const missingKeys = [!pfId ? NUO_PF_ENV_KEY : "", !templateId ? template.envKey : ""].filter(Boolean);
  if (missingKeys.length > 0) {
    return { ready: false, reason: `누오서포트 전용 알림톡 설정 누락: ${missingKeys.join(", ")}` };
  }

  if (blockedValues(LEGACY_PF_ENV_KEYS, BLOCKED_PF_ENV_KEY).has(pfId)) {
    return {
      ready: false,
      reason: `${NUO_PF_ENV_KEY} 가 기존(포스IT코리아) 채널과 같아 발송을 차단했습니다. 누오서포트 전용 발신프로필 ID로 바꿔 주세요.`,
    };
  }
  if (blockedValues(LEGACY_TEMPLATE_ENV_KEYS, BLOCKED_TEMPLATE_ENV_KEY).has(templateId)) {
    return {
      ready: false,
      reason: `${template.envKey} 가 기존 템플릿과 같아 발송을 차단했습니다. 새 채널에서 승인된 템플릿 ID로 바꿔 주세요.`,
    };
  }

  return { ready: true, pfId, templateId };
}

// 솔라피(카카오)에 등록·검수된 알림톡 템플릿 원문.
// 이 파일을 수정하면 scripts/solapi-templates.mjs 로 새 누오서포트 채널(SOLAPI_NUO_PF_ID)에
// 템플릿을 등록·검수 요청하고, 승인된 템플릿 ID를 SOLAPI_NUO_TPL_* 환경변수에 넣어야 발송됩니다.
// 기존 SOLAPI_PF_ID / SOLAPI_TPL_* (포스IT코리아) 값은 발송에 사용하지 않습니다.

export const JOB_DETAIL_BASE_URL = "https://nuo.positkorea.co.kr/jobs/";
const JOB_URL = `${JOB_DETAIL_BASE_URL}#{의뢰번호}`;

export type AlimtalkTemplateButton = {
  buttonType: "WL";
  buttonName: string;
  linkMo: string;
  linkPc: string;
};

export type AlimtalkTemplateDefinition = {
  envKey: string;
  name: string;
  categoryCode: string;
  content: string;
  buttons: AlimtalkTemplateButton[];
};

const detailButton: AlimtalkTemplateButton = {
  buttonType: "WL",
  buttonName: "의뢰 상세 보기",
  linkMo: JOB_URL,
  linkPc: JOB_URL,
};

export const ALIMTALK_TEMPLATES = {
  open: {
    envKey: "SOLAPI_NUO_TPL_JOB_OPEN",
    name: "누오서포트_신규의뢰접수_v2",
    categoryCode: "004002",
    buttons: [detailButton],
    content: [
      "[누오서포트] 신규 의뢰 접수 안내",
      "",
      "■ 의뢰업체 : #{의뢰업체}",
      "■ 의뢰자 연락처 : #{연락처}",
      "■ 의뢰지역 : #{의뢰지역}",
      "■ 작업희망일 : #{작업희망일}",
      "■ 의뢰유형 : #{의뢰유형}",
      "■ 의뢰내용 : #{의뢰내용}",
      "■ 의뢰금액 : #{의뢰금액}",
      "",
      "아래 링크에서 의뢰 상세를 확인하고 작업희망을 신청해 주세요.",
      `▶ 의뢰 상세: ${JOB_URL}`,
    ].join("\n"),
  },
  matched: {
    envKey: "SOLAPI_NUO_TPL_JOB_MATCHED",
    name: "누오서포트_작업자매칭완료_v2",
    categoryCode: "004003",
    buttons: [detailButton],
    content: [
      "[누오서포트] 작업자 매칭 완료 안내",
      "",
      "■ 의뢰업체명 : #{의뢰업체명}",
      "■ 의뢰자 전화번호 : #{의뢰자전화번호}",
      "",
      "#{의뢰자명}님이 #{작업희망자명}님을 작업자로 선택하였습니다. #{의뢰자명}님과 즉시 소통하시고 작업 수행을 진행해 주세요.",
      "",
      "아래 링크에서 의뢰 상세를 확인해 주세요.",
      `▶ 의뢰 상세: ${JOB_URL}`,
    ].join("\n"),
  },
} satisfies Record<string, AlimtalkTemplateDefinition>;

export type AlimtalkTemplateKind = keyof typeof ALIMTALK_TEMPLATES;

export function templateVariableNames(content: string) {
  return Array.from(new Set(content.match(/#\{[^}]+\}/g) ?? []));
}

export function renderTemplate(template: string, variables: Record<string, string>) {
  return template.replace(/#\{[^}]+\}/g, (key) => variables[key] ?? key);
}

export function renderAlimtalkButtons(kind: AlimtalkTemplateKind, variables: Record<string, string>) {
  return ALIMTALK_TEMPLATES[kind].buttons.map((button) => ({
    ...button,
    linkMo: renderTemplate(button.linkMo, variables),
    linkPc: renderTemplate(button.linkPc, variables),
  }));
}

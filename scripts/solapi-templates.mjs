// 솔라피 알림톡 템플릿 조회·등록·검수요청 도구.
// 키/시크릿/템플릿 ID 원문은 출력하지 않고 마스킹합니다.
//
//   node scripts/solapi-templates.mjs list
//   node scripts/solapi-templates.mjs create <open|matched>
//   node scripts/solapi-templates.mjs inspect <open|matched>
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ALIMTALK_TEMPLATES } from "../lib/alimtalk-templates.ts";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.join(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]]) continue;
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}
loadEnv();

const apiKey = process.env.SOLAPI_API_KEY?.trim();
const apiSecret = process.env.SOLAPI_API_SECRET?.trim();
const pfId = process.env.SOLAPI_NUO_PF_ID?.trim();
if (!apiKey || !apiSecret) {
  console.error("SOLAPI_API_KEY / SOLAPI_API_SECRET 가 설정되지 않았습니다.");
  process.exit(1);
}

const mask = (value) => (value ? `${value.slice(0, 4)}…${value.slice(-4)}` : "(없음)");

function authorization() {
  const date = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString("hex");
  const signature = crypto.createHmac("sha256", apiSecret).update(date + salt).digest("hex");
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

async function api(method, url, body) {
  const res = await fetch(`https://api.solapi.com${url}`, {
    method,
    headers: { Authorization: authorization(), "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

const TEMPLATES = ALIMTALK_TEMPLATES;
const ENV_TEMPLATE_KEYS = Object.values(TEMPLATES).map((tpl) => tpl.envKey);

// 기존(포스IT코리아) 채널 값이 새 키로 들어오지 않도록 확인합니다. (값은 출력하지 않음)
const legacyPfIds = [process.env.SOLAPI_PF_ID, ...(process.env.SOLAPI_BLOCKED_PF_IDS ?? "").split(",")]
  .map((v) => v?.trim())
  .filter(Boolean);

async function list() {
  const all = [];
  let startKey;
  for (let i = 0; i < 20; i += 1) {
    const qs = new URLSearchParams({ limit: "100" });
    if (startKey) qs.set("startKey", startKey);
    const { status, json } = await api("GET", `/kakao/v2/templates?${qs}`);
    if (status !== 200) {
      console.error(`템플릿 조회 실패 HTTP ${status}`, json.errorCode ?? "", json.errorMessage ?? "");
      process.exit(1);
    }
    all.push(...(json.templateList ?? []));
    if (!json.nextKey) break;
    startKey = json.nextKey;
  }

  console.log(`등록 템플릿 ${all.length}건 (채널 일치 여부는 SOLAPI_NUO_PF_ID 기준)\n`);
  for (const t of all) {
    const usedBy = ENV_TEMPLATE_KEYS.filter((key) => process.env[key]?.trim() === t.templateId);
    console.log("────────────────────────────────────────");
    console.log(`이름: ${t.name}`);
    console.log(`ID: ${mask(t.templateId)}  상태: ${t.status}  채널일치: ${t.channelId === pfId || t.pfId === pfId}`);
    console.log(`검수상태: ${t.kakaoTemplateStatus ?? t.inspectionStatus ?? "-"}  코드: ${t.code ?? "-"}`);
    console.log(`환경변수 연결: ${usedBy.length ? usedBy.join(", ") : "없음"}`);
    console.log(`변수: ${(t.variables ?? []).map((v) => v.name).join(", ") || "-"}`);
    console.log(`버튼: ${JSON.stringify(t.buttons ?? [])}`);
    console.log(`본문:\n${t.content}`);
    if (t.comments?.length) console.log(`검수 코멘트: ${JSON.stringify(t.comments)}`);
  }
  console.log("────────────────────────────────────────");
  for (const key of ENV_TEMPLATE_KEYS) {
    const value = process.env[key]?.trim();
    const found = value ? all.some((t) => t.templateId === value) : false;
    console.log(`${key}: ${value ? `설정됨(${mask(value)})` : "미설정"}${value ? ` / 솔라피에 존재: ${found}` : ""}`);
  }
}

async function create(kind) {
  const tpl = TEMPLATES[kind];
  if (!tpl) {
    console.error("사용법: create <open|matched>");
    process.exit(1);
  }
  if (!pfId) {
    console.error("SOLAPI_NUO_PF_ID(누오서포트 전용 발신프로필)가 설정되지 않았습니다.");
    process.exit(1);
  }
  if (legacyPfIds.includes(pfId)) {
    console.error("SOLAPI_NUO_PF_ID 가 기존(포스IT코리아) 채널과 같습니다. 누오서포트 전용 발신프로필 ID로 바꿔 주세요.");
    process.exit(1);
  }
  const { status, json } = await api("POST", "/kakao/v2/templates", {
    channelId: pfId,
    name: tpl.name,
    content: tpl.content,
    categoryCode: tpl.categoryCode,
    buttons: tpl.buttons,
  });
  console.log(`등록 응답 HTTP ${status}`);
  if (status >= 300) {
    console.log(`errorCode=${json.errorCode ?? "-"} errorMessage=${json.errorMessage ?? JSON.stringify(json).slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`템플릿 등록됨: ${json.name} ID=${mask(json.templateId)} 상태=${json.status}`);
  const out = `.env.solapi-nuo-${kind}`;
  fs.writeFileSync(path.join(process.cwd(), out), `${json.templateId}\n`);
  console.log(`템플릿 ID 원문은 ${out} (git 제외 파일)에만 저장했습니다.`);
}

async function inspect(kind) {
  const file = path.join(process.cwd(), `.env.solapi-nuo-${kind}`);
  if (!fs.existsSync(file)) {
    console.error(`${file} 이 없습니다. 먼저 create ${kind} 를 실행하세요.`);
    process.exit(1);
  }
  const templateId = fs.readFileSync(file, "utf8").trim();
  const { status, json } = await api("PUT", `/kakao/v2/templates/${templateId}/inspection`);
  console.log(`검수요청 응답 HTTP ${status} 상태=${json.status ?? "-"} ${json.errorCode ?? ""} ${json.errorMessage ?? ""}`);
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "create") await create(arg);
else if (cmd === "inspect") await inspect(arg);
else await list();

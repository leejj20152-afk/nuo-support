import { WORK_TYPES, normalizePhone, seoulLocalToIso } from "@/lib/format";
import { isActivityPurpose } from "@/lib/points-constants";
import { isKnownRegion, uniqueRegions, type Region } from "@/lib/regions";
import type { ActivityPurpose } from "@/lib/types";

export function validateEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validatePhone(phone: string) {
  return /^01[016789]\d{7,8}$/.test(phone);
}

export function optionalHttpUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return { ok: true as const, value: null };
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return { ok: false as const, message: "링크는 http 또는 https 주소여야 합니다." };
    }
    return { ok: true as const, value: url.toString() };
  } catch {
    return { ok: false as const, message: "링크 주소를 다시 확인해 주세요." };
  }
}

export function parseSignup(input: {
  memberType: string;
  activityPurpose?: string;
  companyName: string;
  contactName: string;
  phone: string;
  baseLocation: string;
  email: string;
  password: string;
  regions: Region[];
}) {
  let memberType: "company" | "freelancer";
  if (input.memberType === "freelancer") memberType = "freelancer";
  else if (input.memberType === "company") memberType = "company";
  else return { ok: false as const, message: "회원 유형을 선택해 주세요." };

  const rawPurpose = input.activityPurpose ?? "both";
  if (!isActivityPurpose(rawPurpose)) {
    return { ok: false as const, message: "가입 목적을 선택해 주세요." };
  }
  const activityPurpose: ActivityPurpose = rawPurpose;

  const companyName = memberType === "freelancer" ? "프리랜서" : input.companyName.trim();
  const contactName = input.contactName.trim();
  const phone = normalizePhone(input.phone);
  const baseLocation = input.baseLocation.trim();
  const email = input.email.trim().toLowerCase();
  const regions = uniqueRegions(input.regions);

  if (memberType === "company" && (companyName.length < 2 || companyName.length > 80)) {
    return { ok: false as const, message: "업체명을 2자 이상 입력해 주세요." };
  }
  if (contactName.length < 2 || contactName.length > 40) {
    return { ok: false as const, message: "담당자 이름을 2자 이상 입력해 주세요." };
  }
  if (!validatePhone(phone)) {
    return { ok: false as const, message: "휴대전화번호는 010으로 시작하는 숫자로 입력해 주세요." };
  }
  if (baseLocation.length < 2 || baseLocation.length > 120) {
    return { ok: false as const, message: "기본 소재지를 입력해 주세요." };
  }
  if (!validateEmail(email)) {
    return { ok: false as const, message: "로그인에 사용할 이메일을 확인해 주세요." };
  }
  if (input.password.length < 8) {
    return { ok: false as const, message: "비밀번호는 8자 이상으로 설정해 주세요." };
  }
  if (regions.length < 1) {
    return { ok: false as const, message: "활동 가능 지역을 1곳 이상 선택해 주세요." };
  }
  if (regions.length > 300) {
    return { ok: false as const, message: "활동 가능 지역은 300곳까지 선택할 수 있습니다." };
  }

  return {
    ok: true as const,
    value: {
      memberType,
      activityPurpose,
      companyName,
      contactName,
      phone,
      baseLocation,
      email,
      password: input.password,
      regions,
    },
  };
}

export function parseJob(input: {
  sido: string;
  sigungu: string;
  addressDetail: string;
  workType: string;
  visitLocal: string;
  description: string;
  feeDigits: string;
}) {
  if (!isKnownRegion(input.sido, input.sigungu)) {
    return { ok: false as const, message: "현장 지역을 선택해 주세요." };
  }

  const addressDetail = input.addressDetail.trim();
  if (addressDetail.length < 2 || addressDetail.length > 200) {
    return { ok: false as const, message: "상세 주소를 입력해 주세요." };
  }

  const workType = (WORK_TYPES as readonly string[]).includes(input.workType) ? input.workType : "";
  if (!workType) return { ok: false as const, message: "작업 유형을 선택해 주세요." };

  if (!input.visitLocal) {
    return { ok: false as const, message: "희망 방문 일시를 선택해 주세요." };
  }
  const visitAt = seoulLocalToIso(input.visitLocal);
  if (Number.isNaN(Date.parse(visitAt))) {
    return { ok: false as const, message: "희망 방문 일시를 다시 선택해 주세요." };
  }
  if (Date.parse(visitAt) < Date.now() - 5 * 60 * 1000) {
    return { ok: false as const, message: "희망 방문 일시는 현재 이후로 선택해 주세요." };
  }

  const description = input.description.trim();
  if (description.length < 5 || description.length > 2000) {
    return { ok: false as const, message: "상세 작업 내용을 5자 이상 입력해 주세요." };
  }

  if (!/^\d+$/.test(input.feeDigits)) {
    return { ok: false as const, message: "외주용역비를 숫자로 입력해 주세요." };
  }
  const fee = Number(input.feeDigits);
  if (!Number.isSafeInteger(fee) || fee <= 0 || fee > 100_000_000) {
    return { ok: false as const, message: "외주용역비는 1원 이상 1억 원 이하로 입력해 주세요." };
  }

  return {
    ok: true as const,
    value: {
      sido: input.sido,
      sigungu: input.sigungu,
      addressDetail,
      workType,
      visitAt,
      description,
      fee,
    },
  };
}

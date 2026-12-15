import { normalizeActivitySchedule, type ActivitySchedule } from "@/lib/activity-schedule";
import {
  WORK_TYPES,
  normalizeBusinessNumber,
  normalizePhone,
  seoulLocalToIso,
} from "@/lib/format";
import { isActivityPurpose } from "@/lib/activity-purpose";
import { isKnownRegion, uniqueRegions, type Region } from "@/lib/regions";
import type { ActivityPurpose, IdPhotoKind } from "@/lib/types";

export function validateEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validatePhone(phone: string) {
  return /^01[016789]\d{7,8}$/.test(phone);
}

export function validateCompanyPhone(phoneDigits: string) {
  return /^(0\d{8,11}|1[568]\d{6})$/.test(phoneDigits);
}

const BUSINESS_NUMBER_WEIGHTS = [1, 3, 7, 1, 3, 7, 1, 3, 5];

/** 사업자등록번호 10자리 형식과 국세청 체크디지트(마지막 자리)를 검증합니다. */
export function validateBusinessNumber(digits: string) {
  if (!/^\d{10}$/.test(digits)) return false;
  const d = digits.split("").map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += d[i] * BUSINESS_NUMBER_WEIGHTS[i];
  sum += Math.floor((d[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === d[9];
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
  businessNumber?: string;
  contactName: string;
  phone: string;
  companyPhone?: string;
  postcode?: string;
  companyAddress?: string;
  companyAddressDetail?: string;
  baseLocation?: string;
  idPhotoKind?: string;
  email: string;
  password: string;
  regions: Region[];
  activityDays?: unknown;
  activityStartHour?: unknown;
  activityEndHour?: unknown;
  jobTitle?: string;
  signupMode?: string;
  crewOwnerId?: string;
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

  const rawPhotoKind = input.idPhotoKind ?? "id_photo";
  if (memberType === "freelancer" && rawPhotoKind !== "id_photo") {
    return {
      ok: false as const,
      message: "프리랜서 회원은 업체 로고를 등록할 수 없으며 본인 증명사진만 업로드할 수 있습니다.",
    };
  }
  const idPhotoKind: IdPhotoKind =
    memberType === "company" && rawPhotoKind === "company_logo" ? "company_logo" : "id_photo";

  const jobTitle = (input.jobTitle ?? "").trim();
  if (jobTitle.length < 1 || jobTitle.length > 30) {
    return { ok: false as const, message: "직급을 1자 이상 30자 이내로 입력해 주세요." };
  }
  const crewMode = memberType === "company" && input.signupMode === "crew";
  const crewOwnerId = (input.crewOwnerId ?? "").trim();
  if (crewMode && !/^[0-9a-f-]{36}$/i.test(crewOwnerId)) {
    return { ok: false as const, message: "연대등록할 등록 사업자를 검색해서 선택해 주세요." };
  }

  const companyName = memberType === "freelancer" ? "프리랜서" : input.companyName.trim();
  const businessNumber =
    memberType === "freelancer" ? null : normalizeBusinessNumber(input.businessNumber ?? "");
  const contactName = input.contactName.trim();
  const phone = normalizePhone(input.phone);
  const companyPhoneDigits = normalizePhone(input.companyPhone ?? "");
  const postcode = (input.postcode ?? "").replace(/\D/g, "").slice(0, 6) || null;
  const companyAddress = (input.companyAddress ?? "").trim();
  const companyAddressDetail = (input.companyAddressDetail ?? "").trim();
  const email = input.email.trim().toLowerCase();
  const regions = uniqueRegions(input.regions);

  if (memberType === "company" && (companyName.length < 2 || companyName.length > 80)) {
    return { ok: false as const, message: "업체명을 2자 이상 입력해 주세요." };
  }
  if (memberType === "company") {
    if (!businessNumber || !/^\d{10}$/.test(businessNumber)) {
      return { ok: false as const, message: "사업자번호 10자리를 정확히 입력해 주세요." };
    }
    if (!validateBusinessNumber(businessNumber)) {
      return { ok: false as const, message: "유효하지 않은 사업자등록번호입니다. 번호를 다시 확인해 주세요." };
    }
  }
  if (contactName.length < 2 || contactName.length > 40) {
    return { ok: false as const, message: "담당자 이름을 2자 이상 입력해 주세요." };
  }
  if (!validatePhone(phone)) {
    return { ok: false as const, message: "휴대전화번호는 010으로 시작하는 숫자로 입력해 주세요." };
  }
  if (!crewMode && (!companyPhoneDigits || !validateCompanyPhone(companyPhoneDigits))) {
    return {
      ok: false as const,
      message: "업체 전화번호(지역번호·070·대표번호·연락번호)를 정확히 입력해 주세요.",
    };
  }

  const resolvedPrimaryAddr = crewMode
    ? companyAddress || (input.baseLocation ?? "").trim() || "소속 사업장"
    : companyAddress || (input.baseLocation ?? "").trim();
  if (!crewMode && (resolvedPrimaryAddr.length < 2 || resolvedPrimaryAddr.length > 160)) {
    return { ok: false as const, message: "업체 주소지를 주소 검색 또는 직접 입력해 주세요." };
  }
  if (companyAddressDetail.length > 120) {
    return { ok: false as const, message: "세부주소지는 120자 이내로 입력해 주세요." };
  }

  // 기존 base_location 컬럼 및 트리거 호환용 요약 주소 (최대 120자)
  const composedAddress = [resolvedPrimaryAddr, companyAddressDetail]
    .filter(Boolean)
    .join(" ")
    .trim()
    .slice(0, 120);

  if (!validateEmail(email)) {
    return { ok: false as const, message: "로그인에 사용할 이메일을 확인해 주세요." };
  }
  if (input.password.length < 8) {
    return { ok: false as const, message: "비밀번호는 8자 이상으로 설정해 주세요." };
  }
  if (!crewMode && regions.length < 1) {
    return { ok: false as const, message: "활동 가능 지역을 1곳 이상 선택해 주세요." };
  }
  if (regions.length > 300) {
    return { ok: false as const, message: "활동 가능 지역은 300곳까지 선택할 수 있습니다." };
  }

  const scheduleResult = parseActivitySchedule({
    days: input.activityDays,
    startHour: input.activityStartHour,
    endHour: input.activityEndHour,
  });
  if (!scheduleResult.ok) return scheduleResult;
  const activitySchedule: ActivitySchedule = scheduleResult.value;

  return {
    ok: true as const,
    value: {
      memberType,
      activityPurpose,
      idPhotoKind,
      companyName,
      contactName,
      phone,
      companyPhone: companyPhoneDigits || phone,
      postcode,
      companyAddress: resolvedPrimaryAddr,
      companyAddressDetail: companyAddressDetail || null,
      baseLocation: composedAddress,
      email,
      password: input.password,
      regions,
      activitySchedule,
      jobTitle,
      businessNumber: crewMode ? null : businessNumber,
      crewBusinessNumber: crewMode ? businessNumber : null,
      crewOwnerId: crewMode ? crewOwnerId : null,
    },
  };
}

export function parseProfileUpdate(input: {
    contactName: string;
    phone: string;
    companyPhone: string;
    postcode?: string;
    companyAddress: string;
    companyAddressDetail?: string;
    regions: Region[];
}) {
  const contactName = input.contactName.trim();
  const phone = normalizePhone(input.phone);
  const companyPhone = normalizePhone(input.companyPhone);
  const postcode = (input.postcode ?? "").replace(/\D/g, "").slice(0, 6) || null;
  const companyAddress = input.companyAddress.trim();
  const companyAddressDetail = (input.companyAddressDetail ?? "").trim();
  const regions = uniqueRegions(input.regions);

  if (contactName.length < 2 || contactName.length > 40) {
    return { ok: false as const, message: "담당자 이름을 2자 이상 입력해 주세요." };
  }
  if (!validatePhone(phone)) {
    return { ok: false as const, message: "휴대전화번호는 010으로 시작하는 숫자로 입력해 주세요." };
  }
  if (!companyPhone || !validateCompanyPhone(companyPhone)) {
    return { ok: false as const, message: "업체 전화번호(지역번호·070·대표번호·연락번호)를 정확히 입력해 주세요." };
  }
  if (companyAddress.length < 2 || companyAddress.length > 160) {
    return { ok: false as const, message: "업체 주소지를 주소 검색 또는 직접 입력해 주세요." };
  }
  if (companyAddressDetail.length > 120) {
    return { ok: false as const, message: "세부주소지는 120자 이내로 입력해 주세요." };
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
      contactName,
      phone,
      companyPhone,
      postcode,
      companyAddress,
      companyAddressDetail: companyAddressDetail || null,
      baseLocation: [companyAddress, companyAddressDetail].filter(Boolean).join(" ").trim().slice(0, 120),
      regions,
    },
  };
}

export const JOB_REFERENCE_MAX_LENGTH = 50;

export function parseJob(input: {
  sido: string;
  sigungu: string;
  addressDetail?: string;
  workType: string;
  visitLocal: string;
  isUrgent?: boolean;
  description: string;
  feeDigits: string;
  vanCompany?: string;
  posProgram?: string;
}) {
  if (!isKnownRegion(input.sido, input.sigungu)) {
    return { ok: false as const, message: "현장 지역(시/도, 시/군/구)을 선택해 주세요." };
  }

  const workType = (WORK_TYPES as readonly string[]).includes(input.workType) ? input.workType : "";
  if (!workType) return { ok: false as const, message: "의뢰유형을 선택해 주세요." };

  let visitAt = "";
  if (input.isUrgent) {
    visitAt = new Date(0).toISOString(); // 1970-01-01T00:00:00.000Z
  } else {
    if (!input.visitLocal) {
      return { ok: false as const, message: "희망 방문 일시를 선택해 주세요." };
    }
    visitAt = seoulLocalToIso(input.visitLocal);
    if (Number.isNaN(Date.parse(visitAt))) {
      return { ok: false as const, message: "희망 방문 일시를 다시 선택해 주세요." };
    }
    if (Date.parse(visitAt) < Date.now() - 5 * 60 * 1000) {
      return { ok: false as const, message: "희망 방문 일시는 현재 이후로 선택해 주세요." };
    }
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

  const vanCompany = (input.vanCompany ?? "").replace(/\s+/g, " ").trim();
  const posProgram = (input.posProgram ?? "").replace(/\s+/g, " ").trim();
  if (vanCompany.length > JOB_REFERENCE_MAX_LENGTH || posProgram.length > JOB_REFERENCE_MAX_LENGTH) {
    return {
      ok: false as const,
      message: `밴 사·포스프로그램은 각각 ${JOB_REFERENCE_MAX_LENGTH}자 이내로 입력해 주세요.`,
    };
  }

  return {
    ok: true as const,
    value: {
      sido: input.sido,
      sigungu: input.sigungu,
      // 지역 보안 정책: 세부 주소(번지·매장명 등)는 수집·저장하지 않고 매칭 후 당사자 간 직접 안내
      addressDetail: "매칭 후 당사자 직접 안내",
      workType,
      visitAt,
      isUrgent: Boolean(input.isUrgent),
      description,
      fee,
      vanCompany: vanCompany || null,
      posProgram: posProgram || null,
    },
  };
}

export function parseActivitySchedule(input: { days: unknown; startHour: unknown; endHour: unknown }) {
  if (!Array.isArray(input.days) || input.days.length === 0) {
    return { ok: false as const, message: "푸시 수신 요일을 1개 이상 선택해 주세요." };
  }
  const schedule = normalizeActivitySchedule(input.days, input.startHour, input.endHour);
  if (!schedule) {
    return {
      ok: false as const,
      message: "푸시 수신 시간대를 다시 선택해 주세요. 시작과 종료 시각은 같을 수 없습니다.",
    };
  }
  return { ok: true as const, value: schedule };
}

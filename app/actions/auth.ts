"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { verifyBusinessRegistration } from "@/lib/business-verify";
import { findActiveBusinessOwner, insertCrewMembership, listOwnerRegions } from "@/lib/crew-data";
import { ID_PHOTO_BUCKET, uploadIdPhotoForUser, validateIdPhotoFile } from "@/lib/id-photo";
import { nowKstIso } from "@/lib/kst";
import { notifyAdminsOfPendingSignup, notifyOwnerOfCrewApplication } from "@/lib/notifications";
import { INITIAL_SIGNUP_POINTS, isActivityPurpose } from "@/lib/points-constants";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { ActivitySchedule } from "@/lib/activity-schedule";
import type { ActivityPurpose, IdPhotoKind } from "@/lib/types";
import { parseActivitySchedule, parseProfileUpdate, parseSignup } from "@/lib/validators";
import { uniqueRegions, type Region } from "@/lib/regions";

function authMessage(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login") || lower.includes("invalid credentials")) {
    return "이메일 또는 비밀번호가 올바르지 않습니다.";
  }
  if (lower.includes("already registered") || lower.includes("already been registered")) {
    return "이미 가입된 이메일입니다.";
  }
  if (lower.includes("permanently_withdrawn_business_number")) {
    return "영구탈퇴 이력으로 인해 이 사업자번호로는 다시 가입할 수 없습니다.";
  }
  if (lower.includes("profiles_active_business_number")) {
    return "이미 등록된 사업자번호입니다. 등록 사업자를 검색해 연대등록으로 가입해 주세요.";
  }
  if (lower.includes("database error")) {
    return "서버에서 가입 정보를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요. 계속되면 관리자에게 문의해 주세요.";
  }
  return "요청을 처리하지 못했습니다. 입력값을 다시 확인해 주세요.";
}

type ParsedSignupValue = {
  memberType: "company" | "freelancer";
  activityPurpose: ActivityPurpose;
  idPhotoKind: IdPhotoKind;
  companyName: string;
  businessNumber: string | null;
  contactName: string;
  phone: string;
  companyPhone: string;
  postcode: string | null;
  companyAddress: string;
  companyAddressDetail: string | null;
  baseLocation: string;
  email: string;
  password: string;
  regions: Region[];
  activitySchedule: ActivitySchedule;
  jobTitle: string;
  crewBusinessNumber: string | null;
  crewOwnerId: string | null;
};

function activityScheduleColumns(schedule: ActivitySchedule) {
  return {
    activity_days: schedule.days,
    activity_start_hour: schedule.startHour,
    activity_end_hour: schedule.endHour,
  };
}

function isMissingActivityScheduleCol(message: string, code?: string) {
  return (
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("activity_days") ||
    message.includes("activity_start_hour") ||
    message.includes("activity_end_hour")
  );
}

type BusinessVerifyStatus = "verified" | "unverified" | "check_failed";

/**
 * 업체 가입 시 국세청 상태조회로 사업자등록번호를 확인합니다.
 * 미등록·휴업·폐업은 가입을 차단하고, 조회 키 미설정·일시 오류는 가입을 허용하되 관리자 수동 확인 대상으로 기록합니다.
 */
async function verifySignupBusiness(value: ParsedSignupValue) {
  if (value.memberType !== "company" || !value.businessNumber) {
    return { ok: true as const, status: null };
  }
  const result = await verifyBusinessRegistration(value.businessNumber);
  if (result.kind === "blocked") return { ok: false as const, message: result.message };
  const status: BusinessVerifyStatus =
    result.kind === "active" ? "verified" : result.code === "not_configured" ? "unverified" : "check_failed";
  return { ok: true as const, status };
}

async function recordBusinessVerification(userId: string, status: BusinessVerifyStatus | null) {
  if (!status) return;
  const admin = createAdminClient();
  if (!admin) return;
  const { error } = await admin
    .from("profiles")
    .update({
      business_verify_status: status,
      business_verified_at: status === "verified" ? nowKstIso() : null,
    })
    .eq("id", userId);
  if (error) console.error(`[auth:businessVerify] 결과 기록 실패 (${error.message})`);
}

/** 영구탈퇴로 차단된 사업자번호는 가입 전에 거절합니다. 조회 테이블이 없으면 가입은 계속합니다. */
async function rejectPermanentlyBlockedBusiness(businessNumber: string | null) {
  if (!businessNumber) return { ok: true as const };
  const admin = createAdminClient();
  if (!admin) return { ok: true as const };
  const { data, error } = await admin
    .from("blocked_business_numbers")
    .select("business_number")
    .eq("business_number", businessNumber)
    .maybeSingle();
  if (error) {
    const missing =
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      error.message.includes("blocked_business_numbers");
    if (!missing) console.error(`[signup] 영구탈퇴 사업자번호 조회 실패 (${error.message})`);
    return { ok: true as const };
  }
  if (data) {
    return {
      ok: false as const,
      message: "영구탈퇴 이력으로 인해 이 사업자번호로는 다시 가입할 수 없습니다.",
    };
  }
  return { ok: true as const };
}

/** 이미 쓰는 휴대전화번호는 가입 시도 전에 걸러 중복 안내를 정확히 보여줍니다. (profiles.phone 은 UNIQUE) */
async function rejectDuplicatePhone(phone: string) {
  const admin = createAdminClient();
  if (!admin) return { ok: true as const };
  const { data, error } = await admin.from("profiles").select("id").eq("phone", phone).limit(1);
  if (error) {
    console.error(`[signup] 휴대전화 중복 조회 실패 code=${error.code} message=${error.message}`);
    return { ok: true as const };
  }
  if (data && data.length > 0) {
    return { ok: false as const, message: "이미 등록된 휴대전화번호입니다. 로그인하거나 다른 번호로 가입해 주세요." };
  }
  return { ok: true as const };
}

/** Supabase 가입 오류를 원인별로 로그에 남기고(키·비밀번호 제외) 사용자에게는 구분된 안내만 돌려줍니다. */
function signUpFailure(
  error: { message: string; code?: string; status?: number; name?: string },
  value: ParsedSignupValue,
) {
  console.error(
    `[signup] auth.signUp 실패 code=${error.code ?? "-"} status=${error.status ?? "-"} name=${error.name ?? "-"} message=${error.message} mode=${value.crewOwnerId ? "crew" : "primary"} regions=${value.regions.length}`,
  );
  const lower = error.message.toLowerCase();
  if (error.code === "email_exists" || error.code === "user_already_exists") {
    return { ok: false as const, message: "이미 가입된 이메일입니다. 로그인하거나 다른 이메일로 가입해 주세요." };
  }
  if (lower.includes("duplicate key") && lower.includes("phone")) {
    return { ok: false as const, message: "이미 등록된 휴대전화번호입니다. 로그인하거나 다른 번호로 가입해 주세요." };
  }
  if (error.code === "unexpected_failure" || lower.includes("database error")) {
    return {
      ok: false as const,
      message: "서버에서 가입 정보를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요. 계속되면 관리자에게 문의해 주세요.",
    };
  }
  return { ok: false as const, message: authMessage(error.message) };
}

async function resolveSignupBusiness(value: ParsedSignupValue) {
  const lookupNumber = value.crewBusinessNumber ?? value.businessNumber;
  const blocked = await rejectPermanentlyBlockedBusiness(lookupNumber);
  if (!blocked.ok) return blocked;
  const phoneCheck = await rejectDuplicatePhone(value.phone);
  if (!phoneCheck.ok) return phoneCheck;

  if (value.crewOwnerId && value.crewBusinessNumber) {
    const owner = await findActiveBusinessOwner(value.crewBusinessNumber);
    if (!owner || owner.ownerId !== value.crewOwnerId) {
      return { ok: false as const, message: "선택한 등록 사업자를 다시 검색해 주세요." };
    }
    const ownerPhone =
      owner.companyPhone && owner.companyPhone.length >= 8 && owner.companyPhone.length <= 20
        ? owner.companyPhone
        : value.phone;
    const companyAddress = (owner.companyAddress || owner.baseLocation || value.companyAddress || "소속 사업장").slice(0, 160);
    const companyAddressDetail = (owner.companyAddressDetail || value.companyAddressDetail || "").slice(0, 120);
    const baseLocation = [companyAddress, companyAddressDetail].filter(Boolean).join(" ").trim().slice(0, 120);
    // 가입 트리거가 활동 지역 1곳 이상을 요구하므로, 연대 가입자는 소속 사업자의 활동 지역을 물려받습니다.
    const ownerRegions = uniqueRegions(await listOwnerRegions(owner.ownerId));
    if (ownerRegions.length < 1) {
      console.error(`[signup:crew] 소속 사업자 활동 지역이 없어 연대 가입을 진행하지 못했습니다. owner=${owner.ownerId}`);
      return {
        ok: false as const,
        message: "소속 사업자의 활동 지역 정보를 불러오지 못했습니다. 잠시 후 다시 시도하거나 최초가입자에게 문의해 주세요.",
      };
    }
    const next = {
      ...value,
      regions: ownerRegions,
      companyName: owner.companyName,
      businessNumber: null,
      companyPhone: ownerPhone,
      postcode: owner.postcode || value.postcode,
      companyAddress,
      companyAddressDetail: companyAddressDetail || null,
      baseLocation: baseLocation || companyAddress.slice(0, 120),
    };
    return { ok: true as const, value: next, verifyStatus: null as BusinessVerifyStatus | null };
  }

  if (value.memberType === "company" && value.businessNumber) {
    const owner = await findActiveBusinessOwner(value.businessNumber);
    if (owner) {
      return {
        ok: false as const,
        message: "이미 등록된 사업자번호입니다. 등록 사업자를 검색해 연대등록으로 가입해 주세요.",
      };
    }
  }

  const business = await verifySignupBusiness(value);
  if (!business.ok) return business;
  return { ok: true as const, value, verifyStatus: business.status };
}

async function attachCrewMembership(userId: string, value: ParsedSignupValue) {
  if (!value.crewOwnerId || !value.crewBusinessNumber) return { ok: true as const, attached: false };
  const crew = await insertCrewMembership({
    ownerId: value.crewOwnerId,
    memberId: userId,
    businessNumber: value.crewBusinessNumber,
    jobTitle: value.jobTitle,
  });
  if (!crew.ok) return crew;
  await notifyOwnerOfCrewApplication({
    ownerId: value.crewOwnerId,
    applicantId: userId,
    applicantName: value.contactName,
    jobTitle: value.jobTitle,
    companyName: value.companyName,
    businessNumber: value.crewBusinessNumber,
  });
  return { ok: true as const, attached: true };
}

function signupMetadata(value: ParsedSignupValue) {
  return {
    member_type: value.memberType,
    activity_purpose: value.activityPurpose,
    company_name: value.companyName,
    business_number: value.businessNumber ?? "",
    contact_name: value.contactName,
    phone: value.phone,
    company_phone: value.companyPhone,
    postcode: value.postcode,
    company_address: value.companyAddress,
    company_address_detail: value.companyAddressDetail,
    base_location: value.baseLocation,
    id_photo_kind: value.idPhotoKind,
    regions: value.regions,
    job_title: value.jobTitle,
  };
}

export async function signUp(input: {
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
  email: string;
  password: string;
  regions: Region[];
  activityDays?: number[];
  activityStartHour?: number;
  activityEndHour?: number;
  agreedToTerms?: boolean;
  jobTitle?: string;
  signupMode?: string;
  crewOwnerId?: string;
}) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }

  if (!input.agreedToTerms) {
    return { ok: false as const, message: "가입 전 필독 사항 확인 후 동의 체크박스에 체크해 주세요." };
  }

  const parsed = parseSignup(input);
  if (!parsed.ok) return parsed;
  const prepared = await resolveSignupBusiness(parsed.value);
  if (!prepared.ok) return prepared;
  const signupValue = prepared.value;

  const account = await createSignupAccount(signupValue);
  if (!account.ok) return account;
  const userId = account.userId;

  await ensureProfile(userId, signupValue, null);
  const crew = await attachCrewMembership(userId, signupValue);
  if (!crew.ok) return crew;
  await recordBusinessVerification(userId, prepared.verifyStatus);
  await notifyAdminsOfPendingSignup({
    userId,
    memberType: signupValue.memberType,
    activityPurpose: signupValue.activityPurpose,
    companyName: signupValue.companyName,
    contactName: signupValue.contactName,
    businessNumber: signupValue.businessNumber,
    phone: signupValue.phone,
    baseLocation: signupValue.baseLocation,
    businessVerifyStatus: prepared.verifyStatus,
  });
  revalidatePath("/", "layout");
  return { ok: true as const, signedIn: account.signedIn };
}

/**
 * 이메일 인증 메일 없이 계정을 만듭니다.
 * 서비스 키로 인증 완료 상태의 계정을 만든 뒤 바로 로그인 세션을 열어, Supabase 대시보드의
 * Confirm email 설정과 관계없이 가입 즉시 이어서 이용(승인 대기 화면)할 수 있게 합니다.
 * 서비스 키가 없으면 기존 방식(signUp)으로 되돌립니다.
 */
async function createSignupAccount(value: ParsedSignupValue) {
  const supabase = await createClient();
  const admin = createAdminClient();

  if (!admin) {
    const { data, error } = await supabase.auth.signUp({
      email: value.email,
      password: value.password,
      options: { data: signupMetadata(value) },
    });
    if (error) return signUpFailure(error, value);
    if (!data.user) return { ok: false as const, message: "가입 결과를 확인하지 못했습니다." };
    return { ok: true as const, userId: data.user.id, signedIn: Boolean(data.session) };
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: value.email,
    password: value.password,
    email_confirm: true,
    user_metadata: signupMetadata(value),
  });
  if (createErr) return signUpFailure(createErr, value);
  if (!created.user) return { ok: false as const, message: "가입 결과를 확인하지 못했습니다." };

  const { error: signInErr } = await supabase.auth.signInWithPassword({
    email: value.email,
    password: value.password,
  });
  if (signInErr) {
    console.warn(`[signup] 가입 직후 자동 로그인 실패 code=${signInErr.code ?? "-"} message=${signInErr.message}`);
  }
  return { ok: true as const, userId: created.user.id, signedIn: !signInErr };
}

export async function signUpWithForm(formData: FormData) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }

  const agreedToTerms = String(formData.get("agreedToTerms") ?? "") === "true";
  if (!agreedToTerms) {
    return { ok: false as const, message: "가입 전 필독 사항 확인 후 동의 체크박스에 체크해 주세요." };
  }

  let activityDays: unknown = [];
  try {
    activityDays = JSON.parse(String(formData.get("activityDays") ?? "[]"));
  } catch {
    activityDays = [];
  }

  let regions: Region[] = [];
  try {
    const rawRegions = String(formData.get("regions") ?? "[]");
    const decoded = JSON.parse(rawRegions);
    if (Array.isArray(decoded)) {
      regions = decoded.filter(
        (item): item is Region =>
          item && typeof item.sido === "string" && typeof item.sigungu === "string",
      );
    }
  } catch {
    regions = [];
  }

  const parsed = parseSignup({
    memberType: String(formData.get("memberType") ?? ""),
    activityPurpose: String(formData.get("activityPurpose") ?? "both"),
    companyName: String(formData.get("companyName") ?? ""),
    businessNumber: String(formData.get("businessNumber") ?? ""),
    contactName: String(formData.get("contactName") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    companyPhone: String(formData.get("companyPhone") ?? ""),
    postcode: String(formData.get("postcode") ?? ""),
    companyAddress: String(formData.get("companyAddress") ?? ""),
    companyAddressDetail: String(formData.get("companyAddressDetail") ?? ""),
    baseLocation: String(formData.get("baseLocation") ?? ""),
    idPhotoKind: String(formData.get("idPhotoKind") ?? "id_photo"),
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    regions,
    activityDays,
    activityStartHour: String(formData.get("activityStartHour") ?? ""),
    activityEndHour: String(formData.get("activityEndHour") ?? ""),
    jobTitle: String(formData.get("jobTitle") ?? ""),
    signupMode: String(formData.get("signupMode") ?? ""),
    crewOwnerId: String(formData.get("crewOwnerId") ?? ""),
  });
  if (!parsed.ok) return parsed;
  const prepared = await resolveSignupBusiness(parsed.value);
  if (!prepared.ok) return prepared;
  const signupValue = prepared.value;

  const isCrewSignup = Boolean(signupValue.crewOwnerId);
  const photoEntry = formData.get("idPhoto");
  const photoFile = photoEntry instanceof File && photoEntry.size > 0 ? photoEntry : null;
  if (!isCrewSignup && !photoFile) {
    return {
      ok: false as const,
      message:
        parsed.value.memberType === "freelancer"
          ? "가입확인서 제출을 위해 본인 증명사진을 첨부해 주세요."
          : "가입확인서 제출을 위해 업체 관계자 증명사진 또는 업체 로고를 첨부해 주세요.",
    };
  }

  if (photoFile) {
    const photoCheck = await validateIdPhotoFile(photoFile, {
      memberType: signupValue.memberType,
      photoKind: signupValue.idPhotoKind,
    });
    if (!photoCheck.ok) {
      return { ok: false as const, message: photoCheck.message };
    }
  }

  const account = await createSignupAccount(signupValue);
  if (!account.ok) return account;
  const newUserId = account.userId;

  const uploaded = photoFile
    ? await uploadIdPhotoForUser(newUserId, photoFile, {
        memberType: signupValue.memberType,
        photoKind: signupValue.idPhotoKind,
      })
    : { ok: false as const, path: null };
  const uploadedPath = uploaded.ok ? uploaded.path : null;

  await ensureProfile(newUserId, signupValue, uploadedPath);
  const crew = await attachCrewMembership(newUserId, signupValue);
  if (!crew.ok) return crew;
  await recordBusinessVerification(newUserId, prepared.verifyStatus);
  await notifyAdminsOfPendingSignup({
    userId: newUserId,
    memberType: signupValue.memberType,
    activityPurpose: signupValue.activityPurpose,
    companyName: signupValue.companyName,
    contactName: signupValue.contactName,
    businessNumber: signupValue.crewBusinessNumber ?? signupValue.businessNumber,
    phone: signupValue.phone,
    baseLocation: signupValue.baseLocation,
    businessVerifyStatus: prepared.verifyStatus,
  });
  revalidatePath("/", "layout");
  return {
    ok: true as const,
    signedIn: account.signedIn,
    photoSaved: uploaded.ok,
    crewApplied: crew.attached,
  };
}

function isMissingExtendedProfileCol(message: string, code?: string) {
  return (
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("business_number") ||
    message.includes("job_title") ||
    message.includes("company_phone") ||
    message.includes("postcode") ||
    message.includes("company_address") ||
    message.includes("id_photo_kind") ||
    message.includes("activity_purpose") ||
    message.includes("points") ||
    message.includes("id_photo_path")
  );
}

async function ensureProfile(
  userId: string,
  value: ParsedSignupValue,
  idPhotoPath: string | null,
) {
  const admin = createAdminClient();
  if (!admin) return;

  const extendedPayload = {
    id: userId,
    member_type: value.memberType,
    activity_purpose: value.activityPurpose,
    points: INITIAL_SIGNUP_POINTS,
    id_photo_path: idPhotoPath,
    id_photo_kind: value.idPhotoKind,
    job_title: value.jobTitle,
    company_name: value.companyName,
    business_number: value.businessNumber,
    contact_name: value.contactName,
    phone: value.phone,
    company_phone: value.companyPhone,
    postcode: value.postcode,
    company_address: value.companyAddress,
    company_address_detail: value.companyAddressDetail,
    base_location: value.baseLocation,
    status: "pending" as const,
    is_admin: false,
  };

  let { error } = await admin
    .from("profiles")
    .upsert(extendedPayload, { onConflict: "id", ignoreDuplicates: true });

  if (error && isMissingExtendedProfileCol(error.message, error.code)) {
    const midRetry = await admin.from("profiles").upsert(
      {
        id: userId,
        member_type: value.memberType,
        activity_purpose: value.activityPurpose,
        points: INITIAL_SIGNUP_POINTS,
        id_photo_path: idPhotoPath,
        company_name: value.companyName,
        contact_name: value.contactName,
        phone: value.phone,
        base_location: value.baseLocation,
        status: "pending" as const,
        is_admin: false,
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
    error = midRetry.error;

    if (error && isMissingExtendedProfileCol(error.message, error.code)) {
      const legacyRetry = await admin.from("profiles").upsert(
        {
          id: userId,
          member_type: value.memberType,
          company_name: value.companyName,
          contact_name: value.contactName,
          phone: value.phone,
          base_location: value.baseLocation,
          status: "pending" as const,
          is_admin: false,
        },
        { onConflict: "id", ignoreDuplicates: true },
      );
      error = legacyRetry.error;
    }
  }

  if (error) {
    console.error(`[signup] 프로필 보완 저장 실패: ${error.message}`);
    return;
  }

  // DB 트리거(handle_new_user)가 먼저 profiles 행을 생성한 경우에도 확장 필드 및 id_photo_path를 보완 업데이트
  const patchExtended: Record<string, unknown> = {
    business_number: value.businessNumber,
    company_phone: value.companyPhone,
    postcode: value.postcode,
    company_address: value.companyAddress,
    company_address_detail: value.companyAddressDetail,
    id_photo_kind: value.idPhotoKind,
    job_title: value.jobTitle,
  };
  if (idPhotoPath) {
    patchExtended.id_photo_path = idPhotoPath;
  }

  const { error: patchErr } = await admin
    .from("profiles")
    .update(patchExtended)
    .eq("id", userId);

  if (patchErr && isMissingExtendedProfileCol(patchErr.message, patchErr.code) && idPhotoPath) {
    const { error: photoOnlyErr } = await admin
      .from("profiles")
      .update({ id_photo_path: idPhotoPath })
      .eq("id", userId);
    if (photoOnlyErr) {
      console.error(`[signup] 증명사진 경로 저장 실패: ${photoOnlyErr.message}`);
    }
  }

  const { error: scheduleErr } = await admin
    .from("profiles")
    .update(activityScheduleColumns(value.activitySchedule))
    .eq("id", userId);
  if (scheduleErr) {
    console.error(`[signup] 활동 요일·시간대 저장 실패: ${scheduleErr.message}`);
  }

  const rows = value.regions.map((region) => ({
    profile_id: userId,
    sido: region.sido,
    sigungu: region.sigungu,
  }));
  const { error: regionError } = await admin
    .from("profile_regions")
    .upsert(rows, { onConflict: "profile_id,sido,sigungu", ignoreDuplicates: true });
  if (regionError) console.error(`[signup] 활동 지역 보완 저장 실패: ${regionError.message}`);
}

export async function updateMyActivityPurpose(purpose: string) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }
  if (!isActivityPurpose(purpose)) {
    return { ok: false as const, message: "올바른 활동 목적을 선택해 주세요." };
  }

  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 뒤 다시 시도해 주세요." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("update_my_activity_purpose", {
    p_purpose: purpose,
  });

  if (!error) {
    const body = (data ?? {}) as { ok?: boolean; code?: string };
    if (!body.ok) {
      return { ok: false as const, message: "활동 목적을 변경하지 못했습니다." };
    }
    revalidatePath("/me");
    revalidatePath("/jobs");
    revalidatePath("/jobs/new");
    revalidatePath("/admin");
    return { ok: true as const, activityPurpose: purpose };
  }

  // 마이그레이션 전 RPC 미존재 시 서비스 롤로 직접 업데이트 시도
  const admin = createAdminClient();
  if (admin) {
    const { error: adminError } = await admin
      .from("profiles")
      .update({ activity_purpose: purpose })
      .eq("id", session.user.id);

    if (!adminError) {
      revalidatePath("/me");
      revalidatePath("/jobs");
      revalidatePath("/jobs/new");
      revalidatePath("/admin");
      return { ok: true as const, activityPurpose: purpose };
    }

    if (
      adminError.code === "42703" ||
      adminError.code === "PGRST204" ||
      adminError.message.includes("activity_purpose")
    ) {
      return {
        ok: false as const,
        message: "DB 마이그레이션(supabase/migrate-points-purpose.sql)을 먼저 실행해 주세요.",
      };
    }
  }

  return { ok: false as const, message: "활동 목적 저장 중 오류가 발생했습니다." };
}

const PROFILE_UPDATE_REJECTIONS: Record<string, string> = {
  unauthenticated: "로그인한 뒤 다시 시도해 주세요.",
  not_found: "수정할 회원 정보를 찾지 못했습니다.",
  bad_regions: "활동 가능 지역을 1곳 이상 선택해 주세요.",
  phone_taken: "이미 다른 회원이 사용 중인 휴대전화번호입니다.",
  invalid: "입력값 형식을 다시 확인해 주세요.",
};

/**
 * 내 정보에서 본인 연락처·주소·활동 지역을 수정합니다.
 * 최초 가입 시 등록한 업체명·사업자번호와 회원 유형·승인 상태·포인트·관리자 여부는 바꾸지 않으며,
 * update_my_profile RPC가 auth.uid() 본인 행만 갱신합니다.
 */
export async function updateMyProfile(input: {
  contactName: string;
  phone: string;
  companyPhone: string;
  postcode?: string;
  companyAddress: string;
  companyAddressDetail?: string;
  regions: Region[];
}) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: PROFILE_UPDATE_REJECTIONS.unauthenticated };
  }

  const parsed = parseProfileUpdate(input);
  if (!parsed.ok) return parsed;
  const value = parsed.value;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("update_my_profile", {
    p_contact_name: value.contactName,
    p_phone: value.phone,
    p_company_phone: value.companyPhone,
    p_postcode: value.postcode,
    p_company_address: value.companyAddress,
    p_company_address_detail: value.companyAddressDetail,
    p_base_location: value.baseLocation,
    p_regions: value.regions,
  });
  if (error) {
    console.error(`[profile:update] RPC failed (${error.message})`);
    return { ok: false as const, message: "회원 정보 저장 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." };
  }
  const body = (data ?? {}) as { ok?: boolean; code?: string };
  if (!body.ok) {
    return {
      ok: false as const,
      message: PROFILE_UPDATE_REJECTIONS[body.code ?? ""] ?? "회원 정보를 저장하지 못했습니다.",
    };
  }

  revalidatePath("/", "layout");
  return { ok: true as const, message: "회원 정보가 저장되었습니다." };
}

/**
 * 내 정보에서 활동 요일·시간대를 저장합니다. 알림톡 수신 대상 선정 시 의뢰 요청시각(KST)과 대조됩니다.
 */
export async function updateMyActivitySchedule(input: { days: number[]; startHour: number; endHour: number }) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }

  const parsed = parseActivitySchedule(input);
  if (!parsed.ok) return parsed;

  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 뒤 다시 시도해 주세요." };
  }

  const admin = createAdminClient();
  if (!admin) {
    return { ok: false as const, message: "활동 시간 저장 설정이 준비되지 않았습니다. 관리자에게 문의해 주세요." };
  }

  const { data, error } = await admin
    .from("profiles")
    .update(activityScheduleColumns(parsed.value))
    .eq("id", session.user.id)
    .select("id");

  if (error) {
    console.error(`[profile:activitySchedule] 저장 실패: ${error.message}`);
    return {
      ok: false as const,
      message: isMissingActivityScheduleCol(error.message, error.code)
        ? "DB 마이그레이션(supabase/migrate-activity-schedule-job-refs.sql)을 먼저 실행해 주세요."
        : "활동 요일·시간대 저장 중 오류가 발생했습니다.",
    };
  }
  if (!data || data.length === 0) {
    return { ok: false as const, message: "프로필을 찾지 못해 저장하지 못했습니다." };
  }

  revalidatePath("/me");
  revalidatePath("/admin");
  return { ok: true as const, schedule: parsed.value };
}

export async function signIn(input: { email: string; password: string }) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }

  const email = input.email.trim().toLowerCase();
  if (!email || !input.password) {
    return { ok: false as const, message: "이메일과 비밀번호를 입력해 주세요." };
  }

  const supabase = await createClient();
  let { data, error } = await supabase.auth.signInWithPassword({ email, password: input.password });

  // 이메일 인증 없이 가입된 이전 계정(미인증 상태)도 비밀번호가 맞으면 정리한 뒤 다시 로그인합니다.
  if (error && (error.code === "email_not_confirmed" || error.message.toLowerCase().includes("email not confirmed"))) {
    const healed = await healUnconfirmedLogin(email);
    if (healed.kind === "message") return { ok: false as const, message: healed.message };
    if (healed.kind === "healed") {
      ({ data, error } = await supabase.auth.signInWithPassword({ email, password: input.password }));
    }
  }

  if (error) {
    console.warn(
      `[login] 인증 실패 code=${error.code ?? "-"} status=${error.status ?? "-"} message=${error.message}`,
    );
    return { ok: false as const, message: loginFailureMessage(error) };
  }

  // 인증은 성공했지만 앱 프로필이 없거나 탈퇴 처리된 계정이면 세션을 만들지 않습니다.
  const userId = data?.user?.id;
  const blocked = userId ? await checkProfileAfterLogin(userId) : null;
  if (blocked) {
    await supabase.auth.signOut();
    return { ok: false as const, message: blocked };
  }

  revalidatePath("/", "layout");
  return { ok: true as const };
}

function loginFailureMessage(error: { message: string; code?: string; status?: number }) {
  const lower = error.message.toLowerCase();
  if (lower.includes("invalid login") || lower.includes("invalid credentials") || error.code === "invalid_credentials") {
    return "이메일 또는 비밀번호가 올바르지 않습니다. 가입 시 사용한 이메일과 비밀번호를 다시 확인해 주세요.";
  }
  if (lower.includes("email not confirmed")) {
    return "로그인 계정을 준비하지 못했습니다. 잠시 후 다시 시도하거나 관리자에게 문의해 주세요.";
  }
  if (lower.includes("banned") || error.code === "user_banned") {
    return "이용이 중지된 계정입니다. 탈퇴 처리된 계정이면 새로 가입한 계정으로 로그인해 주세요.";
  }
  if ((error.status ?? 0) >= 500) {
    return "서버에서 로그인을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요. 계속되면 관리자에게 문의해 주세요.";
  }
  return authMessage(error.message);
}

type HealResult =
  | { kind: "healed" }
  | { kind: "message"; message: string }
  | { kind: "unchanged" };

async function healUnconfirmedLogin(email: string): Promise<HealResult> {
  const admin = createAdminClient();
  if (!admin) return { kind: "unchanged" };
  const { data: rows, error: lookupErr } = await admin.rpc("auth_user_by_email", { p_email: email });
  if (lookupErr) {
    console.error(`[login] 계정 상태 조회 실패 code=${lookupErr.code} message=${lookupErr.message}`);
    return { kind: "unchanged" };
  }
  const authUser = (rows as { id: string; email_confirmed: boolean; banned: boolean }[] | null)?.[0];
  if (!authUser) return { kind: "unchanged" };

  const { data: profile, error: profileErr } = await admin
    .from("profiles")
    .select("status, withdrawn_at")
    .eq("id", authUser.id)
    .maybeSingle();
  if (profileErr) {
    console.error(`[login] 프로필 조회 실패 code=${profileErr.code} message=${profileErr.message} user=${authUser.id}`);
    return { kind: "unchanged" };
  }
  if (!profile) {
    console.error(`[login] 인증 사용자는 있으나 프로필이 없습니다. user=${authUser.id}`);
    return { kind: "message", message: "회원 정보를 찾지 못했습니다. 관리자에게 문의해 주세요." };
  }
  if (profile.withdrawn_at) {
    return { kind: "message", message: "탈퇴 처리된 계정입니다. 새로 가입한 계정으로 로그인해 주세요." };
  }
  if (profile.status === "rejected") {
    return { kind: "message", message: "가입이 승인되지 않은 계정입니다. 관리자에게 문의해 주세요." };
  }
  // 앱은 이메일 인증을 요구하지 않습니다. 인증 없이 만들어진 이전 가입 계정도 승인 대기·승인 상태 그대로 로그인되도록 처리합니다.
  const { error: confirmErr } = await admin.auth.admin.updateUserById(authUser.id, { email_confirm: true });
  if (confirmErr) {
    console.error(`[login] 이전 가입 계정 인증 상태 정리 실패 message=${confirmErr.message} user=${authUser.id}`);
    return { kind: "unchanged" };
  }
  console.info(`[login] 이메일 인증 없이 가입된 이전 계정을 로그인 가능 상태로 정리했습니다. user=${authUser.id}`);
  return { kind: "healed" };
}

async function checkProfileAfterLogin(userId: string): Promise<string | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin
    .from("profiles")
    .select("status, withdrawn_at, base_location")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error(`[login] 로그인 후 프로필 조회 실패 code=${error.code} message=${error.message} user=${userId}`);
    return null;
  }
  if (!data) {
    console.error(`[login] 인증은 성공했으나 프로필이 없습니다. user=${userId}`);
    return "회원 정보를 찾지 못했습니다. 관리자에게 문의해 주세요.";
  }
  if (data.withdrawn_at || data.base_location === "탈퇴회원") {
    console.warn(`[login] 탈퇴 처리된 계정 로그인 시도 user=${userId}`);
    return "탈퇴 처리된 계정입니다. 새로 가입한 계정으로 로그인해 주세요.";
  }
  return null;
}

export async function signOut() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/");
}

/**
 * 회원 본인 탈퇴 처리 액션.
 * - 알림톡 수신 대상(matching_members / profile_regions) 및 대기 중 작업희망 신청에서 즉시 제외
 * - 매칭 전(open) 본인 등록 의뢰 정리, 기존 진행·완료·정산·분쟁 이력은 외래키 오류 없이 '탈퇴회원' 표기로 보존
 * - 스토리지 등록 이미지(증명사진/로고) 삭제 + Auth 계정 잠금·이메일 해제 + 세션 로그아웃 처리
 */
export async function withdrawMyAccount(input: { confirmText: string; reason?: string }) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }

  if (input.confirmText.trim() !== "회원탈퇴") {
    return {
      ok: false as const,
      message: "실수 방지를 위해 확인 입력란에 '회원탈퇴'를 정확히 입력해 주세요.",
    };
  }

  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인 세션을 확인할 수 없습니다. 다시 로그인해 주세요." };
  }

  const userId = session.user.id;
  const oldPhotoPath = session.profile.id_photo_path;
  const cleanReason = (input.reason ?? "").trim().slice(0, 200);
  const supabase = await createClient();
  const admin = createAdminClient();

  let rpcSucceeded = false;
  const { data: rpcData, error: rpcError } = await supabase.rpc("withdraw_my_account", {
    p_reason: cleanReason || null,
  });

  if (!rpcError && rpcData) {
    const body = rpcData as { ok?: boolean };
    if (body.ok) {
      rpcSucceeded = true;
    }
  }

  if (!rpcSucceeded) {
    if (!admin) {
      return {
        ok: false as const,
        message: "탈퇴 처리를 위한 서버 설정이 준비되지 않았습니다. 관리자에게 문의해 주세요.",
      };
    }

    // 1) 대기 중 작업희망 지원서 즉시 제거
    await admin
      .from("job_applications")
      .delete()
      .eq("applicant_id", userId)
      .eq("status", "pending");

    // 2) 본인이 등록한 매칭 전(open) 의뢰 및 하위 지원서 정리
    const { data: openJobs } = await admin
      .from("jobs")
      .select("id")
      .eq("requester_id", userId)
      .eq("status", "open")
      .is("completed_at", null);

    const openJobIds = ((openJobs ?? []) as { id: string }[]).map((r) => r.id);
    if (openJobIds.length > 0) {
      await admin.from("job_applications").delete().in("job_id", openJobIds);
      await admin
        .from("jobs")
        .delete()
        .in("id", openJobIds)
        .eq("status", "open");
    }

    // 3) 활동 가능 지역 전체 삭제 (알림톡 수신 대상 즉시 제외)
    await admin.from("profile_regions").delete().eq("profile_id", userId);

    // 4) 슬라이드 광고 및 광고 권한 비활성화
    await admin.from("ad_slides").update({ active: false }).eq("owner_id", userId);
    await admin.from("ad_permissions").update({ enabled: false }).eq("profile_id", userId);

    // 5) 잔여 포인트 소멸 원장 기록
    if (session.profile.points > 0) {
      await admin.from("point_transactions").insert({
        profile_id: userId,
        job_id: null,
        amount: -session.profile.points,
        balance_after: 0,
        reason: "account_withdrawal",
        created_at: nowKstIso(),
      });
    }

    // 6) 고유 제약 조건을 만족하는 비식별 대체 휴대폰 번호 생성 (기존 휴대폰 번호 해제)
    let placeholderPhone = `019${String(Math.floor(Math.random() * 100_000_000)).padStart(8, "0")}`;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = `019${String(Math.floor(Math.random() * 100_000_000)).padStart(8, "0")}`;
      const { data: clash } = await admin
        .from("profiles")
        .select("id")
        .eq("phone", candidate)
        .neq("id", userId)
        .maybeSingle();
      if (!clash) {
        placeholderPhone = candidate;
        break;
      }
    }

    const baseCompany = session.profile.company_name.replace(/\s*\(탈퇴회원\)$/, "").slice(0, 70);
    const baseContact = session.profile.contact_name.replace(/\s*\(탈퇴회원\)$/, "").slice(0, 30);
    const companyTombstone =
      session.profile.member_type === "freelancer" ? "프리랜서" : `${baseCompany} (탈퇴회원)`;
    const contactTombstone = `${baseContact} (탈퇴회원)`;

    // 7) 프로필 비식별화 및 탈퇴 상태 업데이트 (외래키 무결성 100% 보존)
    const fullUpdate = await admin
      .from("profiles")
      .update({
        status: "rejected",
        activity_purpose: "request",
        is_admin: false,
        points: 0,
        id_photo_path: null,
        business_number: null,
        company_phone: null,
        postcode: null,
        company_address: null,
        company_address_detail: null,
        base_location: "탈퇴회원",
        company_name: companyTombstone,
        contact_name: contactTombstone,
        phone: placeholderPhone,
        updated_at: nowKstIso(),
      })
      .eq("id", userId);

    if (fullUpdate.error) {
      const legacyUpdate = await admin
        .from("profiles")
        .update({
          status: "rejected",
          is_admin: false,
          base_location: "탈퇴회원",
          company_name: companyTombstone,
          contact_name: contactTombstone,
          phone: placeholderPhone,
        })
        .eq("id", userId);

      if (legacyUpdate.error) {
        return {
          ok: false as const,
          message: "회원 탈퇴 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
        };
      }
    }
  }

  // 스토리지 증명사진·로고 파일 정리 및 Auth 계정 잠금/비식별화
  if (admin) {
    try {
      const pathsToRemove = new Set<string>();
      if (oldPhotoPath) pathsToRemove.add(oldPhotoPath);
      const { data: listed } = await admin.storage.from(ID_PHOTO_BUCKET).list(userId);
      for (const file of listed ?? []) {
        if (file.name) pathsToRemove.add(`${userId}/${file.name}`);
      }
      if (pathsToRemove.size > 0) {
        await admin.storage.from(ID_PHOTO_BUCKET).remove(Array.from(pathsToRemove));
      }
    } catch (storageErr) {
      console.warn("[withdraw] 스토리지 정리 중 경미한 오류:", storageErr);
    }

    try {
      await admin.auth.admin.updateUserById(userId, {
        email: `withdrawn-${userId}-${Date.now()}@withdrawn.nuo.local`,
        password: `${crypto.randomUUID()}Aa1!`,
        ban_duration: "876000h",
        user_metadata: {
          withdrawn: true,
          withdrawn_at: nowKstIso(),
        },
      });
    } catch (authErr) {
      console.warn("[withdraw] Auth 계정 비식별화 중 경미한 오류:", authErr);
    }
  }

  await supabase.auth.signOut();
  revalidatePath("/", "layout");

  return { ok: true as const };
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { uploadIdPhotoForUser, validateIdPhotoFile } from "@/lib/id-photo";
import { INITIAL_SIGNUP_POINTS, isActivityPurpose } from "@/lib/points-constants";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { ActivityPurpose } from "@/lib/types";
import { parseSignup } from "@/lib/validators";
import type { Region } from "@/lib/regions";

function authMessage(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login") || lower.includes("invalid credentials")) {
    return "이메일 또는 비밀번호가 올바르지 않습니다.";
  }
  if (lower.includes("already registered") || lower.includes("already been registered")) {
    return "이미 가입된 이메일입니다.";
  }
  if (lower.includes("email not confirmed")) {
    return "이메일 인증을 마친 뒤 로그인해 주세요.";
  }
  if (lower.includes("database error")) {
    return "가입을 저장하지 못했습니다. 전화번호가 이미 등록됐거나 schema.sql 실행 여부를 확인해 주세요.";
  }
  return "요청을 처리하지 못했습니다. 입력값을 다시 확인해 주세요.";
}

export async function signUp(input: {
  memberType: string;
  activityPurpose?: string;
  companyName: string;
  contactName: string;
  phone: string;
  baseLocation: string;
  email: string;
  password: string;
  regions: Region[];
  agreedToTerms?: boolean;
}) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }

  if (!input.agreedToTerms) {
    return { ok: false as const, message: "가입 전 필독 사항 확인 후 동의 체크박스에 체크해 주세요." };
  }

  const parsed = parseSignup(input);
  if (!parsed.ok) return parsed;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.value.email,
    password: parsed.value.password,
    options: {
      data: {
        member_type: parsed.value.memberType,
        activity_purpose: parsed.value.activityPurpose,
        company_name: parsed.value.companyName,
        contact_name: parsed.value.contactName,
        phone: parsed.value.phone,
        base_location: parsed.value.baseLocation,
        regions: parsed.value.regions,
      },
    },
  });

  if (error) return { ok: false as const, message: authMessage(error.message) };
  if (!data.user) return { ok: false as const, message: "가입 결과를 확인하지 못했습니다." };

  await ensureProfile(data.user.id, parsed.value, null);
  revalidatePath("/", "layout");
  return { ok: true as const, needsEmailConfirm: !data.session };
}

export async function signUpWithForm(formData: FormData) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }

  const agreedToTerms = String(formData.get("agreedToTerms") ?? "") === "true";
  if (!agreedToTerms) {
    return { ok: false as const, message: "가입 전 필독 사항 확인 후 동의 체크박스에 체크해 주세요." };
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
    contactName: String(formData.get("contactName") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    baseLocation: String(formData.get("baseLocation") ?? ""),
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    regions,
  });
  if (!parsed.ok) return parsed;

  const photoEntry = formData.get("idPhoto");
  if (!(photoEntry instanceof File) || photoEntry.size <= 0) {
    return {
      ok: false as const,
      message: "가입확인서 제출을 위해 업체 관계자 증명사진을 첨부해 주세요.",
    };
  }

  const photoCheck = await validateIdPhotoFile(photoEntry);
  if (!photoCheck.ok) {
    return { ok: false as const, message: photoCheck.message };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.value.email,
    password: parsed.value.password,
    options: {
      data: {
        member_type: parsed.value.memberType,
        activity_purpose: parsed.value.activityPurpose,
        company_name: parsed.value.companyName,
        contact_name: parsed.value.contactName,
        phone: parsed.value.phone,
        base_location: parsed.value.baseLocation,
        regions: parsed.value.regions,
      },
    },
  });

  if (error) return { ok: false as const, message: authMessage(error.message) };
  if (!data.user) return { ok: false as const, message: "가입 결과를 확인하지 못했습니다." };

  const uploaded = await uploadIdPhotoForUser(data.user.id, photoEntry);
  const uploadedPath = uploaded.ok ? uploaded.path : null;

  await ensureProfile(data.user.id, parsed.value, uploadedPath);
  revalidatePath("/", "layout");
  return {
    ok: true as const,
    needsEmailConfirm: !data.session,
    photoSaved: uploaded.ok,
  };
}

async function ensureProfile(
  userId: string,
  value: {
    memberType: "company" | "freelancer";
    activityPurpose: ActivityPurpose;
    companyName: string;
    contactName: string;
    phone: string;
    baseLocation: string;
    regions: Region[];
  },
  idPhotoPath: string | null,
) {
  const admin = createAdminClient();
  if (!admin) return;

  const fullPayload = {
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
  };

  let { error } = await admin
    .from("profiles")
    .upsert(fullPayload, { onConflict: "id", ignoreDuplicates: true });

  if (
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      error.message.includes("activity_purpose") ||
      error.message.includes("points") ||
      error.message.includes("id_photo_path"))
  ) {
    const retry = await admin.from("profiles").upsert(
      {
        id: userId,
        member_type: value.memberType,
        company_name: value.companyName,
        contact_name: value.contactName,
        phone: value.phone,
        base_location: value.baseLocation,
        status: "pending",
        is_admin: false,
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
    error = retry.error;
  }

  if (error) {
    console.error(`[signup] 프로필 보완 저장 실패: ${error.message}`);
    return;
  }

  // DB 트리거(handle_new_user)가 먼저 profiles 행을 생성한 경우에도 id_photo_path가 누락되지 않도록 보완 업데이트
  if (idPhotoPath) {
    const { error: photoErr } = await admin
      .from("profiles")
      .update({ id_photo_path: idPhotoPath })
      .eq("id", userId);
    if (photoErr) {
      console.error(`[signup] 증명사진 경로 저장 실패: ${photoErr.message}`);
    }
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

export async function signIn(input: { email: string; password: string }) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "Supabase 환경변수를 먼저 설정해 주세요." };
  }

  const email = input.email.trim().toLowerCase();
  if (!email || !input.password) {
    return { ok: false as const, message: "이메일과 비밀번호를 입력해 주세요." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: input.password });
  if (error) return { ok: false as const, message: authMessage(error.message) };

  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function signOut() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/");
}

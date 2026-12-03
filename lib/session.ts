import "server-only";

import { cache } from "react";
import { INITIAL_SIGNUP_POINTS, isActivityPurpose } from "@/lib/points-constants";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient, hasRequestAuthCookie } from "@/lib/supabase/server";
import type { Profile, RegionRow } from "@/lib/types";

export type SessionUser = {
  id: string;
  email?: string;
};

export type SessionContext = {
  configured: boolean;
  user: SessionUser | null;
  profile: Profile | null;
  regions: RegionRow[];
  schemaMissing: boolean;
  error: string | null;
};

const PROFILE_COLUMNS =
  "id, member_type, activity_purpose, points, id_photo_path, id_photo_kind, company_name, business_number, contact_name, job_title, phone, company_phone, postcode, company_address, company_address_detail, base_location, status, is_admin, created_at, updated_at";

const MID_PROFILE_COLUMNS =
  "id, member_type, activity_purpose, points, id_photo_path, company_name, contact_name, phone, base_location, status, is_admin, created_at, updated_at";

const LEGACY_PROFILE_COLUMNS =
  "id, member_type, company_name, contact_name, phone, base_location, status, is_admin, created_at, updated_at";

function isMissingColumnError(message: string, code?: string) {
  return (
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("activity_purpose") ||
    message.includes("points") ||
    message.includes("id_photo_path") ||
    message.includes("id_photo_kind") ||
    message.includes("business_number") ||
    message.includes("job_title") ||
    message.includes("company_phone") ||
    message.includes("postcode") ||
    message.includes("company_address")
  );
}

const signedOut: SessionContext = {
  configured: true,
  user: null,
  profile: null,
  regions: [],
  schemaMissing: false,
  error: null,
};

function adminEmails() {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function isMissingSchema(message: string, code?: string) {
  return code === "PGRST205" || code === "42P01" || message.includes("does not exist") || message.includes("schema cache");
}

function decodeJwtSub(accessToken: string | undefined): string | null {
  if (!accessToken) return null;
  const parts = accessToken.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
}

export const getLocalSessionUserId = cache(async (): Promise<string | null> => {
  const hasCookie = await hasRequestAuthCookie();
  if (!isSupabaseConfigured() || !hasCookie) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  return decodeJwtSub(data.session?.access_token);
});

export const getSessionUser = cache(
  async (): Promise<{ configured: boolean; user: SessionUser | null }> => {
    const hasCookie = await hasRequestAuthCookie();
    if (!isSupabaseConfigured()) {
      return { configured: false, user: null };
    }
    if (!hasCookie) {
      return { configured: true, user: null };
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (error || !claims?.sub) {
      return { configured: true, user: null };
    }
    return {
      configured: true,
      user: {
        id: claims.sub,
        email: typeof claims.email === "string" ? claims.email : undefined,
      },
    };
  },
);

const loadSessionBase = cache(async (): Promise<SessionContext> => {
  return fetchSessionContext(false);
});

const loadSessionWithRegions = cache(async (): Promise<SessionContext> => {
  return fetchSessionContext(true);
});

export async function getSessionContext(options?: { includeRegions?: boolean }): Promise<SessionContext> {
  if (options?.includeRegions === false) {
    return loadSessionBase();
  }
  return loadSessionWithRegions();
}

async function fetchSessionContext(includeRegions: boolean): Promise<SessionContext> {
  const hasCookie = await hasRequestAuthCookie();
  if (!isSupabaseConfigured()) {
    return { ...signedOut, configured: false };
  }
  if (!hasCookie) {
    return signedOut;
  }

  const supabase = await createClient();
  const { data: localSession } = await supabase.auth.getSession();
  const localUserId = decodeJwtSub(localSession.session?.access_token);
  if (!localUserId) return signedOut;

  const [claimsResult, loaded] = await Promise.all([
    supabase.auth.getClaims(),
    loadProfile(localUserId, includeRegions),
  ]);

  const claims = claimsResult.data?.claims;
  if (claimsResult.error || !claims?.sub || claims.sub !== localUserId) {
    return signedOut;
  }

  const user: SessionUser = {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : undefined,
  };

  if (loaded.schemaMissing) {
    return { ...signedOut, user, schemaMissing: true };
  }

  const profile = await maybePromoteAdmin(user.email, loaded.profile);
  return {
    configured: true,
    user,
    profile,
    regions: profile ? loaded.regions : [],
    schemaMissing: false,
    error: loaded.error,
  };
}

async function loadProfile(id: string, includeRegions: boolean) {
  const supabase = await createClient();
  const selectColumns = includeRegions
    ? `${PROFILE_COLUMNS}, profile_regions(sido, sigungu)`
    : PROFILE_COLUMNS;

  let { data, error } = await supabase
    .from("profiles")
    .select(selectColumns)
    .eq("id", id)
    .maybeSingle();

  if (error && isMissingColumnError(error.message, error.code)) {
    const midColumns = includeRegions
      ? `${MID_PROFILE_COLUMNS}, profile_regions(sido, sigungu)`
      : MID_PROFILE_COLUMNS;
    const midRetry = await supabase
      .from("profiles")
      .select(midColumns)
      .eq("id", id)
      .maybeSingle();
    data = midRetry.data;
    error = midRetry.error;

    if (error && isMissingColumnError(error.message, error.code)) {
      const legacyColumns = includeRegions
        ? `${LEGACY_PROFILE_COLUMNS}, profile_regions(sido, sigungu)`
        : LEGACY_PROFILE_COLUMNS;
      const retry = await supabase
        .from("profiles")
        .select(legacyColumns)
        .eq("id", id)
        .maybeSingle();
      data = retry.data;
      error = retry.error;

      if (!error && data) {
        const pointsRes = await supabase.from("profiles").select("points").eq("id", id).maybeSingle();
        const points = (pointsRes.data as { points?: unknown } | null)?.points;
        if (!pointsRes.error && typeof points === "number") {
          data = { ...(data as object), points } as unknown as typeof data;
        }
      }
    }
  }

  if (error) {
    return {
      profile: null as Profile | null,
      regions: [] as RegionRow[],
      schemaMissing: isMissingSchema(error.message, error.code),
      error: error.message,
    };
  }

  if (!data) {
    return { profile: null as Profile | null, regions: [] as RegionRow[], schemaMissing: false, error: null };
  }

  const raw = data as unknown as Partial<Profile> & { profile_regions?: RegionRow[] };
  const { profile_regions: regionRows, ...profileFields } = raw;
  const trimmedPhotoPath =
    typeof profileFields.id_photo_path === "string" && profileFields.id_photo_path.trim().length > 0
      ? profileFields.id_photo_path.trim()
      : null;
  const inferredKind =
    profileFields.member_type !== "freelancer" &&
    (profileFields.id_photo_kind === "company_logo" || Boolean(trimmedPhotoPath?.includes("/company-logo-")))
      ? ("company_logo" as const)
      : ("id_photo" as const);

  // 탈퇴 처리된 보존 프로필은 로그인 세션에서 즉시 비활성 처리
  if (
    profileFields.withdrawn_at ||
    (profileFields.status === "rejected" && profileFields.base_location === "탈퇴회원")
  ) {
    return { profile: null as Profile | null, regions: [] as RegionRow[], schemaMissing: false, error: null };
  }

  const normalizedProfile: Profile = {
    ...(profileFields as Profile),
    activity_purpose:
      typeof profileFields.activity_purpose === "string" && isActivityPurpose(profileFields.activity_purpose)
        ? profileFields.activity_purpose
        : "both",
    points:
      typeof profileFields.points === "number" && Number.isFinite(profileFields.points)
        ? profileFields.points
        : INITIAL_SIGNUP_POINTS,
    id_photo_path: trimmedPhotoPath,
    id_photo_kind: inferredKind,
  };
  return {
    profile: normalizedProfile,
    regions: Array.isArray(regionRows) ? regionRows : [],
    schemaMissing: false,
    error: null,
  };
}

async function maybePromoteAdmin(email: string | undefined, profile: Profile | null) {
  if (!profile || profile.is_admin || !email) return profile;
  if (!adminEmails().includes(email.toLowerCase())) return profile;

  const admin = createAdminClient();
  if (!admin) {
    console.info("[admin] ADMIN_EMAILS와 일치하지만 SUPABASE_SERVICE_ROLE_KEY가 없어 권한을 올리지 못했습니다.");
    return profile;
  }

  const { error } = await admin
    .from("profiles")
    .update({ is_admin: true, status: "approved" })
    .eq("id", profile.id);

  if (error) {
    console.error(`[admin] ${error.message}`);
    return profile;
  }

  return { ...profile, is_admin: true, status: "approved" as const };
}


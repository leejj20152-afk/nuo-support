import "server-only";

import type { User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { Profile, RegionRow } from "@/lib/types";

export type SessionContext = {
  configured: boolean;
  user: User | null;
  profile: Profile | null;
  regions: RegionRow[];
  schemaMissing: boolean;
  error: string | null;
};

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

export async function getSessionContext(): Promise<SessionContext> {
  if (!isSupabaseConfigured()) {
    return { ...signedOut, configured: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return signedOut;

  const loaded = await loadProfile(data.user.id);
  if (loaded.schemaMissing) {
    return { ...signedOut, user: data.user, schemaMissing: true };
  }

  const profile = await maybePromoteAdmin(data.user.email, loaded.profile);
  const regions = profile ? await loadRegions(profile.id) : [];
  return {
    configured: true,
    user: data.user,
    profile,
    regions,
    schemaMissing: false,
    error: loaded.error,
  };
}

async function loadProfile(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  if (error) {
    return {
      profile: null as Profile | null,
      schemaMissing: isMissingSchema(error.message, error.code),
      error: error.message,
    };
  }
  return { profile: (data as Profile | null) ?? null, schemaMissing: false, error: null };
}

async function loadRegions(profileId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profile_regions")
    .select("sido, sigungu")
    .eq("profile_id", profileId);
  return (data ?? []) as RegionRow[];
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

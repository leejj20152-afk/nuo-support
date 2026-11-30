import "server-only";

import { unstable_cache } from "next/cache";
import { INITIAL_SIGNUP_POINTS, isActivityPurpose } from "@/lib/points-constants";
import { createClient, createPublicClient } from "@/lib/supabase/server";
import type { Banner, JobDetail, JobStatus, JobSummary, ProfileWithRegions } from "@/lib/types";

const JOB_SUMMARY_COLUMNS =
  "id, sido, sigungu, work_type, visit_at, description, fee, status, completed_at";

const BANNER_COLUMNS =
  "id, slot, title, body, image_url, link_url, active, updated_at";

const MEMBER_COLUMNS =
  "id, member_type, activity_purpose, points, company_name, contact_name, phone, base_location, status, is_admin, created_at, updated_at, profile_regions(sido, sigungu)";

const LEGACY_MEMBER_COLUMNS =
  "id, member_type, company_name, contact_name, phone, base_location, status, is_admin, created_at, updated_at, profile_regions(sido, sigungu)";

type RawJob = {
  id: string;
  sido: string;
  sigungu: string;
  address_detail: string;
  work_type: string;
  visit_at: string;
  description: string;
  fee: number;
  status: JobStatus;
  created_at: string;
  notified_count: number;
  requester_id: string;
  matched_profile_id: string | null;
  completed_at: string | null;
  last_cancel_reason: string | null;
  last_cancelled_at: string | null;
  is_requester: boolean;
  is_accepter: boolean;
  show_contacts: boolean;
  requester_label: string | null;
  accepter_label: string | null;
  requester_phone: string | null;
  accepter_phone: string | null;
  requester_name: string | null;
  accepter_name: string | null;
  requester_company: string | null;
  accepter_company: string | null;
};

export function mapJobDetail(raw: RawJob): JobDetail {
  return {
    id: raw.id,
    sido: raw.sido,
    sigungu: raw.sigungu,
    addressDetail: raw.address_detail,
    workType: raw.work_type,
    visitAt: raw.visit_at,
    description: raw.description,
    fee: raw.fee,
    status: raw.status,
    createdAt: raw.created_at,
    notifiedCount: raw.notified_count ?? 0,
    requesterId: raw.requester_id,
    matchedProfileId: raw.matched_profile_id,
    completedAt: raw.completed_at ?? null,
    lastCancelReason: raw.last_cancel_reason ?? null,
    lastCancelledAt: raw.last_cancelled_at ?? null,
    isRequester: raw.is_requester,
    isAccepter: raw.is_accepter,
    showContacts: raw.show_contacts,
    requesterLabel: raw.requester_label,
    accepterLabel: raw.accepter_label,
    requesterPhone: raw.requester_phone,
    accepterPhone: raw.accepter_phone,
    requesterName: raw.requester_name,
    accepterName: raw.accepter_name,
    requesterCompany: raw.requester_company,
    accepterCompany: raw.accepter_company,
  };
}

const fetchCachedActiveBanners = unstable_cache(
  async () => {
    const supabase = createPublicClient();
    if (!supabase) return [] as Banner[];
    const { data, error } = await supabase
      .from("banners")
      .select(BANNER_COLUMNS)
      .eq("active", true)
      .order("slot");
    if (error) return [] as Banner[];
    return (data ?? []) as Banner[];
  },
  ["active-banners"],
  { tags: ["banners"], revalidate: 300 },
);

export async function getActiveBanners() {
  return fetchCachedActiveBanners();
}

export async function getBanners() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("banners").select(BANNER_COLUMNS).order("slot");
  if (error) return [] as Banner[];
  return (data ?? []) as Banner[];
}

export async function listRegionJobs(limit = 50) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("list_my_region_jobs")
    .select(JOB_SUMMARY_COLUMNS)
    .limit(limit);
  if (error) return { jobs: [] as JobSummary[], error: error.message };
  return { jobs: (data ?? []) as JobSummary[], error: null };
}

export async function listMyJobs(userId: string, limit = 50) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SUMMARY_COLUMNS)
    .or(`requester_id.eq.${userId},matched_profile_id.eq.${userId}`)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { jobs: [] as JobSummary[], error: error.message };
  return { jobs: (data ?? []) as JobSummary[], error: null };
}

export async function listHomeJobs(limit = 80) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SUMMARY_COLUMNS)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { jobs: [] as JobSummary[], error: error.message };
  return { jobs: (data ?? []) as JobSummary[], error: null };
}

export async function getJobDetail(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_job_detail", { p_job_id: id });
  if (error) return { ok: false as const, code: "error", message: error.message };
  const body = data as { ok?: boolean; code?: string; job?: RawJob } | null;
  if (!body?.ok || !body.job) {
    return { ok: false as const, code: body?.code ?? "error", message: "의뢰를 찾지 못했습니다." };
  }
  return { ok: true as const, job: mapJobDetail(body.job) };
}

export async function listMembers() {
  const supabase = await createClient();
  const primary = await supabase
    .from("profiles")
    .select(MEMBER_COLUMNS)
    .order("created_at", { ascending: false });

  let rawData: unknown = primary.data;
  let error = primary.error;

  if (
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      error.message.includes("activity_purpose") ||
      error.message.includes("points"))
  ) {
    const retry = await supabase
      .from("profiles")
      .select(LEGACY_MEMBER_COLUMNS)
      .order("created_at", { ascending: false });
    rawData = retry.data;
    error = retry.error;
  }

  if (error) return { members: [] as ProfileWithRegions[], error: error.message };
  const members = ((rawData ?? []) as Array<Partial<ProfileWithRegions>>).map((row) => ({
    ...(row as ProfileWithRegions),
    activity_purpose:
      typeof row.activity_purpose === "string" && isActivityPurpose(row.activity_purpose)
        ? row.activity_purpose
        : "both",
    points:
      typeof row.points === "number" && Number.isFinite(row.points)
        ? row.points
        : INITIAL_SIGNUP_POINTS,
  }));
  return { members, error: null };
}

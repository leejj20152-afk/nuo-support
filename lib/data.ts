import "server-only";

import { unstable_cache } from "next/cache";
import { INITIAL_SIGNUP_POINTS, isActivityPurpose } from "@/lib/points-constants";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, createPublicClient } from "@/lib/supabase/server";
import type {
  Banner,
  JobDetail,
  JobStatus,
  JobSummary,
  MatchedWorkerProfile,
  MemberStatus,
  MemberType,
  ProfileWithRegions,
  RegionRow,
} from "@/lib/types";

const JOB_SUMMARY_COLUMNS =
  "id, sido, sigungu, work_type, visit_at, description, fee, status, completed_at";

const BANNER_COLUMNS =
  "id, slot, title, body, image_url, link_url, active, updated_at";

const MEMBER_COLUMNS =
  "id, member_type, activity_purpose, points, id_photo_path, company_name, contact_name, phone, base_location, status, is_admin, created_at, updated_at, profile_regions(sido, sigungu)";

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
  accepter_has_id_photo?: boolean;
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
    accepterHasIdPhoto: Boolean(raw.accepter_has_id_photo),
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
  const job = mapJobDetail(body.job);

  // 구버전 RPC가 accepter_has_id_photo를 아직 반환하지 않는 경우에도 안전하게 보완
  if (
    body.job.accepter_has_id_photo === undefined &&
    job.showContacts &&
    job.matchedProfileId
  ) {
    const admin = createAdminClient();
    if (admin) {
      const { data: acc } = await admin
        .from("profiles")
        .select("id_photo_path")
        .eq("id", job.matchedProfileId)
        .maybeSingle();
      if (acc && typeof acc.id_photo_path === "string" && acc.id_photo_path.trim().length > 0) {
        job.accepterHasIdPhoto = true;
      }
    }
  }

  return { ok: true as const, job };
}

export async function getMatchedWorkerProfile(
  jobId: string,
  viewer: { userId: string; isAdmin: boolean; status: MemberStatus },
): Promise<
  | { ok: true; data: MatchedWorkerProfile }
  | { ok: false; code: "not_found" | "forbidden" | "not_matched" | "not_approved" | "error"; message: string }
> {
  const admin = createAdminClient();
  if (!admin) {
    return { ok: false, code: "error", message: "서버 설정이 완료되지 않았습니다." };
  }

  const { data: job, error: jobError } = await admin
    .from("jobs")
    .select("id, sido, sigungu, work_type, visit_at, status, completed_at, requester_id, matched_profile_id")
    .eq("id", jobId)
    .maybeSingle();

  if (jobError || !job) {
    return { ok: false, code: "not_found", message: "의뢰를 찾지 못했습니다." };
  }

  if (job.status !== "matched" || !job.matched_profile_id) {
    return { ok: false, code: "not_matched", message: "아직 작업자가 매칭되지 않은 의뢰입니다." };
  }

  const isRequester = job.requester_id === viewer.userId;
  const isAccepter = job.matched_profile_id === viewer.userId;
  if (!viewer.isAdmin && !isRequester && !isAccepter) {
    return {
      ok: false,
      code: "forbidden",
      message: "매칭된 의뢰 당사자 또는 관리자만 작업자 증명사진과 프로필을 확인할 수 있습니다.",
    };
  }

  if (!viewer.isAdmin && !isAccepter && viewer.status !== "approved") {
    return {
      ok: false,
      code: "not_approved",
      message: "승인 완료된 의뢰자만 매칭 작업자 증명사진을 열람할 수 있습니다.",
    };
  }

  type WorkerRow = {
    id: string;
    member_type: MemberType;
    company_name: string;
    contact_name: string;
    phone: string;
    base_location: string;
    status: MemberStatus;
    id_photo_path?: string | null;
    profile_regions?: RegionRow[];
  };

  let workerRaw: WorkerRow | null = null;

  const primary = await admin
    .from("profiles")
    .select("id, member_type, company_name, contact_name, phone, base_location, status, id_photo_path, profile_regions(sido, sigungu)")
    .eq("id", job.matched_profile_id)
    .maybeSingle();

  if (
    primary.error &&
    (primary.error.code === "42703" ||
      primary.error.code === "PGRST204" ||
      primary.error.message.includes("id_photo_path"))
  ) {
    const retry = await admin
      .from("profiles")
      .select("id, member_type, company_name, contact_name, phone, base_location, status, profile_regions(sido, sigungu)")
      .eq("id", job.matched_profile_id)
      .maybeSingle();
    workerRaw = (retry.data as unknown as WorkerRow | null) ?? null;
  } else {
    workerRaw = (primary.data as unknown as WorkerRow | null) ?? null;
  }

  if (!workerRaw) {
    return { ok: false, code: "not_found", message: "매칭된 작업자 프로필을 찾지 못했습니다." };
  }

  if (!viewer.isAdmin && !isAccepter && workerRaw.status !== "approved") {
    return {
      ok: false,
      code: "not_approved",
      message: "작업자 계정이 현재 승인 상태가 아니므로 프로필이 비공개 처리되었습니다.",
    };
  }

  return {
    ok: true,
    data: {
      jobId: job.id,
      jobSido: job.sido,
      jobSigungu: job.sigungu,
      jobWorkType: job.work_type,
      jobVisitAt: job.visit_at,
      jobStatus: job.status as JobStatus,
      jobCompletedAt: job.completed_at ?? null,
      workerId: workerRaw.id,
      memberType: workerRaw.member_type,
      companyName: workerRaw.company_name,
      contactName: workerRaw.contact_name,
      phone: workerRaw.phone,
      baseLocation: workerRaw.base_location,
      status: workerRaw.status,
      hasIdPhoto:
        typeof workerRaw.id_photo_path === "string" && workerRaw.id_photo_path.trim().length > 0,
      regions: Array.isArray(workerRaw.profile_regions) ? workerRaw.profile_regions : [],
    },
  };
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
      error.message.includes("points") ||
      error.message.includes("id_photo_path"))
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
    id_photo_path:
      typeof row.id_photo_path === "string" && row.id_photo_path.trim().length > 0
        ? row.id_photo_path.trim()
        : null,
  }));
  return { members, error: null };
}

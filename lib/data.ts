import "server-only";

import { unstable_cache } from "next/cache";
import { normalizeActivitySchedule, type ActivitySchedule } from "@/lib/activity-schedule";
import { displayLabel } from "@/lib/format";
import { INITIAL_SIGNUP_POINTS, isActivityPurpose } from "@/lib/points-constants";
import { compareWorkerRatingDesc, EMPTY_WORKER_RATING_STATS } from "@/lib/rating-utils";
import {
  getJobRatingsByJobIds,
  getSingleWorkerRatingStats,
  getWorkerRatingStatsMap,
} from "@/lib/ratings";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, createPublicClient } from "@/lib/supabase/server";
import type {
  Banner,
  IdPhotoKind,
  JobApplicant,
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
  "id, requester_id, matched_profile_id, sido, sigungu, work_type, visit_at, description, fee, status, completed_at, created_at";

const BANNER_COLUMNS =
  "id, slot, title, body, image_url, link_url, active, updated_at";

const EXTENDED_MEMBER_COLUMNS =
  "id, member_type, activity_purpose, points, id_photo_path, id_photo_kind, company_name, business_number, business_verify_status, contact_name, phone, company_phone, postcode, company_address, company_address_detail, base_location, withdrawn_at, status, is_admin, created_at, updated_at, profile_regions(sido, sigungu)";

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

async function attachRequesterLabels(
  rows: JobSummary[],
  viewerUserId?: string,
  options?: { includeApplicationMeta?: boolean; includeRequesterManageDetails?: boolean },
): Promise<JobSummary[]> {
  if (rows.length === 0) return [];
  const admin = createAdminClient();
  const ids = Array.from(
    new Set(
      rows
        .flatMap((row) => [row.requester_id, row.matched_profile_id ?? undefined])
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );
  const jobIds = rows.map((row) => row.id);

  const labelMap = new Map<string, string>();
  const myAppliedSet = new Set<string>();
  const applicantCountMap = new Map<string, number>();

  if (admin) {
    const profilePromise =
      ids.length > 0
        ? admin
            .from("profiles")
            .select("id, member_type, company_name, contact_name")
            .in("id", ids)
        : Promise.resolve({ data: null });

    const appsPromise =
      options?.includeApplicationMeta !== false && jobIds.length > 0
        ? admin
            .from("job_applications")
            .select("job_id, applicant_id, status")
            .in("job_id", jobIds)
        : Promise.resolve({ data: null, error: null });

    const [profileRes, appsRes] = await Promise.all([profilePromise, appsPromise]);

    for (const item of (profileRes.data ?? []) as Array<{
      id: string;
      member_type: MemberType;
      company_name: string;
      contact_name: string;
    }>) {
      labelMap.set(item.id, displayLabel(item.member_type, item.company_name, item.contact_name));
    }

    if (appsRes && "data" in appsRes && Array.isArray(appsRes.data)) {
      for (const app of appsRes.data as Array<{
        job_id: string;
        applicant_id: string;
        status?: string;
      }>) {
        if (app.status && app.status !== "pending" && app.status !== "selected") {
          if (viewerUserId && app.applicant_id === viewerUserId) {
            myAppliedSet.add(app.job_id);
          }
          continue;
        }
        applicantCountMap.set(app.job_id, (applicantCountMap.get(app.job_id) ?? 0) + 1);
        if (viewerUserId && app.applicant_id === viewerUserId) {
          myAppliedSet.add(app.job_id);
        }
      }
    }
  }

  let jobRatingsMap = new Map<string, { score: number; createdAt: string }>();
  let matchedWorkerStatsMap = new Map<string, JobSummary["matched_worker_stats"]>();
  const openJobApplicantsMap = new Map<string, JobApplicant[]>();

  if (options?.includeRequesterManageDetails && viewerUserId) {
    const completedJobIds = rows.filter((r) => r.completed_at).map((r) => r.id);
    const matchedWorkerIds = rows
      .map((r) => r.matched_profile_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);
    const openOwnedJobIds = rows
      .filter((r) => r.requester_id === viewerUserId && r.status === "open" && !r.completed_at)
      .map((r) => r.id);

    const [ratingsMap, workerStatsMap, ...applicantLists] = await Promise.all([
      completedJobIds.length > 0 ? getJobRatingsByJobIds(completedJobIds) : Promise.resolve(new Map()),
      matchedWorkerIds.length > 0 ? getWorkerRatingStatsMap(matchedWorkerIds) : Promise.resolve(new Map()),
      ...openOwnedJobIds.map(async (jobId) => {
        const res = await listJobApplicants(jobId, { userId: viewerUserId, isAdmin: false });
        return { jobId, applicants: res.applicants.filter((a) => a.status === "pending") };
      }),
    ]);

    jobRatingsMap = ratingsMap;
    matchedWorkerStatsMap = workerStatsMap;
    for (const entry of applicantLists) {
      openJobApplicantsMap.set(entry.jobId, entry.applicants);
    }
  }

  return rows.map((row) => {
    const requesterLabel =
      (row.requester_id ? labelMap.get(row.requester_id) : undefined) ?? row.requester_label ?? "회원사";
    const matchedLabel =
      row.matched_profile_id ? (labelMap.get(row.matched_profile_id) ?? null) : null;
    const ratingRec = jobRatingsMap.get(row.id);

    return {
      id: row.id,
      requester_id: row.requester_id,
      matched_profile_id: row.matched_profile_id ?? null,
      matched_worker_label: matchedLabel,
      matched_worker_stats: row.matched_profile_id
        ? (matchedWorkerStatsMap.get(row.matched_profile_id) ?? null)
        : null,
      rating_score: ratingRec ? ratingRec.score : null,
      rated_at: ratingRec ? ratingRec.createdAt : null,
      sido: row.sido,
      sigungu: row.sigungu,
      work_type: row.work_type,
      visit_at: row.visit_at,
      description: row.description,
      fee: row.fee,
      status: row.status,
      completed_at: row.completed_at ?? null,
      created_at: row.created_at,
      requester_label: requesterLabel,
      is_requester: Boolean(viewerUserId && row.requester_id === viewerUserId),
      has_applied: myAppliedSet.has(row.id),
      applicant_count: openJobApplicantsMap.has(row.id)
        ? (openJobApplicantsMap.get(row.id)?.length ?? 0)
        : (applicantCountMap.get(row.id) ?? 0),
      applicants: openJobApplicantsMap.get(row.id),
      my_role_label: row.my_role_label,
    };
  });
}

function isMissingArchivedColumn(message?: string, code?: string) {
  return code === "42703" || code === "PGRST204" || Boolean(message?.includes("archived_at"));
}

function isMissingApplicationsTable(message?: string, code?: string) {
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    Boolean(message?.includes("job_applications"))
  );
}

export async function listRegionJobs(userId?: string, limit = 400) {
  const admin = createAdminClient();
  if (admin && userId) {
    const { data: myRegions } = await admin
      .from("profile_regions")
      .select("sido, sigungu")
      .eq("profile_id", userId);

    const regionKeys = new Set(
      ((myRegions ?? []) as RegionRow[]).map((item) => `${item.sido}::${item.sigungu}`),
    );
    if (regionKeys.size === 0) {
      return { jobs: [] as JobSummary[], error: null };
    }

    let query = admin
      .from("jobs")
      .select(JOB_SUMMARY_COLUMNS)
      .neq("status", "cancelled")
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(limit);

    let { data, error } = await query;
    if (error && isMissingArchivedColumn(error.message, error.code)) {
      query = admin
        .from("jobs")
        .select(JOB_SUMMARY_COLUMNS)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .limit(limit);
      const retry = await query;
      data = retry.data;
      error = retry.error;
    }

    if (error) return { jobs: [] as JobSummary[], error: error.message };
    const matched = ((data ?? []) as JobSummary[]).filter((row) =>
      regionKeys.has(`${row.sido}::${row.sigungu}`),
    );
    return {
      jobs: await attachRequesterLabels(matched, userId, {
        includeRequesterManageDetails: Boolean(userId),
      }),
      error: null,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("list_my_region_jobs")
    .select(JOB_SUMMARY_COLUMNS)
    .limit(limit);
  if (error) return { jobs: [] as JobSummary[], error: error.message };
  return {
    jobs: await attachRequesterLabels((data ?? []) as JobSummary[], userId, {
      includeRequesterManageDetails: Boolean(userId),
    }),
    error: null,
  };
}

export async function listMyJobs(userId: string, limit = 400) {
  const supabase = await createClient();
  let { data, error } = await supabase
    .from("jobs")
    .select(JOB_SUMMARY_COLUMNS)
    .or(`requester_id.eq.${userId},matched_profile_id.eq.${userId}`)
    .neq("status", "cancelled")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error && isMissingArchivedColumn(error.message, error.code)) {
    const retry = await supabase
      .from("jobs")
      .select(JOB_SUMMARY_COLUMNS)
      .or(`requester_id.eq.${userId},matched_profile_id.eq.${userId}`)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(limit);
    data = retry.data;
    error = retry.error;
  }

  if (error) return { jobs: [] as JobSummary[], error: error.message };
  return {
    jobs: await attachRequesterLabels((data ?? []) as JobSummary[], userId, {
      includeRequesterManageDetails: true,
    }),
    error: null,
  };
}

/**
 * 내가 의뢰한 건 목록 (requester_id = userId)
 */
export async function listMyRequestedJobs(userId: string, limit = 400) {
  const client = createAdminClient() ?? (await createClient());
  let { data, error } = await client
    .from("jobs")
    .select(JOB_SUMMARY_COLUMNS)
    .eq("requester_id", userId)
    .neq("status", "cancelled")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error && isMissingArchivedColumn(error.message, error.code)) {
    const retry = await client
      .from("jobs")
      .select(JOB_SUMMARY_COLUMNS)
      .eq("requester_id", userId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(limit);
    data = retry.data;
    error = retry.error;
  }

  if (error) return { jobs: [] as JobSummary[], error: error.message };
  return {
    jobs: await attachRequesterLabels((data ?? []) as JobSummary[], userId, {
      includeRequesterManageDetails: true,
    }),
    error: null,
  };
}

/**
 * 내가 작업 진행한 건 목록 (본인이 작업희망 지원했거나 매칭되어 진행/완료한 건)
 */
export async function listMyWorkedJobs(userId: string, limit = 400) {
  const admin = createAdminClient();
  const client = admin ?? (await createClient());

  // 1) 내가 매칭(진행/완료)된 의뢰
  let matchedRes = await client
    .from("jobs")
    .select(JOB_SUMMARY_COLUMNS)
    .eq("matched_profile_id", userId)
    .neq("status", "cancelled")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (matchedRes.error && isMissingArchivedColumn(matchedRes.error.message, matchedRes.error.code)) {
    matchedRes = await client
      .from("jobs")
      .select(JOB_SUMMARY_COLUMNS)
      .eq("matched_profile_id", userId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(limit);
  }

  if (matchedRes.error) {
    return { jobs: [] as JobSummary[], error: matchedRes.error.message };
  }

  // 2) 내가 '작업희망'으로 지원한 의뢰 (job_applications 테이블 미적용 시 안전 건너뜀)
  let appliedJobs: JobSummary[] = [];
  const appsRes = await client
    .from("job_applications")
    .select("job_id")
    .eq("applicant_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (!appsRes.error && Array.isArray(appsRes.data) && appsRes.data.length > 0) {
    const appliedIds = Array.from(
      new Set((appsRes.data as Array<{ job_id: string }>).map((row) => row.job_id)),
    );
    let appliedJobsRes = await client
      .from("jobs")
      .select(JOB_SUMMARY_COLUMNS)
      .in("id", appliedIds)
      .neq("status", "cancelled")
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (
      appliedJobsRes.error &&
      isMissingArchivedColumn(appliedJobsRes.error.message, appliedJobsRes.error.code)
    ) {
      appliedJobsRes = await client
        .from("jobs")
        .select(JOB_SUMMARY_COLUMNS)
        .in("id", appliedIds)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .limit(limit);
    }

    if (!appliedJobsRes.error && Array.isArray(appliedJobsRes.data)) {
      appliedJobs = appliedJobsRes.data as JobSummary[];
    }
  } else if (appsRes.error && !isMissingApplicationsTable(appsRes.error.message, appsRes.error.code)) {
    console.error(`[jobs] 지원 이력 조회 실패: ${appsRes.error.message}`);
  }

  // 중복 제거 + 최신순 병합
  const byId = new Map<string, JobSummary>();
  for (const row of (matchedRes.data ?? []) as JobSummary[]) {
    byId.set(row.id, {
      ...row,
      my_role_label: row.completed_at ? "작업완료" : "매칭 진행중",
    });
  }
  for (const row of appliedJobs) {
    if (!byId.has(row.id)) {
      byId.set(row.id, {
        ...row,
        my_role_label: row.completed_at
          ? "지원·완료됨"
          : row.status === "matched"
            ? "타 업체 매칭"
            : "작업희망 지원",
      });
    }
  }

  const merged = Array.from(byId.values()).sort((a, b) => {
    const ta = a.created_at ? Date.parse(a.created_at) : 0;
    const tb = b.created_at ? Date.parse(b.created_at) : 0;
    return tb - ta;
  });

  return { jobs: await attachRequesterLabels(merged, userId), error: null };
}

export async function getProfileActivitySchedule(profileId: string) {
  const admin = createAdminClient();
  const reader = admin ?? (await createClient());
  const { data, error } = await reader
    .from("profiles")
    .select("activity_days, activity_start_hour, activity_end_hour")
    .eq("id", profileId)
    .maybeSingle();
  if (error) {
    return { schedule: null as ActivitySchedule | null, schemaReady: !(error.code === "42703" || error.code === "PGRST204") };
  }
  const row = (data ?? {}) as { activity_days?: unknown; activity_start_hour?: unknown; activity_end_hour?: unknown };
  return {
    schedule: normalizeActivitySchedule(row.activity_days, row.activity_start_hour, row.activity_end_hour),
    schemaReady: true,
  };
}

export async function getMyActivityCounts(userId: string) {
  const [requested, worked] = await Promise.all([
    listMyRequestedJobs(userId, 200),
    listMyWorkedJobs(userId, 200),
  ]);
  return {
    requestedCount: requested.jobs.length,
    workedCount: worked.jobs.length,
  };
}

export async function listJobApplicants(
  jobId: string,
  viewer: { userId: string; isAdmin: boolean },
): Promise<{ applicants: JobApplicant[]; schemaMissing: boolean }> {
  const admin = createAdminClient();
  const supabase = await createClient();
  const reader = admin ?? supabase;

  const { data: job, error: jobErr } = await reader
    .from("jobs")
    .select("requester_id")
    .eq("id", jobId)
    .maybeSingle();

  if (jobErr) {
    console.error(`[data:listJobApplicants] select job ${jobId} error:`, jobErr);
  }

  if (!job || (!viewer.isAdmin && job.requester_id !== viewer.userId)) {
    return { applicants: [], schemaMissing: false };
  }

  const { data: apps, error } = await reader
    .from("job_applications")
    .select("id, applicant_id, status, created_at")
    .eq("job_id", jobId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error(`[data:listJobApplicants] select job_applications error:`, error);
    if (isMissingApplicationsTable(error.message, error.code)) {
      return { applicants: [], schemaMissing: true };
    }
    return { applicants: [], schemaMissing: false };
  }

  const appRows = (apps ?? []) as Array<{
    id: string;
    applicant_id: string;
    status: "pending" | "selected" | "rejected" | "withdrawn";
    created_at: string;
  }>;
  if (appRows.length === 0) return { applicants: [], schemaMissing: false };

  const applicantIds = appRows.map((row) => row.applicant_id);
  type ApplicantProfileRow = {
    id: string;
    member_type: MemberType;
    company_name: string;
    contact_name: string;
    phone: string;
    company_phone?: string | null;
    base_location: string;
    status?: MemberStatus;
    id_photo_path?: string | null;
    id_photo_kind?: string | null;
    withdrawn_at?: string | null;
  };

  let profileRows: ApplicantProfileRow[] = [];
  // 관계 조인 임베딩(profile_regions) 에러를 방지하기 위해 profiles 단독 쿼리 실행
  const { data: profData, error: profErr } = await reader
    .from("profiles")
    .select(
      "id, member_type, company_name, contact_name, phone, company_phone, base_location, status, id_photo_path, id_photo_kind, withdrawn_at",
    )
    .in("id", applicantIds);

  if (
    profErr &&
    (profErr.code === "42703" ||
      profErr.code === "PGRST204" ||
      profErr.message.includes("company_phone") ||
      profErr.message.includes("id_photo_kind") ||
      profErr.message.includes("id_photo_path") ||
      profErr.message.includes("withdrawn_at"))
  ) {
    const mid = await reader
      .from("profiles")
      .select("id, member_type, company_name, contact_name, phone, base_location, status, id_photo_path")
      .in("id", applicantIds);
    if (mid.error) {
      const retry = await reader
        .from("profiles")
        .select("id, member_type, company_name, contact_name, phone, base_location, status")
        .in("id", applicantIds);
      profileRows = (retry.data as unknown as ApplicantProfileRow[]) ?? [];
    } else {
      profileRows = (mid.data as unknown as ApplicantProfileRow[]) ?? [];
    }
  } else {
    profileRows = (profData as unknown as ApplicantProfileRow[]) ?? [];
  }

  // profile_regions는 별도 안전 쿼리로 조회하여 외래키 임베딩 오류를 원천 차단
  const regionsMap = new Map<string, RegionRow[]>();
  try {
    const { data: regRows } = await reader
      .from("profile_regions")
      .select("profile_id, sido, sigungu")
      .in("profile_id", applicantIds);
    for (const r of (regRows ?? []) as Array<{ profile_id: string; sido: string; sigungu: string }>) {
      if (!regionsMap.has(r.profile_id)) {
        regionsMap.set(r.profile_id, []);
      }
      regionsMap.get(r.profile_id)?.push({ sido: r.sido, sigungu: r.sigungu });
    }
  } catch (regErr) {
    console.warn(`[data:listJobApplicants] profile_regions query fallback:`, regErr);
  }

  const statsMap = await getWorkerRatingStatsMap(applicantIds);
  const byId = new Map(profileRows.map((p) => [p.id, p]));
  const applicants: JobApplicant[] = [];

  for (const app of appRows) {
    const p = byId.get(app.applicant_id);
    if (!p) {
      // 프로필 조회가 누락되더라도 지원자 레코드 자체는 기본값으로 보존하여 노출
      applicants.push({
        applicationId: app.id,
        applicantId: app.applicant_id,
        memberType: "freelancer",
        companyName: "회원",
        contactName: "작업희망자",
        phone: "-",
        companyPhone: null,
        baseLocation: "-",
        status: app.status,
        hasIdPhoto: false,
        idPhotoKind: "id_photo",
        createdAt: app.created_at,
        regions: regionsMap.get(app.applicant_id) ?? [],
        ratingStats: statsMap.get(app.applicant_id) ?? { ...EMPTY_WORKER_RATING_STATS },
      });
      continue;
    }

    // 탈퇴 처리된 계정의 대기 중 지원서는 의뢰자 선택 목록에서 즉시 제외
    if (app.status === "pending" && (p.withdrawn_at || p.base_location === "탈퇴회원")) {
      continue;
    }
    const photoPath =
      typeof p.id_photo_path === "string" && p.id_photo_path.trim().length > 0
        ? p.id_photo_path.trim()
        : null;
    const isLogo: IdPhotoKind =
      p.member_type !== "freelancer" &&
      (p.id_photo_kind === "company_logo" || Boolean(photoPath?.includes("/company-logo-")))
        ? "company_logo"
        : "id_photo";

    applicants.push({
      applicationId: app.id,
      applicantId: app.applicant_id,
      memberType: p.member_type,
      companyName: p.company_name,
      contactName: p.contact_name,
      phone: p.phone,
      companyPhone: p.company_phone ?? null,
      baseLocation: p.base_location,
      status: app.status,
      hasIdPhoto: Boolean(photoPath),
      idPhotoKind: isLogo,
      createdAt: app.created_at,
      regions: regionsMap.get(app.applicant_id) ?? [],
      ratingStats: statsMap.get(app.applicant_id) ?? { ...EMPTY_WORKER_RATING_STATS },
    });
  }

  // 별점이 높은 순으로 위에서부터 순서대로 정렬 (동률 시 누적 점수 -> 평가 건수 -> 수행 건수 -> 빠른 지원 순)
  applicants.sort((a, b) => {
    const ratingCmp = compareWorkerRatingDesc(a.ratingStats, b.ratingStats);
    if (ratingCmp !== 0) return ratingCmp;
    return Date.parse(a.createdAt) - Date.parse(b.createdAt);
  });

  return { applicants, schemaMissing: false };
}

export async function hasViewerApplied(jobId: string, userId: string): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;
  const { data, error } = await admin
    .from("job_applications")
    .select("id")
    .eq("job_id", jobId)
    .eq("applicant_id", userId)
    .maybeSingle();
  if (error) return false;
  return Boolean(data?.id);
}

export async function listHomeJobs(options?: {
  limit?: number;
  approved?: boolean;
  isAdmin?: boolean;
  userId?: string;
}) {
  const limit = options?.limit ?? 400;
  const canBrowseAll = Boolean(options?.approved || options?.isAdmin);
  const admin = createAdminClient();

  if (canBrowseAll && admin) {
    let { data, error } = await admin
      .from("jobs")
      .select(JOB_SUMMARY_COLUMNS)
      .neq("status", "cancelled")
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error && isMissingArchivedColumn(error.message, error.code)) {
      const retry = await admin
        .from("jobs")
        .select(JOB_SUMMARY_COLUMNS)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .limit(limit);
      data = retry.data;
      error = retry.error;
    }

    if (error) return { jobs: [] as JobSummary[], error: error.message };
    return {
      jobs: await attachRequesterLabels((data ?? []) as JobSummary[], options?.userId, {
        includeRequesterManageDetails: Boolean(options?.userId),
      }),
      error: null,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SUMMARY_COLUMNS)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { jobs: [] as JobSummary[], error: error.message };
  return {
    jobs: await attachRequesterLabels((data ?? []) as JobSummary[], options?.userId, {
      includeRequesterManageDetails: Boolean(options?.userId),
    }),
    error: null,
  };
}

/** 상세 화면 전용 참조 항목(밴 사·포스프로그램). 목록 카드 조회 컬럼에는 포함하지 않습니다. */
async function loadJobReferenceFields(jobId: string) {
  const admin = createAdminClient();
  if (!admin) return { vanCompany: null, posProgram: null };
  const { data, error } = await admin
    .from("jobs")
    .select("van_company, pos_program")
    .eq("id", jobId)
    .maybeSingle();
  if (error || !data) return { vanCompany: null, posProgram: null };
  const row = data as { van_company?: string | null; pos_program?: string | null };
  return { vanCompany: row.van_company?.trim() || null, posProgram: row.pos_program?.trim() || null };
}

export async function getJobDetail(id: string, viewer?: { userId?: string; approved?: boolean; isAdmin?: boolean }) {
  const result = await loadJobDetail(id, viewer);
  if (!result.ok) return result;
  const refs = await loadJobReferenceFields(result.job.id);
  return { ok: true as const, job: { ...result.job, ...refs } };
}

async function loadJobDetail(id: string, viewer?: { userId?: string; approved?: boolean; isAdmin?: boolean }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_job_detail", { p_job_id: id });
  if (error) return { ok: false as const, code: "error", message: error.message };
  const body = data as { ok?: boolean; code?: string; job?: RawJob } | null;
  if (!body?.ok || !body.job) {
    // 승인된 회원이 타 지역 또는 작업완료 의뢰 카드를 클릭한 경우에도 비공개 연락처 없이 안전 조회
    if ((viewer?.approved || viewer?.isAdmin) && viewer?.userId) {
      const admin = createAdminClient();
      if (admin) {
        const { data: row } = await admin
          .from("jobs")
          .select(
            "id, sido, sigungu, address_detail, work_type, visit_at, description, fee, status, created_at, notified_count, requester_id, matched_profile_id, completed_at, last_cancel_reason, last_cancelled_at",
          )
          .eq("id", id)
          .neq("status", "cancelled")
          .maybeSingle();

        if (row) {
          const isRequester = row.requester_id === viewer.userId;
          const isAccepter = row.matched_profile_id === viewer.userId;
          const showContacts = row.status === "matched" && (isRequester || isAccepter || Boolean(viewer.isAdmin));

          const profileIds = [row.requester_id, row.matched_profile_id].filter(
            (v): v is string => typeof v === "string" && v.length > 0,
          );
          const { data: profiles } = await admin
            .from("profiles")
            .select("id, member_type, company_name, contact_name, phone, id_photo_path")
            .in("id", profileIds);

          type BriefProfile = {
            id: string;
            member_type: MemberType;
            company_name: string;
            contact_name: string;
            phone: string;
            id_photo_path?: string | null;
          };
          const list = (profiles ?? []) as BriefProfile[];
          const reqProfile = list.find((p) => p.id === row.requester_id) ?? null;
          const accProfile = row.matched_profile_id
            ? list.find((p) => p.id === row.matched_profile_id) ?? null
            : null;

            const [fallbackStats, fallbackRatings] = row.matched_profile_id
            ? await Promise.all([
                getSingleWorkerRatingStats(row.matched_profile_id),
                getJobRatingsByJobIds([row.id]),
              ])
            : [null, new Map()];

          return {
            ok: true as const,
            job: {
              id: row.id,
              sido: row.sido,
              sigungu: row.sigungu,
              addressDetail: row.address_detail,
              workType: row.work_type,
              visitAt: row.visit_at,
              description: row.description,
              fee: row.fee,
              status: row.status as JobStatus,
              createdAt: row.created_at,
              notifiedCount: row.notified_count ?? 0,
              requesterId: row.requester_id,
              matchedProfileId: row.matched_profile_id,
              completedAt: row.completed_at ?? null,
              lastCancelReason: showContacts ? row.last_cancel_reason ?? null : null,
              lastCancelledAt: row.last_cancelled_at ?? null,
              isRequester,
              isAccepter,
              showContacts,
              requesterLabel: reqProfile
                ? displayLabel(reqProfile.member_type, reqProfile.company_name, reqProfile.contact_name)
                : null,
              accepterLabel: accProfile
                ? displayLabel(accProfile.member_type, accProfile.company_name, accProfile.contact_name)
                : null,
              requesterPhone: showContacts && reqProfile ? reqProfile.phone : null,
              accepterPhone: showContacts && accProfile ? accProfile.phone : null,
              requesterName: showContacts && reqProfile ? reqProfile.contact_name : null,
              accepterName: showContacts && accProfile ? accProfile.contact_name : null,
              requesterCompany: showContacts && reqProfile ? reqProfile.company_name : null,
              accepterCompany: showContacts && accProfile ? accProfile.company_name : null,
              accepterHasIdPhoto: Boolean(showContacts && accProfile?.id_photo_path),
              accepterIdPhotoKind:
                accProfile &&
                accProfile.member_type !== "freelancer" &&
                Boolean(accProfile.id_photo_path?.includes("/company-logo-"))
                  ? ("company_logo" as const)
                  : ("id_photo" as const),
              accepterRatingStats: fallbackStats,
              jobRating: fallbackRatings.get(row.id) ?? null,
            },
          };
        }
      }
    }
    return { ok: false as const, code: body?.code ?? "error", message: "의뢰를 찾지 못했습니다." };
  }
  const job = mapJobDetail(body.job);

  // 접속 세션 회원 ID가 의뢰 등록자 ID와 일치할 경우 isRequester 권한을 항상 참으로 보장
  if (viewer?.userId && (body.job.requester_id === viewer.userId || job.requesterId === viewer.userId)) {
    job.isRequester = true;
  }

  // 매칭 작업자 사진·로고 종류, 별점/수행 건수, 해당 건 평가 내역 조회
  if (job.matchedProfileId) {
    const admin = createAdminClient();
    const [workerStats, jobRatingsMap] = await Promise.all([
      getSingleWorkerRatingStats(job.matchedProfileId),
      getJobRatingsByJobIds([job.id]),
    ]);
    job.accepterRatingStats = workerStats;
    job.jobRating = jobRatingsMap.get(job.id) ?? null;

    if (admin && job.showContacts) {
      const primaryAcc = await admin
        .from("profiles")
        .select("member_type, id_photo_path, id_photo_kind")
        .eq("id", job.matchedProfileId)
        .maybeSingle();

      const accData = primaryAcc.error
        ? (
            await admin
              .from("profiles")
              .select("member_type, id_photo_path")
              .eq("id", job.matchedProfileId)
              .maybeSingle()
          ).data
        : primaryAcc.data;

      if (accData) {
        const rawAcc = accData as {
          member_type?: MemberType;
          id_photo_path?: string | null;
          id_photo_kind?: string | null;
        };
        const photoPath =
          typeof rawAcc.id_photo_path === "string" && rawAcc.id_photo_path.trim().length > 0
            ? rawAcc.id_photo_path.trim()
            : null;
        if (photoPath) {
          job.accepterHasIdPhoto = true;
        }
        job.accepterIdPhotoKind =
          rawAcc.member_type !== "freelancer" &&
          (rawAcc.id_photo_kind === "company_logo" || Boolean(photoPath?.includes("/company-logo-")))
            ? "company_logo"
            : "id_photo";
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
    business_number?: string | null;
    contact_name: string;
    phone: string;
    company_phone?: string | null;
    company_address?: string | null;
    company_address_detail?: string | null;
    base_location: string;
    status: MemberStatus;
    id_photo_path?: string | null;
    id_photo_kind?: string | null;
    profile_regions?: RegionRow[];
  };

  let workerRaw: WorkerRow | null = null;

  const primary = await admin
    .from("profiles")
    .select(
      "id, member_type, company_name, business_number, contact_name, phone, company_phone, company_address, company_address_detail, base_location, status, id_photo_path, id_photo_kind, profile_regions(sido, sigungu)",
    )
    .eq("id", job.matched_profile_id)
    .maybeSingle();

  if (
    primary.error &&
    (primary.error.code === "42703" ||
      primary.error.code === "PGRST204" ||
      primary.error.message.includes("company_phone") ||
      primary.error.message.includes("company_address") ||
      primary.error.message.includes("id_photo_kind"))
  ) {
    const mid = await admin
      .from("profiles")
      .select("id, member_type, company_name, contact_name, phone, base_location, status, id_photo_path, profile_regions(sido, sigungu)")
      .eq("id", job.matched_profile_id)
      .maybeSingle();
    if (
      mid.error &&
      (mid.error.code === "42703" ||
        mid.error.code === "PGRST204" ||
        mid.error.message.includes("id_photo_path"))
    ) {
      const retry = await admin
        .from("profiles")
        .select("id, member_type, company_name, contact_name, phone, base_location, status, profile_regions(sido, sigungu)")
        .eq("id", job.matched_profile_id)
        .maybeSingle();
      workerRaw = (retry.data as unknown as WorkerRow | null) ?? null;
    } else {
      workerRaw = (mid.data as unknown as WorkerRow | null) ?? null;
    }
  } else if (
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

  // 작업완료된 기존 이력 건은 작업자가 이후 탈퇴했더라도 분쟁·증빙 열람을 허용
  if (
    !viewer.isAdmin &&
    !isAccepter &&
    workerRaw.status !== "approved" &&
    workerRaw.base_location !== "탈퇴회원"
  ) {
    return {
      ok: false,
      code: "not_approved",
      message: "작업자 계정이 현재 승인 상태가 아니므로 프로필이 비공개 처리되었습니다.",
    };
  }

  const [ratingStats, jobRatingsMap] = await Promise.all([
    getSingleWorkerRatingStats(workerRaw.id),
    getJobRatingsByJobIds([job.id]),
  ]);

  const photoPath =
    typeof workerRaw.id_photo_path === "string" && workerRaw.id_photo_path.trim().length > 0
      ? workerRaw.id_photo_path.trim()
      : null;
  const isLogo =
    workerRaw.member_type !== "freelancer" &&
    (workerRaw.id_photo_kind === "company_logo" || Boolean(photoPath?.includes("/company-logo-")));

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
      businessNumber: workerRaw.business_number ?? null,
      contactName: workerRaw.contact_name,
      phone: workerRaw.base_location === "탈퇴회원" ? "탈퇴회원 (비공개)" : workerRaw.phone,
      companyPhone: workerRaw.company_phone ?? null,
      companyAddress: workerRaw.company_address ?? null,
      companyAddressDetail: workerRaw.company_address_detail ?? null,
      baseLocation: workerRaw.base_location,
      status: workerRaw.status,
      hasIdPhoto: Boolean(photoPath),
      idPhotoKind: isLogo ? "company_logo" : "id_photo",
      regions: Array.isArray(workerRaw.profile_regions) ? workerRaw.profile_regions : [],
      ratingStats,
      jobRating: jobRatingsMap.get(job.id) ?? null,
    },
  };
}

export type PointTransferRow = {
  id: string;
  direction: "out" | "in";
  counterpartLabel: string;
  amount: number;
  memo: string | null;
  createdAt: string;
};

/** 내 포인트 이관 내역 (보낸·받은 건). point_transfers RLS로 본인 관련 행만 조회됩니다. */
export async function listMyPointTransfers(userId: string, limit = 30) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("point_transfers")
    .select("id, sender_id, recipient_id, sender_label, recipient_label, amount, memo, created_at")
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    const schemaMissing = error.code === "42P01" || error.code === "PGRST205";
    return { transfers: [] as PointTransferRow[], schemaMissing };
  }
  type Row = {
    id: string;
    sender_id: string | null;
    recipient_id: string | null;
    sender_label: string;
    recipient_label: string;
    amount: number;
    memo: string | null;
    created_at: string;
  };
  return {
    transfers: ((data ?? []) as Row[]).map(
      (row): PointTransferRow => {
        const outgoing = row.sender_id === userId;
        return {
          id: row.id,
          direction: outgoing ? "out" : "in",
          counterpartLabel: outgoing ? row.recipient_label : row.sender_label,
          amount: row.amount,
          memo: row.memo,
          createdAt: row.created_at,
        };
      },
    ),
    schemaMissing: false,
  };
}

export type AdminJobRow = {
  id: string;
  sido: string;
  sigungu: string;
  workType: string;
  description: string;
  fee: number;
  status: JobStatus;
  completedAt: string | null;
  createdAt: string;
  requesterLabel: string;
  workerLabel: string | null;
};

/** 관리자 의뢰 관리 화면용 전체 의뢰 목록 (jobs_select RLS의 is_admin_user()로 전 상태 조회). */
export async function listAllJobsForAdmin(limit = 500) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select("id, requester_id, matched_profile_id, sido, sigungu, work_type, description, fee, status, completed_at, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { jobs: [] as AdminJobRow[], error: error.message };

  type Row = {
    id: string;
    requester_id: string;
    matched_profile_id: string | null;
    sido: string;
    sigungu: string;
    work_type: string;
    description: string;
    fee: number;
    status: JobStatus;
    completed_at: string | null;
    created_at: string;
  };
  const rows = (data ?? []) as Row[];
  const profileIds = Array.from(
    new Set(rows.flatMap((row) => [row.requester_id, row.matched_profile_id]).filter((id): id is string => Boolean(id))),
  );
  const labels = new Map<string, string>();
  if (profileIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, member_type, company_name, contact_name")
      .in("id", profileIds);
    for (const p of (profiles ?? []) as Array<{ id: string; member_type: MemberType; company_name: string; contact_name: string }>) {
      labels.set(p.id, displayLabel(p.member_type, p.company_name, p.contact_name));
    }
  }

  return {
    jobs: rows.map(
      (row): AdminJobRow => ({
        id: row.id,
        sido: row.sido,
        sigungu: row.sigungu,
        workType: row.work_type,
        description: row.description,
        fee: row.fee,
        status: row.status,
        completedAt: row.completed_at,
        createdAt: row.created_at,
        requesterLabel: labels.get(row.requester_id) ?? "회원사",
        workerLabel: row.matched_profile_id ? labels.get(row.matched_profile_id) ?? "작업자" : null,
      }),
    ),
    error: null,
  };
}

export async function listMembers() {
  const supabase = await createClient();
  const primary = await supabase
    .from("profiles")
    .select(EXTENDED_MEMBER_COLUMNS)
    .order("created_at", { ascending: false });

  let rawData: unknown = primary.data;
  let error = primary.error;

  if (
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      error.message.includes("business_number") ||
      error.message.includes("company_phone") ||
      error.message.includes("company_address") ||
      error.message.includes("id_photo_kind") ||
      error.message.includes("withdrawn_at"))
  ) {
    const mid = await supabase
      .from("profiles")
      .select(MEMBER_COLUMNS)
      .order("created_at", { ascending: false });
    rawData = mid.data;
    error = mid.error;
  }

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

  const blockedIds = new Set<string>();
  const blocked = await supabase.from("blocked_business_numbers").select("profile_id");
  if (!blocked.error) {
    for (const row of (blocked.data ?? []) as Array<{ profile_id?: string | null }>) {
      if (row.profile_id) blockedIds.add(row.profile_id);
    }
  } else {
    const missing =
      blocked.error.code === "42P01" ||
      blocked.error.code === "PGRST205" ||
      blocked.error.message.includes("blocked_business_numbers");
    if (!missing) {
      console.error(`[admin:members] 영구탈퇴 사업자번호 조회 실패 (${blocked.error.message})`);
    }
  }

  const members: ProfileWithRegions[] = ((rawData ?? []) as Array<Partial<ProfileWithRegions>>).map(
    (row): ProfileWithRegions => {
      const photoPath =
        typeof row.id_photo_path === "string" && row.id_photo_path.trim().length > 0
          ? row.id_photo_path.trim()
          : null;
      const isLogo =
        row.member_type !== "freelancer" &&
        (row.id_photo_kind === "company_logo" || Boolean(photoPath?.includes("/company-logo-")));

      return {
        ...(row as ProfileWithRegions),
        activity_purpose:
          typeof row.activity_purpose === "string" && isActivityPurpose(row.activity_purpose)
            ? row.activity_purpose
            : "both",
        points:
          typeof row.points === "number" && Number.isFinite(row.points)
            ? row.points
            : INITIAL_SIGNUP_POINTS,
        id_photo_path: photoPath,
        id_photo_kind: isLogo ? "company_logo" : "id_photo",
        permanently_blocked: typeof row.id === "string" && blockedIds.has(row.id),
      };
    },
  );
  return { members, error: null };
}

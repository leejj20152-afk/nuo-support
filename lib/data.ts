import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { Banner, Job, JobDetail, JobStatus, ProfileWithRegions } from "@/lib/types";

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

export async function getBanners() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("banners").select("*").order("slot");
  if (error) return [] as Banner[];
  return (data ?? []) as Banner[];
}

export async function listRegionJobs() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_my_region_jobs");
  if (error) return { jobs: [] as Job[], error: error.message };
  return { jobs: (data ?? []) as Job[], error: null };
}

export async function listMyJobs(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select("*")
    .or(`requester_id.eq.${userId},matched_profile_id.eq.${userId}`)
    .order("created_at", { ascending: false });
  if (error) return { jobs: [] as Job[], error: error.message };
  return { jobs: (data ?? []) as Job[], error: null };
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
  const { data, error } = await supabase
    .from("profiles")
    .select("*, profile_regions(sido, sigungu)")
    .order("created_at", { ascending: false });
  if (error) return { members: [] as ProfileWithRegions[], error: error.message };
  return { members: (data ?? []) as ProfileWithRegions[], error: null };
}

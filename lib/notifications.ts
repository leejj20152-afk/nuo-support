import "server-only";

import { after } from "next/server";
import { activityPurposeLabel } from "@/lib/activity-purpose";
import {
  checkCompletionReminderWindowKst,
  COMPLETION_REMINDER_FIRST_DELAY_HOURS,
  COMPLETION_REMINDER_FIRST_DELAY_MS,
  COMPLETION_REMINDER_MAX_AGE_DAYS,
  COMPLETION_REMINDER_REPEAT_INTERVAL_HOURS,
  COMPLETION_REMINDER_REPEAT_INTERVAL_MS,
  getCompletionReminderTwoHourSlot,
} from "@/lib/completion-reminder-schedule";
import { displayLabel, formatBusinessNumber, formatPhone, formatVisit, shortSido, subjectParticle } from "@/lib/format";
import { nowKstIso } from "@/lib/kst";
import { sendPushToProfile, sendPushToProfiles, type PushBroadcastResult } from "@/lib/push";
import { getJobRatingsByJobIds } from "@/lib/ratings";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActivityPurpose, Job, MatchingMember, MemberType, Profile } from "@/lib/types";

export type NotifyMode = "sent" | "empty" | "skipped" | "no_subscription" | "not_configured" | "failed";

export type NotifyOpenedResult = {
  mode: NotifyMode;
  /** 수신 대상(해당 지역 담당자) 회원 수 */
  targetCount: number;
  /** 기기 1대 이상으로 푸시가 발송된 회원 수 */
  sentCount: number;
  /** 알림 허용(푸시 구독)이 없어 받지 못한 회원 수 */
  noSubscriptionCount: number;
  /** 구독은 있었지만 발송에 실패한 회원 수 */
  failedCount: number;
};

function clip(text: string, max = 180) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function jobPath(jobId: string) {
  return `/jobs/${jobId}`;
}

export type JobOpenedReason = "new" | "reopened" | "fee_changed";

/**
 * 푸시 본문에 싣는 작업 내용 요약. 의뢰자가 실수로 적은 연락처·이메일은 잠금화면에 노출되지 않도록 가립니다.
 * (매장명·상세 주소는 의뢰 폼에서 비공개 입력을 안내하며, address_detail 은 푸시에 사용하지 않습니다.)
 */
function publicSnippet(text: string, max: number) {
  const masked = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "")
    .replace(/(?:\+82[\s-]?)?0\d{1,2}[\s-]?\d{3,4}[\s-]?\d{4}/g, "");
  return clip(masked, max);
}

/**
 * 지역 담당자에게 가는 '의뢰 열림' 푸시 양식.
 *   제목: 새 의뢰 · 부산 금정구            (재공개: 의뢰 재모집 · …, 금액 조정: 의뢰 금액 조정 · …)
 *   본문: 설치 · 희망 …(KST) · 280,000원
 *         작업 내용 요약(최대 60자)
 *         눌러서 상세 확인 후 작업희망을 신청하세요.
 *   이동: /jobs/{id} (로그인 전이면 /login?next=/jobs/{id} → 로그인 후 같은 의뢰 상세로 복귀)
 */
export function openedPushPayload(
  job: Pick<Job, "id" | "sido" | "sigungu" | "visit_at" | "work_type" | "description" | "fee">,
  reason: JobOpenedReason,
) {
  const region = `${shortSido(job.sido)} ${job.sigungu}`.trim();
  const feeText = typeof job.fee === "number" && job.fee > 0 ? `${job.fee.toLocaleString("ko-KR")}원` : "금액 협의";
  const detail = publicSnippet(job.description ?? "", 60);
  const prefix = reason === "reopened" ? "의뢰 재모집" : reason === "fee_changed" ? "의뢰 금액 조정" : "새 의뢰";
  // 가맹점 정보 보호: 업체명·연락처·상세주소는 푸시에 싣지 않고, 확인은 앱 상세 화면에서만 합니다.
  const visit = formatVisit(job.visit_at);
  const visitText = visit === "당일긴급" ? "당일긴급" : `희망 ${visit}`;
  const body = [
    `${clip(job.work_type, 30) || "기타작업"} · ${visitText} · ${feeText}`,
    ...(detail ? [detail] : []),
    "눌러서 상세 확인 후 작업희망을 신청하세요.",
  ].join("\n");
  return { title: `${prefix} · ${region}`, body, url: jobPath(job.id), tag: `job-open-${job.id}` };
}
function modeFromBroadcast(result: PushBroadcastResult): NotifyMode {
  if (result.mode === "sent") return "sent";
  if (result.mode === "empty") return result.targetCount === 0 ? "empty" : "skipped";
  return result.mode;
}

/**
 * 의뢰가 열렸을 때(신규 등록·매칭 취소 후 재공개·금액 조정) 해당 지역 담당자 전원에게 앱 푸시를 보냅니다.
 * - 인원 수 제한 없음, 수신 대상 0명이어도 예외 없이 "empty" 로 종료
 * - 어떤 실패도 던지지 않으므로 의뢰 등록/상태 변경 결과에 영향을 주지 않음
 * - 같은 의뢰·같은 사유의 중복 호출은 같은 회원에게 다시 보내지 않음
 */
export async function notifyJobOpened(
  job: Job,
  members: Pick<MatchingMember, "profile_id">[],
  reason: JobOpenedReason = "new",
): Promise<NotifyOpenedResult> {
  const none = (mode: NotifyMode, targetCount = 0): NotifyOpenedResult => ({
    mode,
    targetCount,
    sentCount: 0,
    noSubscriptionCount: 0,
    failedCount: 0,
  });
  try {
    const ids = members.map((member) => member.profile_id).filter((id) => id && id !== job.requester_id);
    if (ids.length === 0) return none("empty");

    const dedupeKey =
      reason === "fee_changed"
        ? `job-fee:${job.id}:${job.fee}`
        : reason === "reopened"
          ? `job-reopen:${job.id}:${job.last_cancelled_at ?? ""}`
          : `job-open:${job.id}`;
    const result = await sendPushToProfiles(ids, openedPushPayload(job, reason), {
      dedupeKey,
      logLabel: `jobOpened:${reason}:${job.id}`,
    });
    return {
      mode: modeFromBroadcast(result),
      targetCount: result.targetCount,
      sentCount: result.sentCount,
      noSubscriptionCount: result.noSubscriptionCount,
      failedCount: result.failedCount,
    };
  } catch (error) {
    console.error(`[notifications:notifyJobOpened] 푸시 발송 처리 실패 job=${job.id}:`, error);
    return none("failed", members.length);
  }
}

/** 의뢰자가 작업자를 선택(매칭 확정)하면 선택된 작업자에게 앱 푸시를 보냅니다. 실패해도 예외를 던지지 않습니다. */
export async function notifyJobMatched(jobId: string, selectedWorkerId?: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:jobMatched] 서비스 롤 키가 없어 매칭 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }

    const { data: job, error: jobError } = await admin
      .from("jobs")
      .select("id, requester_id, matched_profile_id, sido, sigungu, work_type")
      .eq("id", jobId)
      .maybeSingle();
    const workerId = job?.matched_profile_id ?? selectedWorkerId ?? null;
    if (jobError || !job || !workerId) {
      console.error(`[push:jobMatched] 대상 의뢰를 찾지 못했습니다. ${jobError?.message ?? jobId}`);
      return;
    }
    if (workerId === job.requester_id) return;

    const { data: requester } = await admin
      .from("profiles")
      .select("member_type, company_name")
      .eq("id", job.requester_id)
      .maybeSingle();
    const requesterProfile = requester as Pick<Profile, "member_type" | "company_name"> | null;
    const requesterCompany = !requesterProfile
      ? "회원사"
      : requesterProfile.member_type === "freelancer"
        ? "개인 프리랜서"
        : requesterProfile.company_name;
    const region = `${shortSido(job.sido)} ${job.sigungu}`.trim();

    const result = await sendPushToProfile(workerId, {
      title: "작업자로 선택되었습니다",
      body: `${clip(requesterCompany || "회원사", 50)}님이 작업자로 선택했습니다.\n${region} · ${clip(job.work_type, 30)}\n의뢰 상세에서 연락처를 확인하고 소통해 주세요.`,
      url: jobPath(jobId),
      tag: `job-matched-${jobId}`,
    });
    console.info(`[push:jobMatched] job=${jobId} worker=${workerId} mode=${result.mode} sent=${result.sentCount}`);
  } catch (error) {
    console.error(`[push:jobMatched] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

export async function notifyJobCompleted(jobId: string, accepterId: string) {
  await pushJobCompletedToRequester(jobId, accepterId);
}

const COMPLETION_FALLBACK_REASON_PREFIX = "completion_2h_reminder:";
export const COMPLETION_REMINDER_CONTACT_NOTICE =
  "의뢰자에게 완료된 작업에 대해 별도의 연락으로 안내해주세요.";

const RATING_REMINDER_DELAY_HOURS = 24;
const RATING_REMINDER_DELAY_MS = RATING_REMINDER_DELAY_HOURS * 60 * 60 * 1000;
/** 완료 후 최근 14일 이내 건만 별점 독촉 대상으로 잡아 과거 건 폭탄 발송을 막습니다. */
const RATING_REMINDER_MAX_AGE_HOURS = 14 * 24;
const RATING_FALLBACK_REASON_PREFIX = "rating_24h_reminder:";

// 동일 서버 인스턴스 내 동일 의뢰·동일 2시간 슬롯 중복 발송 차단 캐시 (3중 중복 방지 중 2차 계층)
const recentCompletionReminderSlots = new Map<string, number>();

function pruneCompletionReminderSlots(nowMs: number) {
  if (recentCompletionReminderSlots.size < 2000) return;
  for (const [key, claimedAt] of recentCompletionReminderSlots) {
    if (nowMs - claimedAt > COMPLETION_REMINDER_REPEAT_INTERVAL_MS) {
      recentCompletionReminderSlots.delete(key);
    }
  }
}

function hasRecentCompletionSlot(jobId: string, slot2h: number, nowMs: number): boolean {
  const key = `${jobId}:${slot2h}`;
  const claimedAt = recentCompletionReminderSlots.get(key);
  return claimedAt !== undefined && nowMs - claimedAt < COMPLETION_REMINDER_REPEAT_INTERVAL_MS;
}

function markRecentCompletionSlot(jobId: string, slot2h: number, nowMs: number) {
  pruneCompletionReminderSlots(nowMs);
  recentCompletionReminderSlots.set(`${jobId}:${slot2h}`, nowMs);
}

function isMissingFunctionError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === "PGRST202" || error.code === "42883" || Boolean(error.message?.includes("Could not find the function"));
}

function isMissingSchemaColumnError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204";
}

function resolveCompletionReminderBaseMs(job: {
  matched_at?: string | null;
  visit_at?: string | null;
  created_at?: string | null;
}): number {
  const visitMs = job.visit_at ? Date.parse(job.visit_at) : NaN;
  // 일반 예약 의뢰는 예정 일시(visit_at)를 기준으로 최초 1시간 경과 여부를 판정하고,
  // 당일긴급(visit_at = epoch 0) 등 유효한 예정 일시가 없을 때만 매칭/생성 시각으로 폴백합니다.
  if (Number.isFinite(visitMs) && visitMs > 0) {
    return visitMs;
  }
  const matchedMs = job.matched_at ? Date.parse(job.matched_at) : NaN;
  if (Number.isFinite(matchedMs) && matchedMs > 0) return matchedMs;
  const createdMs = job.created_at ? Date.parse(job.created_at) : NaN;
  return Number.isFinite(createdMs) ? createdMs : NaN;
}

export function buildCompletionReminderPushPayload(target: {
  job_id: string;
  sido: string;
  sigungu: string;
  work_type: string;
}) {
  const region = `${shortSido(target.sido)} ${target.sigungu}`.trim();
  return {
    title: "작업 완료 처리를 진행해 주세요",
    body: [
      `${region} · ${clip(target.work_type, 30)} 의뢰가 아직 진행중(미완료) 상태입니다.`,
      "현장 작업을 마치셨다면 의뢰 상세에서 '작업 완료 보고' 버튼을 눌러 완료 처리해 주세요.",
      COMPLETION_REMINDER_CONTACT_NOTICE,
    ].join("\n"),
    url: jobPath(target.job_id),
    tag: `job-complete-remind-${target.job_id}`,
  };
}

type CompletionReminderTarget = {
  job_id: string;
  worker_id: string;
  sido: string;
  sigungu: string;
  work_type: string;
  reminder_count: number;
};

/**
 * 진행중(matched)이고 작업자(matched_profile_id)가 지정되었으며 아직 완료 버튼을 누르지 않은(completed_at IS NULL) 의뢰에 대해:
 * - 예정 일시(visit_at, 당일긴급 epoch 0은 매칭/생성 시각)로부터 1시간 경과 시 최초 독촉 푸시 발송
 * - 이후 2시간 간격으로 완료 버튼 독촉 푸시 반복 발송
 * - Asia/Seoul(KST) 기준 21:00 이상 ~ 익일 09:00 미만 야간 시간대에는 선점·발송을 모두 스킵하고,
 *   오전 09:00 이후 20분 주기 크론 실행 시 다시 자동 재개
 * - DB 원자적 선점(FOR UPDATE SKIP LOCKED / 조건부 UPDATE) + 서버 2시간 슬롯 메모리 가드 + 기기 알림 tag 3중 중복 방지
 */
export async function sendCompletionOverdueReminders() {
  const nowMs = Date.now();
  const windowStatus = checkCompletionReminderWindowKst(nowMs);
  if (!windowStatus.allowed) {
    return {
      ok: true as const,
      skipped: true as const,
      skipReason: windowStatus.reason,
      kstHour: windowStatus.kstHour,
      claimed: 0,
      sent: 0,
    };
  }

  const admin = createAdminClient();
  if (!admin) return { ok: false as const, message: "서비스 롤 키가 설정되지 않았습니다." };

  const nowIso = nowKstIso();
  const firstDelayCutoffMs = nowMs - COMPLETION_REMINDER_FIRST_DELAY_MS;
  const repeatCutoffMs = nowMs - COMPLETION_REMINDER_REPEAT_INTERVAL_MS;
  const repeatCutoffIso = new Date(repeatCutoffMs).toISOString();
  const maxAgeCutoffMs = nowMs - COMPLETION_REMINDER_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const slot2h = getCompletionReminderTwoHourSlot(nowMs);

  let targets: CompletionReminderTarget[] = [];

  const { data: rpcRows, error: rpcError } = await admin.rpc("claim_completion_reminders", {
    p_first_delay_hours: COMPLETION_REMINDER_FIRST_DELAY_HOURS,
    p_repeat_interval_hours: COMPLETION_REMINDER_REPEAT_INTERVAL_HOURS,
    p_limit: 200,
    p_max_age_days: COMPLETION_REMINDER_MAX_AGE_DAYS,
  });

  if (!rpcError) {
    targets = (rpcRows ?? []) as CompletionReminderTarget[];
  } else if (isMissingFunctionError(rpcError) || isMissingSchemaColumnError(rpcError)) {
    console.warn(`[push:completionRemind] 4-인자 RPC 미반영(${rpcError.message}) — 1h 최초·2h 반복 직접 선점 폴백으로 실행합니다.`);

    type ReminderFallbackRow = {
      id: string;
      matched_profile_id: string | null;
      matched_at: string | null;
      visit_at: string;
      created_at: string;
      sido: string;
      sigungu: string;
      work_type: string;
      archived_at?: string | null;
      completion_reminder_sent_at?: string | null;
      completion_reminder_count?: number | null;
    };

    let withReminderCols: {
      data: ReminderFallbackRow[] | null;
      error: { code?: string; message?: string } | null;
    } = await admin
      .from("jobs")
      .select(
        "id, matched_profile_id, matched_at, visit_at, created_at, sido, sigungu, work_type, archived_at, completion_reminder_sent_at, completion_reminder_count",
      )
      .eq("status", "matched")
      .is("completed_at", null)
      .is("archived_at", null)
      .not("matched_profile_id", "is", null)
      .order("visit_at", { ascending: true })
      .limit(200);

    if (withReminderCols.error && Boolean(withReminderCols.error.message?.includes("archived_at"))) {
      withReminderCols = await admin
        .from("jobs")
        .select(
          "id, matched_profile_id, matched_at, visit_at, created_at, sido, sigungu, work_type, completion_reminder_sent_at, completion_reminder_count",
        )
        .eq("status", "matched")
        .is("completed_at", null)
        .not("matched_profile_id", "is", null)
        .order("visit_at", { ascending: true })
        .limit(200);
    }

    if (!withReminderCols.error && withReminderCols.data) {
      const candidateRows = withReminderCols.data.filter((row) => {
        if (!row.matched_profile_id || row.archived_at) return false;
        if (hasRecentCompletionSlot(row.id, slot2h, nowMs)) return false;
        const baseMs = resolveCompletionReminderBaseMs(row);
        if (!Number.isFinite(baseMs) || baseMs > firstDelayCutoffMs || baseMs <= maxAgeCutoffMs) {
          return false;
        }
        const lastSentMs = row.completion_reminder_sent_at
          ? Date.parse(row.completion_reminder_sent_at)
          : NaN;
        if (Number.isFinite(lastSentMs) && lastSentMs > repeatCutoffMs) {
          return false;
        }
        return true;
      });

      const workerIds = [...new Set(candidateRows.map((r) => r.matched_profile_id!).filter(Boolean))];
      const activeWorkerSet = new Set<string>();
      if (workerIds.length > 0) {
        const { data: workerRows } = await admin
          .from("profiles")
          .select("id, withdrawn_at, base_location")
          .in("id", workerIds);
        for (const wp of (workerRows ?? []) as Array<{
          id: string;
          withdrawn_at: string | null;
          base_location: string | null;
        }>) {
          if (!wp.withdrawn_at && wp.base_location !== "탈퇴회원") {
            activeWorkerSet.add(wp.id);
          }
        }
      }

      for (const row of candidateRows) {
        if (!row.matched_profile_id || !activeWorkerSet.has(row.matched_profile_id)) continue;

        const nextCount =
          (typeof row.completion_reminder_count === "number" ? row.completion_reminder_count : 0) + 1;
        let claimQuery = admin
          .from("jobs")
          .update({
            completion_reminder_sent_at: nowIso,
            completion_reminder_count: nextCount,
          })
          .eq("id", row.id)
          .eq("status", "matched")
          .is("completed_at", null)
          .eq("matched_profile_id", row.matched_profile_id);

        claimQuery = row.completion_reminder_sent_at
          ? claimQuery.lte("completion_reminder_sent_at", repeatCutoffIso)
          : claimQuery.is("completion_reminder_sent_at", null);

        const { data: claimed, error: claimErr } = await claimQuery.select("id");
        if (claimErr || !claimed || claimed.length === 0) continue;

        targets.push({
          job_id: row.id,
          worker_id: row.matched_profile_id,
          sido: row.sido,
          sigungu: row.sigungu,
          work_type: row.work_type,
          reminder_count: nextCount,
        });
      }
    } else if (isMissingSchemaColumnError(withReminderCols.error)) {
      // 마이그레이션 전 환경 폴백: jobs 기본 컬럼 조회 + point_transactions(amount=0) 2시간 슬롯 마커 기록
      const { data: basicJobs, error: basicErr } = await admin
        .from("jobs")
        .select("id, matched_profile_id, matched_at, visit_at, created_at, sido, sigungu, work_type")
        .eq("status", "matched")
        .is("completed_at", null)
        .not("matched_profile_id", "is", null)
        .order("visit_at", { ascending: true })
        .limit(200);

      if (basicErr) {
        console.error(`[push:completionRemind] 폴백 조회 실패 (${basicErr.message})`);
        return { ok: false as const, message: "작업완료 독촉 대상을 조회하지 못했습니다." };
      }

      const dueRows = ((basicJobs ?? []) as Array<{
        id: string;
        matched_profile_id: string | null;
        matched_at: string | null;
        visit_at: string;
        created_at: string;
        sido: string;
        sigungu: string;
        work_type: string;
      }>).filter((row) => {
        if (!row.matched_profile_id) return false;
        if (hasRecentCompletionSlot(row.id, slot2h, nowMs)) return false;
        const baseMs = resolveCompletionReminderBaseMs(row);
        return Number.isFinite(baseMs) && baseMs <= firstDelayCutoffMs && baseMs > maxAgeCutoffMs;
      });

      if (dueRows.length > 0) {
        const dueIds = dueRows.map((r) => r.id);
        const { data: ledgerRows } = await admin
          .from("point_transactions")
          .select("job_id, reason, created_at")
          .in("job_id", dueIds)
          .like("reason", `${COMPLETION_FALLBACK_REASON_PREFIX}%`)
          .order("created_at", { ascending: false });

        const latestByJob = new Map<string, number>();
        const countByJob = new Map<string, number>();
        const reasonsByJob = new Map<string, Set<string>>();
        for (const l of (ledgerRows ?? []) as Array<{
          job_id: string | null;
          reason: string;
          created_at: string;
        }>) {
          if (!l.job_id) continue;
          countByJob.set(l.job_id, (countByJob.get(l.job_id) ?? 0) + 1);
          const set = reasonsByJob.get(l.job_id) ?? new Set<string>();
          set.add(l.reason);
          reasonsByJob.set(l.job_id, set);
          const t = Date.parse(l.created_at);
          if (Number.isFinite(t) && !latestByJob.has(l.job_id)) {
            latestByJob.set(l.job_id, t);
          }
        }

        const slotReason = `${COMPLETION_FALLBACK_REASON_PREFIX}${slot2h}`;
        for (const row of dueRows) {
          const lastMs = latestByJob.get(row.id);
          if (lastMs !== undefined && lastMs > repeatCutoffMs) continue;
          if (reasonsByJob.get(row.id)?.has(slotReason)) continue;

          const workerId = row.matched_profile_id!;
          const { data: workerProfile } = await admin
            .from("profiles")
            .select("points, withdrawn_at, base_location")
            .eq("id", workerId)
            .maybeSingle();
          if (!workerProfile || workerProfile.withdrawn_at || workerProfile.base_location === "탈퇴회원") continue;

          const balance =
            typeof workerProfile.points === "number" && Number.isFinite(workerProfile.points)
              ? workerProfile.points
              : 0;
          const { error: markerErr } = await admin.from("point_transactions").insert({
            profile_id: workerId,
            job_id: row.id,
            amount: 0,
            balance_after: balance,
            reason: slotReason,
            created_at: nowIso,
          });
          if (markerErr) continue;

          targets.push({
            job_id: row.id,
            worker_id: workerId,
            sido: row.sido,
            sigungu: row.sigungu,
            work_type: row.work_type,
            reminder_count: (countByJob.get(row.id) ?? 0) + 1,
          });
        }
      }
    } else {
      console.error(`[push:completionRemind] 대상 선점 실패 (${withReminderCols.error?.message})`);
      return { ok: false as const, message: "작업완료 독촉 대상을 조회하지 못했습니다." };
    }
  } else {
    console.error(`[push:completionRemind] 대상 선점 실패 (${rpcError.message})`);
    return { ok: false as const, message: "작업완료 독촉 대상을 조회하지 못했습니다." };
  }

  let sent = 0;
  for (const target of targets) {
    if (hasRecentCompletionSlot(target.job_id, slot2h, nowMs)) continue;
    markRecentCompletionSlot(target.job_id, slot2h, nowMs);

    try {
      const push = await sendPushToProfiles(
        [target.worker_id],
        buildCompletionReminderPushPayload(target),
        {
          dedupeKey: `job-complete-remind:${target.job_id}:${slot2h}`,
          logLabel: `completionRemind:${target.job_id}`,
        },
      );
      if (push.mode === "sent") sent += 1;
      console.info(
        `[push:completionRemind] job=${target.job_id} worker=${target.worker_id} count=${target.reminder_count} slot=${slot2h} mode=${push.mode} sent=${push.sentCount}`,
      );
    } catch (err) {
      console.error(`[push:completionRemind] 푸시 발송 실패 job=${target.job_id}:`, err);
    }
  }

  return { ok: true as const, skipped: false as const, kstHour: windowStatus.kstHour, claimed: targets.length, sent };
}

type RatingReminderTarget = {
  job_id: string;
  requester_id: string;
  sido: string;
  sigungu: string;
  work_type: string;
  worker_label: string;
};

/**
 * 작업자가 작업완료 버튼을 누른 시점(completed_at)으로부터 24시간이 경과한 미평가 의뢰의 의뢰자에게
 * 별점 채점 독촉 푸시를 1회 보냅니다.
 * - 이미 별점을 남긴 건(job_ratings 및 폴백 평가 포함)과 이미 독촉 알림을 보낸 건(rating_reminder_sent_at)은 제외됩니다.
 * - 의뢰자가 관리자여도 의뢰자 본인에게 발송합니다.
 * - KST 21:00 이상 ~ 익일 09:00 미만에는 선점·발송을 건너뛰고, 야간에 24시간이 지난 건은 09:00 이후 첫 실행에서 발송합니다.
 * - 최근 14일 이내 완료 건만 대상으로 합니다.
 */
export async function sendRatingOpenReminders() {
  const nowMs = Date.now();
  const windowStatus = checkCompletionReminderWindowKst(nowMs);
  if (!windowStatus.allowed) {
    return {
      ok: true as const,
      skipped: true as const,
      skipReason: windowStatus.reason,
      kstHour: windowStatus.kstHour,
      claimed: 0,
      sent: 0,
    };
  }

  const admin = createAdminClient();
  if (!admin) return { ok: false as const, message: "서비스 롤 키가 설정되지 않았습니다." };

  const nowIso = nowKstIso();
  const dueBeforeIso = new Date(nowMs - RATING_REMINDER_DELAY_MS).toISOString();
  const lookbackAfterIso = new Date(nowMs - RATING_REMINDER_MAX_AGE_HOURS * 60 * 60 * 1000).toISOString();

  let targets: RatingReminderTarget[] = [];

  const { data: rpcRows, error: rpcError } = await admin.rpc("claim_rating_24h_reminders", {
    p_delay_hours: RATING_REMINDER_DELAY_HOURS,
    p_limit: 200,
    p_lookback_hours: RATING_REMINDER_MAX_AGE_HOURS,
  });

  if (!rpcError) {
    targets = (rpcRows ?? []) as RatingReminderTarget[];
  } else if (isMissingFunctionError(rpcError) || isMissingSchemaColumnError(rpcError)) {
    // 구 claim_rating_reminders(익일 12:00 기준)를 호출하지 않고, 정확히 completed_at + 24시간 경과 기준으로 직접 원자적 선점합니다.
    console.warn(`[push:rating24h] claim_rating_24h_reminders 미반영(${rpcError.message}) — 24시간 기준 직접 선점으로 실행합니다.`);

    const withCol = await admin
      .from("jobs")
      .select("id, requester_id, matched_profile_id, sido, sigungu, work_type, completed_at")
      .not("completed_at", "is", null)
      .neq("status", "cancelled")
      .not("matched_profile_id", "is", null)
      .is("rating_reminder_sent_at", null)
      .lte("completed_at", dueBeforeIso)
      .gt("completed_at", lookbackAfterIso)
      .order("completed_at", { ascending: true })
      .limit(200);

    if (!withCol.error && withCol.data) {
      const candidates = withCol.data as Array<{
        id: string;
        requester_id: string;
        matched_profile_id: string | null;
        sido: string;
        sigungu: string;
        work_type: string;
        completed_at: string;
      }>;
      const existingRatings = await getJobRatingsByJobIds(candidates.map((c) => c.id));
      const unrated = candidates.filter((c) => c.matched_profile_id && !existingRatings.has(c.id));

      if (unrated.length > 0) {
        const workerIds = [...new Set(unrated.map((c) => c.matched_profile_id!).filter(Boolean))];
        const { data: workerProfiles } = await admin
          .from("profiles")
          .select("id, member_type, company_name, contact_name")
          .in("id", workerIds);
        const workerLabelMap = new Map<string, string>();
        for (const wp of (workerProfiles ?? []) as Array<{
          id: string;
          member_type: MemberType;
          company_name: string;
          contact_name: string;
        }>) {
          workerLabelMap.set(wp.id, displayLabel(wp.member_type, wp.company_name, wp.contact_name));
        }

        for (const candidate of unrated) {
          const { data: reqProfile } = await admin
            .from("profiles")
            .select("withdrawn_at, base_location")
            .eq("id", candidate.requester_id)
            .maybeSingle();
          if (!reqProfile || reqProfile.withdrawn_at || reqProfile.base_location === "탈퇴회원") continue;

          const { data: claimed, error: claimErr } = await admin
            .from("jobs")
            .update({ rating_reminder_sent_at: nowIso })
            .eq("id", candidate.id)
            .is("rating_reminder_sent_at", null)
            .select("id");
          if (claimErr || !claimed || claimed.length === 0) continue;

          targets.push({
            job_id: candidate.id,
            requester_id: candidate.requester_id,
            sido: candidate.sido,
            sigungu: candidate.sigungu,
            work_type: candidate.work_type,
            worker_label: workerLabelMap.get(candidate.matched_profile_id!) ?? "작업자",
          });
        }
      }
    } else if (isMissingSchemaColumnError(withCol.error)) {
      const { data: basicRows, error: basicErr } = await admin
        .from("jobs")
        .select("id, requester_id, matched_profile_id, sido, sigungu, work_type, completed_at")
        .not("completed_at", "is", null)
        .neq("status", "cancelled")
        .not("matched_profile_id", "is", null)
        .lte("completed_at", dueBeforeIso)
        .gt("completed_at", lookbackAfterIso)
        .order("completed_at", { ascending: true })
        .limit(200);

      if (basicErr) {
        console.error(`[push:rating24h] 폴백 조회 실패 (${basicErr.message})`);
        return { ok: false as const, message: "별점 독촉 대상을 조회하지 못했습니다." };
      }

      const candidates = (basicRows ?? []) as Array<{
        id: string;
        requester_id: string;
        matched_profile_id: string | null;
        sido: string;
        sigungu: string;
        work_type: string;
      }>;
      const existingRatings = await getJobRatingsByJobIds(candidates.map((c) => c.id));
      const dueIds = candidates.map((c) => c.id);
      const { data: sentLedger } = dueIds.length
        ? await admin
            .from("point_transactions")
            .select("job_id")
            .in("job_id", dueIds)
            .like("reason", `${RATING_FALLBACK_REASON_PREFIX}%`)
        : { data: [] as Array<{ job_id: string | null }> };
      const alreadySent = new Set((sentLedger ?? []).map((r) => r.job_id).filter(Boolean));

      for (const candidate of candidates) {
        if (!candidate.matched_profile_id || existingRatings.has(candidate.id) || alreadySent.has(candidate.id)) {
          continue;
        }
        const [{ data: reqProfile }, { data: workerProfile }] = await Promise.all([
          admin.from("profiles").select("points, withdrawn_at, base_location").eq("id", candidate.requester_id).maybeSingle(),
          admin.from("profiles").select("member_type, company_name, contact_name").eq("id", candidate.matched_profile_id).maybeSingle(),
        ]);
        if (!reqProfile || reqProfile.withdrawn_at || reqProfile.base_location === "탈퇴회원") continue;

        const balance = typeof reqProfile.points === "number" && Number.isFinite(reqProfile.points) ? reqProfile.points : 0;
        const { error: markerErr } = await admin.from("point_transactions").insert({
          profile_id: candidate.requester_id,
          job_id: candidate.id,
          amount: 0,
          balance_after: balance,
          reason: `${RATING_FALLBACK_REASON_PREFIX}${candidate.id}`,
          created_at: nowIso,
        });
        if (markerErr) continue;

        const label = workerProfile
          ? displayLabel(workerProfile.member_type as MemberType, workerProfile.company_name, workerProfile.contact_name)
          : "작업자";

        targets.push({
          job_id: candidate.id,
          requester_id: candidate.requester_id,
          sido: candidate.sido,
          sigungu: candidate.sigungu,
          work_type: candidate.work_type,
          worker_label: label,
        });
      }
    } else {
      console.error(`[push:rating24h] 대상 선점 실패 (${withCol.error?.message})`);
      return { ok: false as const, message: "별점 독촉 대상을 조회하지 못했습니다." };
    }
  } else {
    console.error(`[push:rating24h] 대상 선점 실패 (${rpcError.message})`);
    return { ok: false as const, message: "별점 독촉 대상을 조회하지 못했습니다." };
  }

  // 폴백 원장(point_transactions)으로 이미 평가된 건까지 2차 확인하여 중복 발송 완전 차단
  if (targets.length > 0) {
    const ratedMap = await getJobRatingsByJobIds(targets.map((t) => t.job_id));
    targets = targets.filter((t) => !ratedMap.has(t.job_id));
  }

  let sent = 0;
  for (const target of targets) {
    try {
      const region = `${shortSido(target.sido)} ${target.sigungu}`.trim();
      const push = await sendPushToProfile(target.requester_id, {
        title: "작업자 별점 평가를 남겨 주세요",
        body: `${region} · ${clip(target.work_type, 30)} 작업(${target.worker_label}) 완료 후 24시간이 지났습니다.\n현장 결과를 확인하셨다면 터치하여 별점 채점을 남겨 주세요.`,
        url: `/jobs/${target.job_id}#job-rating`,
        tag: `job-rating-open-${target.job_id}`,
      });
      if (push.mode === "sent") sent += 1;
      console.info(
        `[push:rating24h] job=${target.job_id} requester=${target.requester_id} mode=${push.mode} sent=${push.sentCount}`,
      );
    } catch (err) {
      console.error(`[push:rating24h] 푸시 발송 실패 job=${target.job_id}:`, err);
    }
  }
  return {
    ok: true as const,
    skipped: false as const,
    kstHour: windowStatus.kstHour,
    claimed: targets.length,
    sent,
  };
}

/**
 * 의뢰자가 별점 평가를 저장하면 해당 작업자에게 웹 푸시를 보냅니다.
 * 실패해도 예외를 던지지 않으므로 별점 저장 결과에는 영향을 주지 않습니다.
 */
export async function notifyWorkerOfRatingReceived(jobId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:ratingReceived] 서비스 롤 키가 없어 평점 부여 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }

    const { data: job, error: jobError } = await admin
      .from("jobs")
      .select("id, requester_id, matched_profile_id, completed_at, status")
      .eq("id", jobId)
      .maybeSingle();
    if (jobError || !job?.matched_profile_id || !job.requester_id) {
      console.error(`[push:ratingReceived] 대상 의뢰를 찾지 못했습니다. ${jobError?.message ?? jobId}`);
      return;
    }
    if (job.matched_profile_id === job.requester_id) return;

    const { data: requester } = await admin
      .from("profiles")
      .select("member_type, company_name, contact_name")
      .eq("id", job.requester_id)
      .maybeSingle();
    const requesterLabel = requester
      ? displayLabel(
          requester.member_type as MemberType,
          requester.company_name ?? "",
          requester.contact_name ?? "",
        )
      : "의뢰자";
    const particle = subjectParticle(requesterLabel);

    const push = await sendPushToProfile(job.matched_profile_id, {
      title: "별점 평가가 등록되었습니다",
      body: `${clip(requesterLabel, 40)}${particle} 평점을 부여했습니다.`,
      url: `/jobs/${jobId}#job-rating`,
      tag: `job-rating-received-${jobId}`,
    });
    console.info(
      `[push:ratingReceived] job=${jobId} worker=${job.matched_profile_id} mode=${push.mode} sent=${push.sentCount}`,
    );
  } catch (error) {
    console.error(`[push:ratingReceived] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

/**
 * 주기 실행 통합 리마인더 잡:
 * 1) 진행중(matched) 미완료 의뢰: 예정 일시(visit_at) + 1시간 최초 독촉 후 2시간 간격 반복 (KST 21:00~09:00 야간 스킵)
 * 2) 작업완료 버튼 클릭 시점으로부터 24시간 경과 후 의뢰자 별점 채점 독촉 푸시
 */
export async function runScheduledPushReminders() {
  const [completion, rating] = await Promise.all([
    sendCompletionOverdueReminders(),
    sendRatingOpenReminders(),
  ]);
  return {
    ok: completion.ok && rating.ok,
    executedAt: nowKstIso(),
    completion,
    rating,
  };
}

const OPPORTUNISTIC_SWEEP_INTERVAL_MS = 10 * 60 * 1000;
let lastOpportunisticSweepAtMs = 0;

/**
 * 외부 스케줄러와 별도로, 일반 트래픽 진입 시 응답 이후(after) 백그라운드에서 최대 10분당 1회씩
 * 미발송된 작업완료 독촉(1시간 최초·2시간 반복·야간 스킵) 및 24시간 별점 독촉 건을 점검합니다.
 * DB 선점(FOR UPDATE SKIP LOCKED / 원자적 조건부 UPDATE)으로 보호되므로 크론과 동시 실행되어도 중복 발송되지 않습니다.
 */
export function triggerOpportunisticPushReminders() {
  const now = Date.now();
  if (now - lastOpportunisticSweepAtMs < OPPORTUNISTIC_SWEEP_INTERVAL_MS) return;
  lastOpportunisticSweepAtMs = now;
  try {
    after(async () => {
      try {
        await runScheduledPushReminders();
      } catch (err) {
        console.error("[push:opportunisticSweep] 리마인더 점검 오류:", err);
      }
    });
  } catch {
    // 요청 컨텍스트 외부 호출 시 안전하게 무시
  }
}

/** 작업자가 '작업 완료 보고'를 누르면 의뢰자 기기로 웹 푸시를 보냅니다. 실패해도 예외를 던지지 않습니다. */
async function pushJobCompletedToRequester(jobId: string, accepterId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:notifyJobCompleted] 서비스 롤 키가 없어 작업완료 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }
    const [{ data: job }, { data: accepter }] = await Promise.all([
      admin.from("jobs").select("requester_id, sido, sigungu, work_type").eq("id", jobId).maybeSingle(),
      admin.from("profiles").select("member_type, company_name, contact_name").eq("id", accepterId).maybeSingle(),
    ]);
    if (!job?.requester_id || job.requester_id === accepterId) return;

    const company = accepter?.member_type === "freelancer" ? "개인 프리랜서" : accepter?.company_name;
    const worker = [company, accepter?.contact_name ? `(${accepter.contact_name})` : ""].filter(Boolean).join("") || "작업자";
    const region = `${shortSido(job.sido)} ${job.sigungu}`.trim();
    const push = await sendPushToProfile(job.requester_id, {
      title: "현장 작업이 완료되었습니다",
      body: `${worker}님이 ${region} · ${clip(job.work_type, 30)} 작업 완료를 보고했습니다.\n의뢰 상세에서 완료 상태를 확인해 주세요. 24시간 후 별점 평가를 안내해 드립니다.`,
      url: `/jobs/${jobId}`,
      tag: `job-completed-${jobId}`,
    });
    console.info(`[push:notifyJobCompleted] job=${jobId} requester=${job.requester_id} mode=${push.mode} sent=${push.sentCount}`);
  } catch (error) {
    console.error(`[push:notifyJobCompleted] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

/** 작업자가 수락을 취소하면 의뢰자에게 앱 푸시로 알립니다(의뢰는 다시 '요청중'으로 열립니다). 실패해도 던지지 않습니다. */
export async function notifyJobCancelled(jobId: string, cancellerId: string, reason: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:jobCancelled] 서비스 롤 키가 없어 취소 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }
    const [{ data: job }, { data: canceller }] = await Promise.all([
      admin.from("jobs").select("requester_id, sido, sigungu, work_type").eq("id", jobId).maybeSingle(),
      admin.from("profiles").select("member_type, company_name, contact_name").eq("id", cancellerId).maybeSingle(),
    ]);
    if (!job?.requester_id || job.requester_id === cancellerId) return;

    const company = canceller?.member_type === "freelancer" ? "개인 프리랜서" : canceller?.company_name;
    const worker = [company, canceller?.contact_name ? `(${canceller.contact_name})` : ""].filter(Boolean).join("") || "작업자";
    const result = await sendPushToProfile(job.requester_id, {
      title: "수락이 취소되었습니다",
      body: `${worker}님이 ${shortSido(job.sido)} ${job.sigungu} ${job.work_type} 작업 수락을 취소했습니다.\n사유: ${clip(reason, 80)}\n의뢰가 다시 요청중으로 열렸습니다.`,
      url: jobPath(jobId),
      tag: `job-cancelled-${jobId}`,
    });
    console.info(`[push:jobCancelled] job=${jobId} requester=${job.requester_id} mode=${result.mode} sent=${result.sentCount}`);
  } catch (error) {
    console.error(`[push:jobCancelled] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

/**
 * 작업자가 '작업희망'을 클릭했을 때 의뢰자에게 앱 푸시로 알립니다.
 * (푸시 발송 실패 시에도 작업희망 접수 자체는 정상 유지되며 예외를 던지지 않습니다.)
 */
export async function notifyJobApplied(jobId: string, applicantId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:jobApplied] 서비스 롤 키가 없어 작업희망 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }

    const { data: job } = await admin.from("jobs").select("requester_id, sido, sigungu, work_type").eq("id", jobId).maybeSingle();
    if (!job || job.requester_id === applicantId) return;

    const { data: applicant } = await admin.from("profiles").select("member_type, company_name, contact_name").eq("id", applicantId).maybeSingle();
    if (!applicant) return;

    const companyDisplay = applicant.member_type === "freelancer" ? "개인 프리랜서" : applicant.company_name;
    const area = `${shortSido(job.sido)} ${job.sigungu}`;
    const push = await sendPushToProfile(job.requester_id, {
      title: "새 작업희망자가 접수되었습니다",
      body: `${companyDisplay}(${applicant.contact_name}) · ${area} ${job.work_type}\n희망자 프로필·평점을 확인하고 작업자를 선택해 주세요.`,
      url: jobPath(jobId),
      tag: `job-applied-${jobId}-${applicantId}`,
    });
    console.info(`[push:notifyJobApplied] job=${jobId} requester=${job.requester_id} mode=${push.mode} sent=${push.sentCount}`);
  } catch (error) {
    console.error(`[push:notifyJobApplied] 푸시 발송 실패 job=${jobId}:`, error);
  }
}
/**
 * 의뢰자가 한 명을 선택해 매칭이 확정되면, 선정되지 않은 작업희망자들에게 매칭 마감 안내 푸시를 보냅니다.
 * - 선정된 작업자 본인과 의뢰자 본인은 제외하고, 같은 의뢰에 대한 중복 호출은 같은 회원에게 다시 보내지 않습니다.
 * - 누가 선정되었는지는 알리지 않으며, 어떤 실패도 던지지 않아 매칭 확정 결과에 영향을 주지 않습니다.
 */
export async function notifyJobNotSelected(jobId: string, applicantIds: string[], selectedId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:jobNotSelected] 서비스 롤 키가 없어 미선정 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }
    const { data: job } = await admin
      .from("jobs")
      .select("requester_id, sido, sigungu, work_type")
      .eq("id", jobId)
      .maybeSingle();
    if (!job) return;

    const ids = [...new Set(applicantIds)].filter(
      (id) => Boolean(id) && id !== selectedId && id !== job.requester_id,
    );
    if (ids.length === 0) return;

    const result = await sendPushToProfiles(
      ids,
      {
        title: "매칭이 마감되었습니다",
        body: `지원하신 ${shortSido(job.sido)} ${job.sigungu} · ${clip(job.work_type, 30)} 의뢰는 다른 업체로 매칭이 확정되었습니다.\n이번에는 선정되지 않았습니다. 다음 의뢰에도 지원해 주세요.`,
        url: jobPath(jobId),
        tag: `job-not-selected-${jobId}`,
      },
      { dedupeKey: `job-not-selected:${jobId}:${selectedId}`, logLabel: `jobNotSelected:${jobId}` },
    );
    console.info(
      `[push:jobNotSelected] job=${jobId} target=${result.targetCount} sent=${result.sentCount} noSub=${result.noSubscriptionCount} failed=${result.failedCount}`,
    );
  } catch (error) {
    console.error(`[push:jobNotSelected] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

/** 작업희망자가 지원을 취소하면 의뢰자에게 앱 푸시로 알립니다. 실패해도 취소 결과에 영향을 주지 않습니다. */
export async function notifyJobApplicationCancelled(jobId: string, applicantId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) return;
    const [{ data: job }, { data: applicant }] = await Promise.all([
      admin.from("jobs").select("requester_id, sido, sigungu, work_type").eq("id", jobId).maybeSingle(),
      admin.from("profiles").select("member_type, company_name, contact_name").eq("id", applicantId).maybeSingle(),
    ]);
    if (!job?.requester_id || job.requester_id === applicantId) return;

    const company = applicant?.member_type === "freelancer" ? "개인 프리랜서" : applicant?.company_name;
    const who = [company, applicant?.contact_name ? `(${applicant.contact_name})` : ""].filter(Boolean).join("") || "작업희망자";
    const push = await sendPushToProfile(job.requester_id, {
      title: "작업희망이 취소되었습니다",
      body: `${who}님이 ${shortSido(job.sido)} ${job.sigungu} ${job.work_type} 작업희망을 취소했습니다.\n남은 작업희망자를 확인해 주세요.`,
      url: jobPath(jobId),
      tag: `job-app-cancelled-${jobId}-${applicantId}`,
    });
    console.info(`[push:applicationCancelled] job=${jobId} requester=${job.requester_id} mode=${push.mode} sent=${push.sentCount}`);
  } catch (error) {
    console.error(`[push:applicationCancelled] 푸시 발송 실패 job=${jobId}:`, error);
  }
}
export type PendingSignupPushInput = {
  userId: string;
  memberType: MemberType;
  activityPurpose: ActivityPurpose;
  companyName: string;
  contactName: string;
  businessNumber: string | null;
  phone: string;
  baseLocation: string;
  businessVerifyStatus: "verified" | "unverified" | "check_failed" | null;
};

function signupBusinessStatusLabel(input: PendingSignupPushInput) {
  if (input.memberType !== "company") return "사업자 검증 대상 아님";
  if (input.businessVerifyStatus === "verified") return "국세청 확인 완료";
  if (input.businessVerifyStatus === "check_failed") return "자동 조회 실패·수동 확인";
  if (input.businessVerifyStatus === "unverified") return "자동 조회 미설정·수동 확인";
  return "사업자 확인 기록 없음";
}

function pendingSignupPushBody(input: PendingSignupPushInput) {
  const who =
    input.memberType === "freelancer"
      ? `${input.contactName.trim() || "프리랜서"} · 프리랜서`
      : `${input.companyName.trim() || "업체"}(${input.contactName.trim() || "담당자"}) · 업체`;
  const businessLine =
    input.memberType === "company" && input.businessNumber
      ? `${formatBusinessNumber(input.businessNumber)} · ${signupBusinessStatusLabel(input)}`
      : signupBusinessStatusLabel(input);
  const place = input.baseLocation.trim() || "주소 없음";
  const phone = formatPhone(input.phone).trim() || "연락처 없음";
  return [
    `${who} · ${activityPurposeLabel(input.activityPurpose)}`,
    businessLine,
    `${place} · ${phone}`,
    "가입 승인 화면에서 확인해 주세요.",
  ].join("\n");
}

/**
 * 연대 가입 신청이 접수되면 해당 사업자의 최초 가입자에게만 웹 푸시를 보냅니다.
 * 구독이 없거나 발송이 실패해도 예외를 던지지 않습니다.
 */
export async function notifyOwnerOfCrewApplication(input: {
  ownerId: string;
  applicantId: string;
  applicantName: string;
  jobTitle: string;
  companyName: string;
  businessNumber: string;
}) {
  if (!input.ownerId || input.ownerId === input.applicantId) return;
  try {
    const who = input.applicantName.trim() || "신청자";
    const rank = input.jobTitle.trim() || "직급 미기재";
    const company = input.companyName.trim() || "소속 사업자";
    const business = formatBusinessNumber(input.businessNumber);
    const push = await sendPushToProfile(input.ownerId, {
      title: "연대 가입 신청",
      body: `${who} · ${rank}\n${company} · ${business}\n내 정보에서 승인 또는 해제를 진행해 주세요.`,
      url: "/me#crew-desk",
      tag: `crew-apply-${input.applicantId}`,
    });
    console.info(
      `[push:crewApply] applicant=${input.applicantId} owner=${input.ownerId} mode=${push.mode} sent=${push.sentCount}`,
    );
  } catch (error) {
    console.error(`[push:crewApply] 발송 실패 applicant=${input.applicantId} owner=${input.ownerId}:`, error);
  }
}

/**
 * 신규 가입이 접수되면 관리자(profiles.is_admin = true) 계정에만 웹 푸시를 보내고, 누르면 가입 승인 영역으로 이동합니다.
 * 연대(크루) 귀속 신청의 최초 가입자 알림(notifyOwnerOfCrewApplication)과는 별도 경로입니다.
 * 구독이 없거나 발송이 실패해도 예외를 던지지 않고 서버 로그로 원인을 남깁니다.
 */
export async function notifyAdminsOfPendingSignup(input: PendingSignupPushInput) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:signupPending] 관리자 푸시를 건너뜁니다. user=${input.userId}`);
      return;
    }

    const { data: admins, error } = await admin
      .from("profiles")
      .select("id")
      .eq("is_admin", true)
      .neq("id", input.userId);
    if (error) {
      console.error(`[push:signupPending] 관리자 조회 실패 (${error.message}) user=${input.userId}`);
      return;
    }

    const adminIds = [...new Set((admins ?? []).map((row) => row.id).filter((id): id is string => Boolean(id)))];
    if (adminIds.length === 0) {
      console.error(`[push:signupPending] is_admin 관리자 계정이 없어 푸시를 보내지 못했습니다. user=${input.userId}`);
      return;
    }

    const payload = {
      title: "신규 가입 승인 요청",
      body: pendingSignupPushBody(input),
      url: "/admin#member-approvals",
      tag: `signup-pending-${input.userId}`,
    };

    await Promise.all(
      adminIds.map(async (adminId) => {
        try {
          const push = await sendPushToProfile(adminId, payload);
          const line = `[push:signupPending] user=${input.userId} admin=${adminId} mode=${push.mode} sent=${push.sentCount}`;
          if (push.mode === "sent") console.info(line);
          else if (push.mode === "no_subscription") {
            console.warn(`${line} — 관리자 기기에 푸시 구독이 없습니다. 관리자 화면 또는 내 정보에서 '이 기기에서 알림 받기'를 켜 주세요.`);
          } else console.error(line);
        } catch (err) {
          console.error(`[push:signupPending] 발송 실패 user=${input.userId} admin=${adminId}:`, err);
        }
      }),
    );
  } catch (error) {
    console.error(`[push:signupPending] 관리자 푸시 처리 실패 user=${input.userId}:`, error);
  }
}

export async function notifyAdminsOfMemberReport(input: {
  reportId: string;
  reporterId: string;
  companyName: string;
  businessNumber: string;
  reason: string;
}) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:memberReport] 관리자 푸시를 건너뜁니다. report=${input.reportId}`);
      return;
    }

    const { data: admins, error } = await admin
      .from("profiles")
      .select("id")
      .eq("is_admin", true)
      .neq("id", input.reporterId);
    if (error) {
      console.error(`[push:memberReport] 관리자 조회 실패 (${error.message}) report=${input.reportId}`);
      return;
    }

    const adminIds = [...new Set((admins ?? []).map((row) => row.id).filter((id): id is string => Boolean(id)))];
    if (adminIds.length === 0) {
      console.info(`[push:memberReport] 관리자 계정이 없습니다. report=${input.reportId}`);
      return;
    }

    const summary = input.reason.replace(/\s+/g, " ").trim().slice(0, 80);
    const payload = {
      title: "불량회원 신고 접수",
      body: `${input.companyName}\n${formatBusinessNumber(input.businessNumber)}\n${summary}`,
      url: `/admin/reports#report-${input.reportId}`,
      tag: `member-report-${input.reportId}`,
    };

    await Promise.all(
      adminIds.map(async (adminId) => {
        try {
          const push = await sendPushToProfile(adminId, payload);
          console.info(
            `[push:memberReport] report=${input.reportId} admin=${adminId} mode=${push.mode} sent=${push.sentCount}`,
          );
        } catch (err) {
          console.error(`[push:memberReport] 발송 실패 report=${input.reportId} admin=${adminId}:`, err);
        }
      }),
    );
  } catch (error) {
    console.error(`[push:memberReport] 관리자 푸시 처리 실패 report=${input.reportId}:`, error);
  }
}

/**
 * 일반 회원이 관리자에게 건의·제안·이용문의 쪽지를 보내면 관리자 프로필(is_admin = true) 전원에게 웹 푸시를 발송합니다.
 * 클릭 시 관리자 쪽지·건의 게시판(/admin/messages?id=...)으로 이동합니다.
 */
export async function notifyAdminsOfMemberMessage(input: {
  messageId: string;
  senderId: string;
  senderLabel: string;
  category: string;
  title: string;
  body: string;
}) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:adminMessage] 서비스 롤 키가 없어 관리자 쪽지 푸시를 건너뜁니다. msg=${input.messageId}`);
      return;
    }

    const { data: admins, error } = await admin
      .from("profiles")
      .select("id")
      .eq("is_admin", true)
      .neq("id", input.senderId);
    if (error) {
      console.error(`[push:adminMessage] 관리자 조회 실패 (${error.message}) msg=${input.messageId}`);
      return;
    }

    const adminIds = [...new Set((admins ?? []).map((row) => row.id).filter((id): id is string => Boolean(id)))];
    if (adminIds.length === 0) {
      console.info(`[push:adminMessage] 관리자 계정이 없습니다. msg=${input.messageId}`);
      return;
    }

    const cleanTitle = clip(input.title, 60);
    const cleanBody = clip(input.body, 70);
    const result = await sendPushToProfiles(
      adminIds,
      {
        title: `새 ${input.category} 접수 · ${clip(input.senderLabel, 30)}`,
        body: `${cleanTitle}\n${cleanBody}`,
        url: `/admin/messages?id=${input.messageId}`,
        tag: `admin-msg-in-${input.messageId}`,
      },
      {
        dedupeKey: `admin-msg-in:${input.messageId}`,
        logLabel: `adminMsgIn:${input.messageId}`,
      },
    );
    console.info(
      `[push:adminMessage] msg=${input.messageId} target=${result.targetCount} sent=${result.sentCount}`,
    );
  } catch (error) {
    console.error(`[push:adminMessage] 관리자 푸시 처리 실패 msg=${input.messageId}:`, error);
  }
}

/**
 * 관리자가 특정 회원에게 답장 또는 신규 안내 쪽지를 보내면 해당 회원에게만 1:1 웹 푸시를 발송합니다.
 * 클릭 시 내 정보의 관리자 쪽지함(/me/messages?id=...)으로 이동합니다.
 */
export async function notifyMemberOfAdminMessage(input: {
  messageId: string;
  memberProfileId: string;
  category: string;
  title: string;
  body: string;
  isReply: boolean;
}) {
  try {
    const cleanTitle = clip(input.title, 60);
    const cleanBody = clip(input.body, 70);
    const push = await sendPushToProfile(input.memberProfileId, {
      title: input.isReply ? "관리자 답변이 도착했습니다" : `관리자 쪽지 · ${input.category}`,
      body: `${cleanTitle}\n${cleanBody}`,
      url: `/me/messages?id=${input.messageId}`,
      tag: `admin-msg-out-${input.messageId}`,
    });
    console.info(
      `[push:memberAdminMsg] msg=${input.messageId} member=${input.memberProfileId} reply=${input.isReply} mode=${push.mode} sent=${push.sentCount}`,
    );
  } catch (error) {
    console.error(`[push:memberAdminMsg] 회원 푸시 발송 실패 msg=${input.messageId}:`, error);
  }
}

/**
 * 관리자가 승인 회원 전체에게 일괄 공지 쪽지를 보내면 수신 대상 승인 회원 전원에게 웹 푸시를 발송합니다.
 * 클릭 시 내 정보의 관리자 쪽지함(/me/messages)으로 이동합니다.
 */
export async function notifyApprovedMembersOfBroadcastMessage(input: {
  batchId: string;
  recipientIds: string[];
  category: string;
  title: string;
  body: string;
}) {
  try {
    if (input.recipientIds.length === 0) return;
    const cleanTitle = clip(input.title, 60);
    const cleanBody = clip(input.body, 70);
    const result = await sendPushToProfiles(
      input.recipientIds,
      {
        title: `관리자 전체 공지 · ${input.category}`,
        body: `${cleanTitle}\n${cleanBody}`,
        url: "/me/messages",
        tag: `admin-msg-broadcast-${input.batchId}`,
      },
      {
        dedupeKey: `admin-msg-broadcast:${input.batchId}`,
        logLabel: `adminMsgBroadcast:${input.batchId}`,
      },
    );
    console.info(
      `[push:adminBroadcastMsg] batch=${input.batchId} target=${result.targetCount} sent=${result.sentCount}`,
    );
  } catch (error) {
    console.error(`[push:adminBroadcastMsg] 전체 공지 푸시 발송 실패 batch=${input.batchId}:`, error);
  }
}

import { NextResponse } from "next/server";
import { isUrgentVisitAt, resolveJobRequestAtMs } from "@/lib/activity-schedule";
import { seoulLocalToKstIso } from "@/lib/kst";
import { findMatchingMembers } from "@/lib/matching";
import { isKnownRegion } from "@/lib/regions";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 앱 푸시 알림 수신 대상 인원 조회(참고용 · 발송 인원 설정 없음).
 * - 신규 의뢰: sido, sigungu + visitLocal(희망 방문 일시, KST) 또는 urgent=1(당일긴급 = 지금)
 * - 기존 의뢰 재알림: jobId (본인 의뢰의 지역·요청시각을 서버에서 사용)
 */
export async function GET(request: Request) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }
  if (session.profile.status !== "approved" || session.profile.suspended_at) {
    return NextResponse.json({ ok: false, message: "승인된 회원만 조회할 수 있습니다." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const jobId = searchParams.get("jobId")?.trim() ?? "";
  let sido = searchParams.get("sido")?.trim() ?? "";
  let sigungu = searchParams.get("sigungu")?.trim() ?? "";
  let requestAtMs = NaN;
  let excludeId = session.user.id;

  if (jobId) {
    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ ok: true, count: 0, regionCount: 0, skipped: true });
    }
    const { data: job } = await admin
      .from("jobs")
      .select("requester_id, sido, sigungu, visit_at, created_at")
      .eq("id", jobId)
      .maybeSingle();
    if (!job || job.requester_id !== session.user.id) {
      return NextResponse.json({ ok: false, message: "본인이 등록한 의뢰만 조회할 수 있습니다." }, { status: 403 });
    }
    sido = job.sido;
    sigungu = job.sigungu;
    excludeId = job.requester_id;
    requestAtMs = isUrgentVisitAt(job.visit_at)
      ? Date.now()
      : resolveJobRequestAtMs(job.visit_at, job.created_at);
  } else if (searchParams.get("urgent") === "1") {
    requestAtMs = Date.now();
  } else {
    const visitIso = seoulLocalToKstIso(searchParams.get("visitLocal") ?? "");
    requestAtMs = visitIso ? Date.parse(visitIso) : NaN;
  }

  if (!isKnownRegion(sido, sigungu)) {
    return NextResponse.json({ ok: false, message: "올바른 현장 지역을 선택해 주세요." }, { status: 400 });
  }
  if (!Number.isFinite(requestAtMs)) {
    return NextResponse.json({ ok: false, message: "희망 방문 일시를 먼저 선택해 주세요." }, { status: 400 });
  }

  const matched = await findMatchingMembers(sido, sigungu, excludeId, requestAtMs);
  return NextResponse.json({
    ok: true,
    count: matched.members.length,
    regionCount: matched.regionMatchedCount,
    skipped: matched.skipped,
  });
}

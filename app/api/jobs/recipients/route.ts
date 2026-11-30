import { NextResponse } from "next/server";
import { findMatchingMembers } from "@/lib/matching";
import { isKnownRegion } from "@/lib/regions";
import { getSessionContext } from "@/lib/session";

export async function GET(request: Request) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }
  if (session.profile.status !== "approved") {
    return NextResponse.json({ ok: false, message: "승인된 회원만 조회할 수 있습니다." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const sido = searchParams.get("sido")?.trim() ?? "";
  const sigungu = searchParams.get("sigungu")?.trim() ?? "";

  if (!isKnownRegion(sido, sigungu)) {
    return NextResponse.json({ ok: false, message: "올바른 현장 지역을 선택해 주세요." }, { status: 400 });
  }

  const matched = await findMatchingMembers(sido, sigungu, session.user.id);
  return NextResponse.json({
    ok: true,
    count: matched.members.length,
    skipped: matched.skipped,
    myPoints: session.profile.points,
  });
}

"use server";

import { revalidatePath } from "next/cache";
import {
  approveCrewMembership,
  listCrewForMember,
  listCrewForOwner,
  removeCrewMembership,
  searchRegisteredBusinesses,
} from "@/lib/crew-data";
import { CREW_LIABILITY_STATEMENT } from "@/lib/crew";
import { getSessionContext } from "@/lib/session";

export async function searchBusinessesForCrew(query: string) {
  return searchRegisteredBusinesses(query);
}

export async function approveCrewMember(crewId: string, agreed: boolean, statement: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.business_number) {
    return { ok: false as const, message: "최초 가입자만 연대 직원을 승인할 수 있습니다." };
  }
  if (session.profile.status !== "approved") {
    return { ok: false as const, message: "최초 가입자의 가입 승인이 완료된 뒤 연대 직원을 승인할 수 있습니다." };
  }
  if (!agreed || statement.trim() !== CREW_LIABILITY_STATEMENT) {
    return { ok: false as const, message: "연대책임에 동의해야 가입 승인을 진행할 수 있습니다." };
  }
  const result = await approveCrewMembership({
    crewId,
    ownerId: session.user.id,
    statement,
  });
  if (result.ok) {
    revalidatePath("/me");
    revalidatePath("/admin");
  }
  return result;
}

export async function releaseCrewMember(crewId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.business_number) {
    return { ok: false as const, message: "최초 가입자만 연대 직원을 해제할 수 있습니다." };
  }
  const result = await removeCrewMembership({ crewId, ownerId: session.user.id });
  if (result.ok) {
    revalidatePath("/me");
    revalidatePath("/admin");
  }
  return result;
}

export async function loadMyCrewDesk() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user) return { owned: [], mine: null };
  const [owned, mine] = await Promise.all([
    session.profile?.business_number ? listCrewForOwner(session.user.id) : Promise.resolve([]),
    listCrewForMember(session.user.id),
  ]);
  return { owned, mine };
}

export const CREW_LIABILITY_STATEMENT =
  "해당 가입자가 거래과정 중 불미스러운 상황이 발생할 경우 연대 책임을 지겠습니다.";

export type CrewStatus = "pending" | "approved" | "removed";

export type RegisteredBusinessHit = {
  ownerId: string;
  companyName: string;
  businessNumber: string;
};

export type CrewMemberRecord = {
  id: string;
  ownerProfileId: string;
  memberProfileId: string;
  businessNumber: string;
  companyName: string;
  memberName: string;
  jobTitle: string;
  status: CrewStatus;
  liabilityAgreed: boolean;
  liabilityAgreedAt: string | null;
};

export function crewStatusLabel(status: CrewStatus) {
  if (status === "approved") return "승인";
  if (status === "removed") return "해제";
  return "승인 대기";
}

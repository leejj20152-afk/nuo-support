"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveCrewMember, releaseCrewMember } from "@/app/actions/crew";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import { CREW_LIABILITY_STATEMENT, crewStatusLabel, type CrewMemberRecord } from "@/lib/crew";
import { formatBusinessNumber } from "@/lib/format";

export function CrewManager({
  owned,
  mine,
}: {
  owned: CrewMemberRecord[];
  mine: CrewMemberRecord | null;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useBodyScrollLock(Boolean(pendingId));

  if (owned.length === 0 && !mine) return null;

  function approve(crewId: string) {
    setError("");
    startTransition(async () => {
      const result = await approveCrewMember(crewId, agree, CREW_LIABILITY_STATEMENT);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPendingId(null);
      setAgree(false);
      router.refresh();
    });
  }

  function release(crewId: string) {
    setError("");
    startTransition(async () => {
      const result = await releaseCrewMember(crewId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <section
      id="crew-desk"
      className="scroll-mt-24 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
    >
      <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">연대 직원</h3>
      {mine ? (
        <p className="mt-3 text-sm leading-5 text-[#122033]">
          {mine.companyName} 연대 가입은 <span className="font-extrabold">{crewStatusLabel(mine.status)}</span> 상태입니다.
          {mine.liabilityAgreed ? " 최초 가입자가 연대책임에 동의했습니다." : ""}
        </p>
      ) : null}
      {owned.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {owned.map((member) => (
            <li key={member.id} className="rounded-xl border border-[#e8eef3] px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold text-[#092044]">
                    {member.memberName} · {member.jobTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-[#5c6d7e]">
                    {crewStatusLabel(member.status)} · {member.liabilityAgreed ? "연대책임 동의" : "동의 전"}
                  </p>
                </div>
                {member.status === "removed" ? null : (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => release(member.id)}
                    className="h-8 shrink-0 rounded-lg border border-[#dfe6ee] px-2.5 text-[11px] font-bold text-[#5c6d7e] disabled:opacity-50"
                  >
                    해제
                  </button>
                )}
              </div>
              {member.status === "pending" ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setError("");
                    setAgree(false);
                    setPendingId(member.id);
                  }}
                  className="mt-2 h-9 w-full rounded-lg bg-[#092044] text-xs font-extrabold text-white disabled:opacity-50"
                >
                  승인
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="mt-2 text-sm text-[#b42318]">{error}</p> : null}
      {owned.length > 0 ? (
        <p className="mt-3 text-[11px] leading-5 text-[#5c6d7e]">
          사업자번호 {formatBusinessNumber(owned[0].businessNumber)} 최초 가입자만 연대 직원을 승인하거나 해제할 수 있습니다.
        </p>
      ) : null}
      {pendingId ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[120] flex items-center justify-center px-4">
            <div
              aria-hidden="true"
              onClick={() => {
                if (!pending) setPendingId(null);
              }}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/75"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="연대책임 동의"
              className="pointer-events-auto relative z-10 w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl"
            >
            <h4 className="text-base font-extrabold text-[#092044]">연대책임 동의</h4>
            <p className="mt-3 rounded-xl bg-[#f8fafc] px-3 py-3 text-sm font-bold leading-6 text-[#092044]">
              {CREW_LIABILITY_STATEMENT}
            </p>
            <label className="mt-3 flex items-start gap-2 text-sm text-[#122033]">
              <input
                type="checkbox"
                checked={agree}
                onChange={(event) => setAgree(event.target.checked)}
                className="mt-1"
              />
              위 연대책임 내용에 동의합니다.
            </label>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => setPendingId(null)}
                className="h-11 rounded-xl border border-[#dfe6ee] text-sm font-bold text-[#5c6d7e]"
              >
                취소
              </button>
              <button
                type="button"
                disabled={pending || !agree}
                onClick={() => approve(pendingId)}
                className="h-11 rounded-xl bg-[#092044] text-sm font-bold text-white disabled:opacity-40"
              >
                동의 후 승인
              </button>
            </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}
    </section>
  );
}

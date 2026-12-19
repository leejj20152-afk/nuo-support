"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deleteDirectTradeBlacklistEntry,
  saveDirectTradeBlacklistEntry,
  searchDirectTradeBlacklistMemberAction,
} from "@/app/actions/direct-trade-blacklist";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import { ConfirmModal, Field, Notice, PrimaryButton, inputClass } from "@/components/ui";
import type {
  DirectTradeBlacklistItem,
  DirectTradeBlacklistMemberHit,
} from "@/lib/direct-trade-blacklist";
import { formatDateDot, formatPhone } from "@/lib/format";

type FormState = {
  id?: string;
  profileId: string | null;
  companyName: string;
  personName: string;
  region: string;
  phone: string;
  maskPhone: boolean;
  incidentDate: string;
  reason: string;
};

const EMPTY_FORM: FormState = {
  profileId: null,
  companyName: "",
  personName: "",
  region: "",
  phone: "",
  maskPhone: true,
  incidentDate: "",
  reason: "",
};

export function DirectTradeBlacklistModal({
  open,
  onClose,
  items,
  isAdmin,
  canView,
  isLoggedIn,
  schemaReady,
  loadError,
}: {
  open: boolean;
  onClose: () => void;
  items: DirectTradeBlacklistItem[];
  isAdmin: boolean;
  canView: boolean;
  isLoggedIn: boolean;
  schemaReady: boolean;
  loadError: string | null;
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [memberQuery, setMemberQuery] = useState("");
  const [memberHits, setMemberHits] = useState<DirectTradeBlacklistMemberHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DirectTradeBlacklistItem | null>(null);
  const [pendingSave, startSave] = useTransition();
  const [pendingDelete, startDelete] = useTransition();

  useBodyScrollLock(open);

  function resetTransientState() {
    setFormOpen(false);
    setForm(EMPTY_FORM);
    setMemberQuery("");
    setMemberHits([]);
    setFormError(null);
    setDeleteTarget(null);
  }

  function handleClose() {
    resetTransientState();
    onClose();
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (formOpen) {
        setFormOpen(false);
        return;
      }
      setFormOpen(false);
      setForm(EMPTY_FORM);
      setMemberQuery("");
      setMemberHits([]);
      setFormError(null);
      setDeleteTarget(null);
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, formOpen, onClose]);

  async function handleMemberSearch() {
    if (!isAdmin) return;
    const q = memberQuery.trim();
    if (!q) {
      setMemberHits([]);
      return;
    }
    setSearching(true);
    try {
      const result = await searchDirectTradeBlacklistMemberAction(q);
      setMemberHits(result.members);
      if (!result.ok && result.message) setFormError(result.message);
    } finally {
      setSearching(false);
    }
  }

  function applyMember(hit: DirectTradeBlacklistMemberHit) {
    setForm((prev) => ({
      ...prev,
      profileId: hit.id,
      companyName: hit.companyName || hit.label,
      personName: hit.personName,
      region: hit.region,
      phone: hit.phone,
    }));
    setMemberHits([]);
    setMemberQuery(hit.label);
  }

  function openCreateForm() {
    setForm(EMPTY_FORM);
    setMemberQuery("");
    setMemberHits([]);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditForm(item: DirectTradeBlacklistItem) {
    setForm({
      id: item.id,
      profileId: item.profileId,
      companyName: item.companyName,
      personName: item.personName,
      region: item.region,
      phone: item.phoneRaw ?? "",
      maskPhone: item.maskPhone,
      incidentDate: item.incidentDate ?? "",
      reason: item.reason,
    });
    setMemberQuery("");
    setMemberHits([]);
    setFormError(null);
    setFormOpen(true);
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAdmin || pendingSave) return;
    setFormError(null);
    startSave(async () => {
      const result = await saveDirectTradeBlacklistEntry({
        id: form.id,
        profileId: form.profileId,
        companyName: form.companyName,
        personName: form.personName,
        region: form.region,
        phone: form.phone,
        maskPhone: form.maskPhone,
        incidentDate: form.incidentDate,
        reason: form.reason,
      });
      if (!result.ok) {
        setFormError(result.message);
        return;
      }
      setFormOpen(false);
      router.refresh();
    });
  }

  function handleDelete() {
    if (!deleteTarget || pendingDelete) return;
    startDelete(async () => {
      const result = await deleteDirectTradeBlacklistEntry(deleteTarget.id);
      if (!result.ok) {
        setFormError(result.message);
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      router.refresh();
    });
  }

  if (!open) return null;

  return (
    <ModalPortal>
      <div className="pointer-events-auto fixed inset-0 z-[110] flex items-end justify-center sm:items-center sm:p-4">
        <div
          aria-hidden="true"
          onClick={handleClose}
          className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="direct-trade-blacklist-title"
          className="pointer-events-auto relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[#dfe6ee] bg-[#f8fafc] shadow-2xl sm:rounded-3xl"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e3eaf0] bg-white px-5 py-4">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold tracking-tight text-[#b42318]">
                직거래 안전 안내
              </p>
              <h2
                id="direct-trade-blacklist-title"
                className="mt-0.5 truncate text-base font-extrabold text-[#092044]"
              >
                거래주의 업체
              </h2>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="pointer-events-auto cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-1.5 text-xs font-bold text-[#5c6d7e] transition hover:text-[#092044]"
            >
              닫기
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] touch-pan-y [-webkit-overflow-scrolling:touch]">
            {!isLoggedIn ? (
              <Notice tone="warn">로그인한 승인 회원만 거래주의 업체 목록을 확인할 수 있습니다.</Notice>
            ) : !canView ? (
              <Notice tone="warn">승인된 회원만 거래주의 업체 목록을 확인할 수 있습니다.</Notice>
            ) : (
              <>
                {loadError ? <Notice tone="danger">{loadError}</Notice> : null}
                {!schemaReady ? (
                  <Notice tone="warn">
                    거래주의 업체 테이블이 아직 생성되지 않았습니다.
                    {isAdmin
                      ? " Supabase SQL Editor에서 supabase/migrate-direct-trade-safety.sql을 실행해 주세요."
                      : ""}
                  </Notice>
                ) : null}

                {isAdmin ? (
                  <button
                    type="button"
                    onClick={openCreateForm}
                    className="flex h-10 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163]"
                  >
                    + 업체 등록
                  </button>
                ) : null}

                {formOpen && isAdmin ? (
                  <form
                    onSubmit={handleSave}
                    className="space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-4"
                  >
                    {formError ? <Notice tone="danger">{formError}</Notice> : null}
                    <div>
                      <p className="mb-1.5 text-sm font-bold text-[#092044]">기존 가입 회원 검색/선택</p>
                      <div className="flex gap-1.5">
                        <input
                          type="search"
                          value={memberQuery}
                          onChange={(e) => setMemberQuery(e.target.value)}
                          placeholder="업체명·이름·전화번호"
                          className={inputClass}
                        />
                        <button
                          type="button"
                          onClick={() => void handleMemberSearch()}
                          disabled={searching}
                          className="h-12 shrink-0 rounded-xl border border-[#092044] px-3 text-xs font-extrabold text-[#092044] disabled:opacity-50"
                        >
                          {searching ? "검색중" : "검색"}
                        </button>
                      </div>
                      {memberHits.length > 0 ? (
                        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[#e3eaf0] bg-[#f8fafc] p-1.5">
                          {memberHits.map((hit) => (
                            <li key={hit.id}>
                              <button
                                type="button"
                                onClick={() => applyMember(hit)}
                                className="flex w-full flex-col rounded-lg px-2.5 py-2 text-left hover:bg-white"
                              >
                                <span className="text-sm font-extrabold text-[#092044]">{hit.label}</span>
                                <span className="text-[11px] text-[#5c6d7e]">
                                  {[hit.personName, hit.region, hit.phone ? formatPhone(hit.phone) : ""]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <p className="mt-1.5 text-[11px] leading-4 text-[#64748b]">
                        탈퇴·미가입 거래처는 검색 없이 아래 항목을 직접 입력할 수 있습니다.
                      </p>
                    </div>

                    <Field label="업체명">
                      <input
                        required
                        maxLength={80}
                        value={form.companyName}
                        onChange={(e) => setForm((prev) => ({ ...prev, companyName: e.target.value }))}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="대표자/이름">
                      <input
                        maxLength={40}
                        value={form.personName}
                        onChange={(e) => setForm((prev) => ({ ...prev, personName: e.target.value }))}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="지역">
                      <input
                        maxLength={80}
                        value={form.region}
                        onChange={(e) => setForm((prev) => ({ ...prev, region: e.target.value }))}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="연락처">
                      <input
                        value={form.phone}
                        onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                        className={inputClass}
                      />
                    </Field>
                    <label className="flex items-center gap-2 text-sm font-semibold text-[#092044]">
                      <input
                        type="checkbox"
                        checked={form.maskPhone}
                        onChange={(e) => setForm((prev) => ({ ...prev, maskPhone: e.target.checked }))}
                      />
                      연락처 가운데 자리 마스킹(예: 010-****-1234)
                    </label>
                    <Field label="사고 발생일 (선택)">
                      <input
                        type="date"
                        value={form.incidentDate}
                        onChange={(e) => setForm((prev) => ({ ...prev, incidentDate: e.target.value }))}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="사유/내용">
                      <textarea
                        required
                        rows={4}
                        maxLength={2000}
                        value={form.reason}
                        onChange={(e) => setForm((prev) => ({ ...prev, reason: e.target.value }))}
                        className="w-full resize-y rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-3 text-base leading-6 text-[#122033] outline-none focus:border-[#092044]"
                      />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setFormOpen(false)}
                        className="flex h-11 items-center justify-center rounded-xl border border-[#dfe6ee] text-sm font-bold text-[#5c6d7e]"
                      >
                        취소
                      </button>
                      <PrimaryButton type="submit" pending={pendingSave}>
                        {form.id ? "수정 저장" : "게시하기"}
                      </PrimaryButton>
                    </div>
                  </form>
                ) : null}

                {items.length === 0 ? (
                  <p className="rounded-2xl border border-[#e3eaf0] bg-white px-4 py-8 text-center text-sm font-semibold text-[#5c6d7e]">
                    현재 등록된 거래주의 업체가 없습니다.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {items.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-2xl border border-[#f1c4c0] bg-white p-4 shadow-[0_1px_5px_rgba(9,32,68,0.04)]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-[#092044]">
                              {item.companyName}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-[#5c6d7e]">
                              {[item.personName, item.region].filter(Boolean).join(" · ") || "지역 미기재"}
                            </p>
                          </div>
                          {isAdmin ? (
                            <div className="flex shrink-0 gap-1">
                              <button
                                type="button"
                                onClick={() => openEditForm(item)}
                                className="rounded-lg border border-[#092044]/25 px-2 py-1 text-[11px] font-extrabold text-[#092044]"
                              >
                                수정
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-2 py-1 text-[11px] font-bold text-[#b42318]"
                              >
                                해제
                              </button>
                            </div>
                          ) : null}
                        </div>
                        <dl className="mt-2 space-y-1 text-[12px] leading-5 text-[#334155]">
                          <div>
                            <dt className="inline font-semibold text-[#64748b]">연락처 </dt>
                            <dd className="inline">{item.phoneDisplay || "미기재"}</dd>
                          </div>
                          {item.incidentDate ? (
                            <div>
                              <dt className="inline font-semibold text-[#64748b]">사고 발생일 </dt>
                              <dd className="inline">{formatDateDot(item.incidentDate)}</dd>
                            </div>
                          ) : null}
                          <div>
                            <dt className="font-semibold text-[#64748b]">사유/내용</dt>
                            <dd className="mt-0.5 whitespace-pre-wrap break-keep">{item.reason}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold text-[#64748b]">등록일 </dt>
                            <dd className="inline">{formatDateDot(item.createdAt)}</dd>
                          </div>
                        </dl>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {deleteTarget ? (
        <ConfirmModal
          title="거래주의 업체 해제"
          body={`${deleteTarget.companyName} 항목을 목록에서 해제(삭제)하시겠습니까?`}
          confirmLabel="해제하기"
          cancelLabel="취소"
          danger
          pending={pendingDelete}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </ModalPortal>
  );
}

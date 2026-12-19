"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import {
  markAdminMessageAsRead,
  sendMemberAdminMessage,
} from "@/app/actions/admin-messages";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import { Field, Notice, PrimaryButton, inputClass } from "@/components/ui";
import {
  ADMIN_MESSAGE_BODY_MAX,
  ADMIN_MESSAGE_TITLE_MAX,
  adminMessageStatusLabel,
  isMemberMessageCategory,
  MEMBER_MESSAGE_CATEGORIES,
  resolveAdminMessageStatus,
  type AdminMessageItem,
  type MemberMessageCategory,
} from "@/lib/admin-messages";
import { formatDateTime } from "@/lib/format";

type DirectionFilter = "all" | "received" | "sent";

function compactDateTime(iso: string) {
  // formatDateTime 예: "2026-12-19 13:15" 또는 "2026. 12. 19. 13:15" -> 컴팩트 표기
  const formatted = formatDateTime(iso);
  return formatted.replace(/^\d{4}[.\-/]\s*/, "").trim();
}

export function MemberMessagesClient({
  initialMessages,
  schemaReady,
  loadError,
  initialOpenId,
  initialComposeOpen = false,
  initialComposeDraft = null,
}: {
  initialMessages: AdminMessageItem[];
  schemaReady: boolean;
  loadError: string | null;
  initialOpenId: string | null;
  initialComposeOpen?: boolean;
  initialComposeDraft?: {
    category: MemberMessageCategory;
    title: string;
    body: string;
  } | null;
}) {
  const router = useRouter();
  const categorySelectId = useId();
  const categorySelectRef = useRef<HTMLSelectElement | null>(null);

  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>("all");
  const initialMatched = useMemo(
    () =>
      initialOpenId
        ? initialMessages.find((m) => m.id === initialOpenId) ?? null
        : null,
    [initialMessages, initialOpenId],
  );
  const [optimisticReadMap, setOptimisticReadMap] = useState<Record<string, string>>(() => {
    if (initialMatched && initialMatched.senderRole === "admin" && !initialMatched.readAt) {
      return { [initialMatched.id]: new Date().toISOString() };
    }
    return {};
  });
  const [activeId, setActiveId] = useState<string | null>(() =>
    initialMatched ? initialMatched.id : null,
  );
  const [composeOpen, setComposeOpen] = useState(initialComposeOpen);
  const [replyParent, setReplyParent] = useState<AdminMessageItem | null>(null);
  const markedInitialRef = useRef(false);

  // 작성 폼 상태 (텍스트 전용)
  const [category, setCategory] = useState<MemberMessageCategory | "">(
    initialComposeDraft?.category ?? "",
  );
  const [title, setTitle] = useState(initialComposeDraft?.title ?? "");
  const [body, setBody] = useState(initialComposeDraft?.body ?? "");
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingSend, startSendTransition] = useTransition();

  useBodyScrollLock(Boolean(activeId) || composeOpen);

  useEffect(() => {
    if (!activeId && !composeOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (composeOpen) setComposeOpen(false);
        else setActiveId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeId, composeOpen]);

  const messages = useMemo(
    () =>
      initialMessages.map((m) =>
        optimisticReadMap[m.id] && !m.readAt
          ? { ...m, readAt: optimisticReadMap[m.id] }
          : m,
      ),
    [initialMessages, optimisticReadMap],
  );

  const messageById = useMemo(() => {
    const map = new Map<string, AdminMessageItem>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const activeMessage = activeId ? messageById.get(activeId) ?? null : null;
  const activeParent =
    activeMessage?.parentId ? messageById.get(activeMessage.parentId) ?? null : null;

  // URL 쿼리(id=...)로 바로 진입한 경우 수신 쪽지면 서버 read_at 자동 갱신
  useEffect(() => {
    if (markedInitialRef.current || !initialMatched) return;
    if (initialMatched.senderRole === "admin" && !initialMatched.readAt) {
      markedInitialRef.current = true;
      void markAdminMessageAsRead(initialMatched.id).then((res) => {
        if (res.ok && res.readAt) {
          setOptimisticReadMap((prev) => ({ ...prev, [initialMatched.id]: res.readAt! }));
        }
        router.refresh();
      });
    }
  }, [initialMatched, router]);

  const counts = useMemo(() => {
    let received = 0;
    let sent = 0;
    let unreadReceived = 0;
    for (const m of messages) {
      if (m.senderRole === "admin") {
        received += 1;
        if (!m.readAt) unreadReceived += 1;
      } else {
        sent += 1;
      }
    }
    return {
      all: messages.length,
      received,
      sent,
      unreadReceived,
    };
  }, [messages]);

  const filteredMessages = useMemo(() => {
    if (directionFilter === "received") {
      return messages.filter((m) => m.senderRole === "admin");
    }
    if (directionFilter === "sent") {
      return messages.filter((m) => m.senderRole === "member");
    }
    return messages;
  }, [messages, directionFilter]);

  function openNewCompose(parent?: AdminMessageItem | null) {
    setFormError(null);
    if (parent) {
      setReplyParent(parent);
      const nextCat: MemberMessageCategory = isMemberMessageCategory(parent.category)
        ? parent.category
        : "이용문의";
      setCategory(nextCat);
      const prefix = parent.title.startsWith("[추가문의]") ? "" : "[추가문의] ";
      setTitle(`${prefix}${parent.title}`.slice(0, ADMIN_MESSAGE_TITLE_MAX));
      setBody("");
    } else {
      setReplyParent(null);
      setCategory("");
      setTitle("");
      setBody("");
    }
    setComposeOpen(true);
  }

  function handleSelectRow(msg: AdminMessageItem) {
    setActiveId(msg.id);
    if (msg.senderRole === "admin" && !msg.readAt) {
      const nowIso = new Date().toISOString();
      setOptimisticReadMap((prev) => ({ ...prev, [msg.id]: nowIso }));
      void markAdminMessageAsRead(msg.id).then(() => {
        router.refresh();
      });
    }
  }

  function handleSubmitCompose(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingSend) return;
    setFormError(null);

    if (!isMemberMessageCategory(category)) {
      setFormError("분류를 선택해 주세요.");
      categorySelectRef.current?.focus();
      return;
    }

    startSendTransition(async () => {
      const res = await sendMemberAdminMessage({
        category,
        title,
        body,
        parentId: replyParent?.id ?? null,
      });

      if (!res.ok) {
        setFormError(res.message);
        return;
      }

      setComposeOpen(false);
      setReplyParent(null);
      setCategory("");
      setTitle("");
      setBody("");
      router.refresh();
    });
  }

  return (
    <div className="min-h-full bg-[#f8fafc] pb-24">
      {/* 상단 고정 헤더 */}
      <header className="sticky top-0 z-20 border-b border-[#e5ebf1] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/me"
              prefetch
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#d7e1e8] bg-white px-2.5 py-1.5 text-xs font-bold text-[#092044] active:bg-slate-50"
            >
              <span aria-hidden="true">‹</span> 내 정보
            </Link>
            <h1 className="truncate text-[15px] font-extrabold tracking-tight text-[#092044]">
              건의·제안 / 관리자 쪽지함
            </h1>
          </div>

          <button
            type="button"
            onClick={() => openNewCompose(null)}
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center rounded-xl bg-[#092044] px-3 text-xs font-extrabold whitespace-nowrap text-white shadow-xs transition hover:bg-[#123163] active:scale-[0.99]"
          >
            + 건의·제안 보내기
          </button>
        </div>
      </header>

      <div className="space-y-3 px-4 pt-3">
        {!schemaReady ? (
          <Notice tone="warn">
            관리자 쪽지 기능이 준비 중입니다. 잠시 후 다시 확인해 주세요.
          </Notice>
        ) : null}
        {loadError ? <Notice tone="danger">{loadError}</Notice> : null}

        {/* 안내 및 수신/발신 필터 바 */}
        <section className="rounded-2xl border border-[#e3eaf0] bg-white p-3.5 shadow-[0_1px_6px_rgba(9,32,68,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 text-xs font-medium text-[#5c6d7e]">
              관리자와 1:1 비공개 텍스트 쪽지함입니다.
              {counts.unreadReceived > 0 ? (
                <span className="ml-1.5 inline-flex items-center rounded-full bg-[#b42318] px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                  미확인 {counts.unreadReceived}건
                </span>
              ) : null}
            </p>

            <select
              aria-label="수신·발신 필터"
              value={directionFilter}
              onChange={(e) => setDirectionFilter(e.target.value as DirectionFilter)}
              className="h-8.5 shrink-0 cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-2.5 text-xs font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
            >
              <option value="all">전체 ({counts.all})</option>
              <option value="received">관리자 수신 ({counts.received})</option>
              <option value="sent">내 발송 ({counts.sent})</option>
            </select>
          </div>
        </section>

        {/* 한 줄 쪽지 목록 */}
        {filteredMessages.length === 0 ? (
          <section className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-10 text-center shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <p className="text-sm font-extrabold text-[#092044]">
              {directionFilter === "all"
                ? "주고받은 건의·제안 및 관리자 쪽지가 없습니다."
                : "선택한 조건의 쪽지가 없습니다."}
            </p>
            <p className="mt-1.5 break-keep text-xs leading-5 text-[#5c6d7e]">
              서비스 개선 건의, 제안사항, 이용 문의가 있으시면 상단의 &lsquo;+ 건의·제안 보내기&rsquo; 버튼으로 관리자에게 전달해 주세요.
            </p>
          </section>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <ul className="divide-y divide-[#eef2f6]">
              {filteredMessages.map((msg) => {
                const isFromAdmin = msg.senderRole === "admin";
                const status = resolveAdminMessageStatus(msg);
                const isUnreadIncoming = isFromAdmin && !msg.readAt;

                return (
                  <li key={msg.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectRow(msg)}
                      className={`flex w-full cursor-pointer items-center gap-1.5 px-3 py-3 text-left transition hover:bg-[#f8fafc] active:bg-slate-100 ${
                        isUnreadIncoming ? "bg-[#fdf8ed]/55" : ""
                      }`}
                    >
                      {/* 수신/발신 구분 및 상태 배지 */}
                      <span
                        className={`inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[10px] font-extrabold leading-none whitespace-nowrap ${
                          isFromAdmin
                            ? isUnreadIncoming
                              ? "border border-[#b42318]/30 bg-[#fef5f4] text-[#b42318]"
                              : "border border-[#092044]/20 bg-[#092044] text-[#f5d47a]"
                            : status === "replied"
                              ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
                              : status === "read"
                                ? "border border-slate-300 bg-slate-100 text-slate-600"
                                : "border border-[#c89516]/45 bg-[#fdf8ed] text-[#946c0a]"
                        }`}
                      >
                        {isFromAdmin
                          ? isUnreadIncoming
                            ? msg.broadcastBatchId
                              ? "공지·미확인"
                              : "관리자·미확인"
                            : msg.broadcastBatchId
                              ? "관리자 공지"
                              : "관리자 쪽지"
                          : adminMessageStatusLabel(status)}
                      </span>

                      {/* 분류 */}
                      <span className="inline-flex shrink-0 items-center rounded border border-[#dfe6ee] bg-[#f8fafc] px-1.5 py-0.5 text-[10px] font-bold leading-none whitespace-nowrap text-[#475569]">
                        {msg.category}
                      </span>

                      {/* 제목 (1줄 truncate) */}
                      <span
                        className={`min-w-0 flex-1 truncate text-xs ${
                          isUnreadIncoming
                            ? "font-extrabold text-[#092044]"
                            : "font-bold text-[#122033]"
                        }`}
                      >
                        {msg.title}
                      </span>

                      {/* 날짜/시간 */}
                      <span className="shrink-0 text-[10.5px] font-medium tabular-nums whitespace-nowrap text-[#64748b]">
                        {compactDateTime(msg.createdAt)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {/* 쪽지 상세 읽기 모달 (ModalPortal) */}
      {activeMessage ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
            <div
              aria-hidden="true"
              onClick={() => setActiveId(null)}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="member-msg-detail-title"
              className="pointer-events-auto relative z-10 flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[#dfe6ee] bg-[#f8fafc] shadow-2xl sm:rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-[#e3eaf0] bg-white px-5 py-4">
                <div className="min-w-0 pr-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[#092044] px-2 py-0.5 text-[10.5px] font-extrabold text-[#f5d47a]">
                      {activeMessage.senderRole === "admin"
                        ? activeMessage.broadcastBatchId
                          ? "관리자 전체 공지"
                          : "관리자 발송"
                        : "내가 보낸 쪽지"}
                    </span>
                    <span className="rounded-md border border-[#dfe6ee] bg-[#f8fafc] px-2 py-0.5 text-[10.5px] font-bold text-[#475569]">
                      {activeMessage.category}
                    </span>
                    <span className="text-[11px] font-medium text-[#64748b]">
                      {formatDateTime(activeMessage.createdAt)}
                    </span>
                  </div>
                  <h2
                    id="member-msg-detail-title"
                    className="mt-1.5 break-keep text-base font-extrabold leading-snug text-[#092044]"
                  >
                    {activeMessage.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  className="pointer-events-auto shrink-0 cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-1.5 text-xs font-bold text-[#5c6d7e] transition hover:text-[#092044] active:bg-slate-100"
                >
                  닫기
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-5 pb-[calc(2rem+env(safe-area-inset-bottom))] touch-pan-y [-webkit-overflow-scrolling:touch]">
                {activeParent ? (
                  <div className="rounded-xl border border-[#dfe6ee] bg-white p-3.5 text-xs">
                    <p className="font-extrabold text-[#64748b]">
                      이전 관련 쪽지 · {activeParent.category} ({formatDateTime(activeParent.createdAt)})
                    </p>
                    <p className="mt-1 font-bold text-[#092044]">{activeParent.title}</p>
                    <p className="mt-1 whitespace-pre-wrap break-keep leading-5 text-[#5c6d7e]">
                      {activeParent.body}
                    </p>
                  </div>
                ) : null}

                <div className="rounded-2xl border border-[#e3eaf0] bg-white p-4 text-sm leading-6 whitespace-pre-wrap break-keep text-[#122033]">
                  {activeMessage.body}
                </div>

                {activeMessage.senderRole === "member" ? (
                  <p className="text-xs font-medium text-[#5c6d7e]">
                    처리 상태:{" "}
                    <strong className="font-extrabold text-[#092044]">
                      {adminMessageStatusLabel(resolveAdminMessageStatus(activeMessage))}
                    </strong>
                    {activeMessage.repliedAt
                      ? ` (답변일시 ${formatDateTime(activeMessage.repliedAt)})`
                      : activeMessage.readAt
                        ? ` (관리자 확인 ${formatDateTime(activeMessage.readAt)})`
                        : " (관리자 확인 대기 중)"}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const target = activeMessage;
                      setActiveId(null);
                      openNewCompose(target);
                    }}
                    className="flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white transition hover:bg-[#123163] active:scale-[0.99]"
                  >
                    관리자에게 추가 문의·답장 보내기
                  </button>
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {/* + 건의·제안 보내기 모달 (ModalPortal, 텍스트 전용) */}
      {composeOpen ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[110] flex items-end justify-center sm:items-center sm:p-4">
            <div
              aria-hidden="true"
              onClick={() => {
                if (!pendingSend) setComposeOpen(false);
              }}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="member-msg-compose-title"
              className="pointer-events-auto relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[#dfe6ee] bg-[#f8fafc] shadow-2xl sm:rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-[#e3eaf0] bg-white px-5 py-4">
                <div>
                  <p className="text-[11px] font-extrabold tracking-tight text-[#c89516]">
                    NUO SUPPORT · 1:1 관리자 전달
                  </p>
                  <h2
                    id="member-msg-compose-title"
                    className="mt-0.5 text-base font-extrabold text-[#092044]"
                  >
                    {replyParent ? "관리자 쪽지에 추가 문의하기" : "건의·제안 보내기"}
                  </h2>
                </div>

                <button
                  type="button"
                  disabled={pendingSend}
                  onClick={() => setComposeOpen(false)}
                  className="pointer-events-auto cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-1.5 text-xs font-bold text-[#5c6d7e] transition hover:text-[#092044] disabled:opacity-50"
                >
                  닫기
                </button>
              </div>

              <form
                onSubmit={handleSubmitCompose}
                className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(3rem+env(safe-area-inset-bottom))] touch-pan-y [-webkit-overflow-scrolling:touch]"
              >
                {formError ? <Notice tone="danger">{formError}</Notice> : null}

                <div>
                  <label
                    htmlFor={categorySelectId}
                    className="mb-1.5 flex items-center gap-1 text-sm font-bold text-[#092044]"
                  >
                    <span>분류</span>
                    <span className="text-xs font-extrabold text-[#b42318]" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <select
                    id={categorySelectId}
                    ref={categorySelectRef}
                    required
                    value={category}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCategory(isMemberMessageCategory(val) ? val : "");
                    }}
                    className={`${inputClass} cursor-pointer ${
                      category === "" ? "text-[#64748b]" : "font-bold text-[#092044]"
                    }`}
                  >
                    <option value="">분류를 선택해 주세요</option>
                    {MEMBER_MESSAGE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <Field label={`제목 (최대 ${ADMIN_MESSAGE_TITLE_MAX}자)`}>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={ADMIN_MESSAGE_TITLE_MAX}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="제목을 입력해 주세요"
                    className={inputClass}
                  />
                </Field>

                <Field
                  label={`내용 (${body.length.toLocaleString("ko-KR")}/${ADMIN_MESSAGE_BODY_MAX.toLocaleString("ko-KR")}자)`}
                  hint="텍스트 전용 쪽지로 관리자에게만 비공개 전달됩니다."
                >
                  <textarea
                    required
                    rows={6}
                    minLength={2}
                    maxLength={ADMIN_MESSAGE_BODY_MAX}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="건의·제안 또는 이용 문의 내용을 작성해 주세요."
                    className="w-full resize-y rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-3 text-base leading-6 text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12"
                  />
                </Field>

                <PrimaryButton type="submit" pending={pendingSend}>
                  관리자에게 쪽지 보내기
                </PrimaryButton>
              </form>
            </div>
          </div>
        </ModalPortal>
      ) : null}
    </div>
  );
}

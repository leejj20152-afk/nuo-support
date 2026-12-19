"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import {
  markAdminMessageAsRead,
  sendAdminBroadcastMessage,
  sendAdminMessageToMember,
} from "@/app/actions/admin-messages";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import { ConfirmModal, Field, Modal, Notice, PrimaryButton, inputClass } from "@/components/ui";
import {
  ADMIN_MESSAGE_BODY_MAX,
  ADMIN_MESSAGE_CATEGORIES,
  ADMIN_MESSAGE_TITLE_MAX,
  adminMessageStatusLabel,
  isAdminMessageCategory,
  resolveAdminMessageStatus,
  type AdminMessageCategory,
  type AdminMessageItem,
  type AdminRecipientMember,
} from "@/lib/admin-messages";
import { formatBusinessNumber, formatDateTime } from "@/lib/format";

type DirectionFilter = "all" | "received" | "sent";
type StatusFilter = "all" | "unread" | "replied";
type ComposeTargetMode = "single" | "broadcast";

function compactDateTime(iso: string) {
  const formatted = formatDateTime(iso);
  return formatted.replace(/^\d{4}[.\-/]\s*/, "").trim();
}

export function AdminMessagesClient({
  initialMessages,
  recipients,
  schemaReady,
  loadError,
  initialOpenId,
  initialComposeOpen = false,
}: {
  initialMessages: AdminMessageItem[];
  recipients: AdminRecipientMember[];
  schemaReady: boolean;
  loadError: string | null;
  initialOpenId: string | null;
  initialComposeOpen?: boolean;
}) {
  const router = useRouter();
  const composeCategoryId = useId();
  const replyCategoryId = useId();

  // 게시판 상단 필터 상태
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchKeyword, setSearchKeyword] = useState("");

  const initialMatched = useMemo(
    () =>
      initialOpenId
        ? initialMessages.find((m) => m.id === initialOpenId) ?? null
        : null,
    [initialMessages, initialOpenId],
  );
  const markedInitialRef = useRef(false);

  // 열람/답변 낙관적 반영
  const [optimisticReadMap, setOptimisticReadMap] = useState<Record<string, string>>(() => {
    if (initialMatched && initialMatched.senderRole === "member" && !initialMatched.readAt) {
      return { [initialMatched.id]: new Date().toISOString() };
    }
    return {};
  });
  const [optimisticRepliedMap, setOptimisticRepliedMap] = useState<Record<string, string>>({});

  // 상세 모달 + 인라인 답장 상태
  const [activeId, setActiveId] = useState<string | null>(() =>
    initialMatched ? initialMatched.id : null,
  );
  const [replyCategory, setReplyCategory] = useState<AdminMessageCategory>(
    () => initialMatched?.category ?? "관리자안내",
  );
  const [replyTitle, setReplyTitle] = useState(() => {
    if (!initialMatched) return "";
    const prefix = initialMatched.title.startsWith("[답변]") ? "" : "[답변] ";
    return `${prefix}${initialMatched.title}`.slice(0, ADMIN_MESSAGE_TITLE_MAX);
  });
  const [replyBody, setReplyBody] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replySuccess, setReplySuccess] = useState<string | null>(null);
  const [pendingReply, startReplyTransition] = useTransition();

  // 신규 쪽지 발송 모달 상태 (특정 승인 회원 1명 개별 발송 / 승인 회원 전체 일괄 공지 발송)
  const [composeOpen, setComposeOpen] = useState(initialComposeOpen);
  const [targetMode, setTargetMode] = useState<ComposeTargetMode>("single");
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [composeCategory, setComposeCategory] = useState<AdminMessageCategory>("관리자안내");
  const [composeTitle, setComposeTitle] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeError, setComposeError] = useState<string | null>(null);
  const [broadcastConfirmOpen, setBroadcastConfirmOpen] = useState(false);
  const [resultNotice, setResultNotice] = useState<{ title: string; body: string } | null>(null);
  const [pendingCompose, startComposeTransition] = useTransition();

  useBodyScrollLock(
    Boolean(activeId) || composeOpen || broadcastConfirmOpen || Boolean(resultNotice),
  );

  useEffect(() => {
    if (!activeId && !composeOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (broadcastConfirmOpen) setBroadcastConfirmOpen(false);
        else if (composeOpen) setComposeOpen(false);
        else setActiveId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeId, composeOpen, broadcastConfirmOpen]);

  const messages = useMemo(
    () =>
      initialMessages.map((m) => ({
        ...m,
        readAt: m.readAt ?? optimisticReadMap[m.id] ?? null,
        repliedAt: m.repliedAt ?? optimisticRepliedMap[m.id] ?? null,
      })),
    [initialMessages, optimisticReadMap, optimisticRepliedMap],
  );

  const messageById = useMemo(() => {
    const map = new Map<string, AdminMessageItem>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const activeMessage = activeId ? messageById.get(activeId) ?? null : null;
  const activeParent =
    activeMessage?.parentId ? messageById.get(activeMessage.parentId) ?? null : null;
  const childReplies = useMemo(() => {
    if (!activeMessage) return [];
    return messages
      .filter((m) => m.parentId === activeMessage.id)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }, [messages, activeMessage]);

  function prepareReplyDefaults(target: AdminMessageItem) {
    setReplyError(null);
    setReplySuccess(null);
    setReplyCategory(target.category || "관리자안내");
    const prefix = target.title.startsWith("[답변]") ? "" : "[답변] ";
    setReplyTitle(`${prefix}${target.title}`.slice(0, ADMIN_MESSAGE_TITLE_MAX));
    setReplyBody("");
  }

  // URL 쿼리(id=...) 초기 진입 시 회원 발송 건이면 서버 read_at 자동 갱신
  useEffect(() => {
    if (markedInitialRef.current || !initialMatched) return;
    if (initialMatched.senderRole === "member" && !initialMatched.readAt) {
      markedInitialRef.current = true;
      void markAdminMessageAsRead(initialMatched.id).then((res) => {
        if (res.ok && res.readAt) {
          setOptimisticReadMap((prev) => ({ ...prev, [initialMatched.id]: res.readAt! }));
        }
        router.refresh();
      });
    }
  }, [initialMatched, router]);

  // 수신/발신 및 검색어 기준 1차 필터
  const baseFiltered = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return messages.filter((m) => {
      if (directionFilter === "received" && m.senderRole !== "member") return false;
      if (directionFilter === "sent" && m.senderRole !== "admin") return false;
      if (q) {
        const hay =
          `${m.memberLabel} ${m.memberCompanyName} ${m.memberContactName} ${m.category} ${m.title} ${m.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [messages, directionFilter, searchKeyword]);

  const statusCounts = useMemo(() => {
    let unread = 0;
    let replied = 0;
    for (const m of baseFiltered) {
      const st = resolveAdminMessageStatus(m);
      if (st === "unread") unread += 1;
      if (st === "replied") replied += 1;
    }
    return {
      all: baseFiltered.length,
      unread,
      replied,
    };
  }, [baseFiltered]);

  const directionCounts = useMemo(() => {
    let received = 0;
    let sent = 0;
    let unreadIncoming = 0;
    for (const m of messages) {
      if (m.senderRole === "member") {
        received += 1;
        if (!m.readAt) unreadIncoming += 1;
      } else {
        sent += 1;
      }
    }
    return {
      all: messages.length,
      received,
      sent,
      unreadIncoming,
    };
  }, [messages]);

  const visibleMessages = useMemo(() => {
    if (statusFilter === "all") return baseFiltered;
    return baseFiltered.filter((m) => {
      const st = resolveAdminMessageStatus(m);
      if (statusFilter === "unread") return st === "unread";
      if (statusFilter === "replied") return st === "replied";
      return true;
    });
  }, [baseFiltered, statusFilter]);

  // 신규 발송 모달의 승인 회원 실시간 검색
  const filteredRecipients = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return recipients.slice(0, 60);
    const qDigits = q.replace(/\D/g, "");
    return recipients
      .filter((r) => {
        if (r.companyName.toLowerCase().includes(q)) return true;
        if (r.contactName.toLowerCase().includes(q)) return true;
        if (r.label.toLowerCase().includes(q)) return true;
        if (qDigits && r.businessNumber && r.businessNumber.includes(qDigits)) return true;
        return false;
      })
      .slice(0, 60);
  }, [recipients, memberSearch]);

  const selectedRecipient = useMemo(
    () => recipients.find((r) => r.id === selectedMemberId) ?? null,
    [recipients, selectedMemberId],
  );

  function handleOpenDetail(msg: AdminMessageItem) {
    prepareReplyDefaults(msg);
    setActiveId(msg.id);
    if (msg.senderRole === "member" && !msg.readAt) {
      const nowIso = new Date().toISOString();
      setOptimisticReadMap((prev) => ({ ...prev, [msg.id]: nowIso }));
      void markAdminMessageAsRead(msg.id).then(() => {
        router.refresh();
      });
    }
  }

  function handleOpenNewCompose(mode: ComposeTargetMode = "single", prefillMemberId?: string) {
    setComposeError(null);
    setTargetMode(mode);
    setMemberSearch("");
    setSelectedMemberId(prefillMemberId ?? "");
    setComposeCategory(mode === "broadcast" ? "전체공지" : "관리자안내");
    setComposeTitle("");
    setComposeBody("");
    setComposeOpen(true);
  }

  function handleSwitchTargetMode(nextMode: ComposeTargetMode) {
    setTargetMode(nextMode);
    setComposeError(null);
    if (nextMode === "broadcast" && composeCategory === "관리자안내") {
      setComposeCategory("전체공지");
    } else if (nextMode === "single" && composeCategory === "전체공지") {
      setComposeCategory("관리자안내");
    }
  }

  function handleReplySubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeMessage || pendingReply) return;
    setReplyError(null);
    setReplySuccess(null);

    startReplyTransition(async () => {
      const res = await sendAdminMessageToMember({
        memberProfileId: activeMessage.memberProfileId,
        category: replyCategory,
        title: replyTitle,
        body: replyBody,
        parentId: activeMessage.id,
      });

      if (!res.ok) {
        setReplyError(res.message);
        return;
      }

      const nowIso = new Date().toISOString();
      if (activeMessage.senderRole === "member") {
        setOptimisticReadMap((prev) => ({ ...prev, [activeMessage.id]: nowIso }));
        setOptimisticRepliedMap((prev) => ({ ...prev, [activeMessage.id]: nowIso }));
      }
      setReplyBody("");
      setReplySuccess("회원에게 답장 쪽지와 푸시 알림을 발송했습니다.");
      router.refresh();
    });
  }

  function executeBroadcastSend() {
    setBroadcastConfirmOpen(false);
    startComposeTransition(async () => {
      const res = await sendAdminBroadcastMessage({
        category: composeCategory,
        title: composeTitle,
        body: composeBody,
      });

      if (!res.ok) {
        setComposeError(res.message);
        return;
      }

      setComposeOpen(false);
      setComposeTitle("");
      setComposeBody("");
      setResultNotice({
        title: "전체 공지 쪽지 발송 완료",
        body: `승인 회원 전체 ${res.sentCount}명에게 공지 쪽지와 웹 푸시 알림을 발송했습니다.`,
      });
      router.refresh();
    });
  }

  function handleComposeSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingCompose) return;
    setComposeError(null);

    if (targetMode === "broadcast") {
      if (recipients.length === 0) {
        setComposeError("현재 발송 가능한 승인 회원이 없습니다.");
        return;
      }
      setBroadcastConfirmOpen(true);
      return;
    }

    if (!selectedMemberId) {
      setComposeError("쪽지를 받을 승인 회원을 검색해 선택해 주세요.");
      return;
    }

    startComposeTransition(async () => {
      const res = await sendAdminMessageToMember({
        memberProfileId: selectedMemberId,
        category: composeCategory,
        title: composeTitle,
        body: composeBody,
      });

      if (!res.ok) {
        setComposeError(res.message);
        return;
      }

      setComposeOpen(false);
      setSelectedMemberId("");
      setComposeTitle("");
      setComposeBody("");
      router.refresh();
    });
  }

  const isActiveBroadcast = Boolean(activeMessage?.broadcastBatchId);

  return (
    <div>
      {/* 상단 고정 헤더 */}
      <header className="sticky top-0 z-20 border-b border-[#e5ebf1] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/admin/settings"
              prefetch
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#d7e1e8] bg-white px-2.5 py-1.5 text-xs font-bold text-[#092044] active:bg-slate-50"
            >
              <span aria-hidden="true">‹</span> 설정
            </Link>
            <h1 className="truncate text-[15px] font-extrabold tracking-tight text-[#092044]">
              관리자 쪽지·건의 게시판
            </h1>
            {directionCounts.unreadIncoming > 0 ? (
              <span className="shrink-0 rounded-full bg-[#b42318] px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                미확인 {directionCounts.unreadIncoming}
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => handleOpenNewCompose("single")}
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center rounded-xl bg-[#092044] px-3 text-xs font-extrabold whitespace-nowrap text-white shadow-xs transition hover:bg-[#123163] active:scale-[0.99]"
          >
            + 쪽지·전체공지 발송
          </button>
        </div>
      </header>

      <div className="space-y-3 px-4 pt-3">
        {!schemaReady ? (
          <Notice tone="warn">
            관리자 쪽지 테이블이 아직 생성되지 않았습니다. Supabase SQL Editor에서{" "}
            <code className="font-bold">supabase/migrate-admin-messages.sql</code>을 1회 실행해 주세요.
          </Notice>
        ) : null}
        {loadError ? <Notice tone="danger">{loadError}</Notice> : null}

        {/* 검색 및 셀렉트 필터 카드 (수신/발신 · 전체/미확인/답변완료) */}
        <section
          aria-label="관리자 쪽지 검색 및 필터"
          className="space-y-2 rounded-2xl border border-[#e3eaf0] bg-white p-3 shadow-[0_1px_6px_rgba(9,32,68,0.03)]"
        >
          <div className="flex items-center gap-1.5">
            <input
              type="search"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="업체명·담당자·제목 검색"
              aria-label="쪽지 검색어"
              className="h-9 min-w-0 flex-1 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 text-xs text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:bg-white"
            />
            {searchKeyword || directionFilter !== "all" || statusFilter !== "all" ? (
              <button
                type="button"
                onClick={() => {
                  setSearchKeyword("");
                  setDirectionFilter("all");
                  setStatusFilter("all");
                }}
                className="h-9 shrink-0 cursor-pointer rounded-xl border border-[#dfe6ee] bg-white px-2.5 text-[11px] font-bold text-[#5c6d7e] hover:text-[#092044]"
              >
                초기화
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="수신·발신 구분 필터"
              value={directionFilter}
              onChange={(e) => setDirectionFilter(e.target.value as DirectionFilter)}
              className="h-9 w-full cursor-pointer truncate rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-2.5 text-xs font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
            >
              <option value="all">수신·발신 전체 ({directionCounts.all})</option>
              <option value="received">수신 · 회원 건의 ({directionCounts.received})</option>
              <option value="sent">발신 · 관리자 발송 ({directionCounts.sent})</option>
            </select>

            <select
              aria-label="처리 상태 필터"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-9 w-full cursor-pointer truncate rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-2.5 text-xs font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
            >
              <option value="all">전체 상태 ({statusCounts.all})</option>
              <option value="unread">미확인 ({statusCounts.unread})</option>
              <option value="replied">답변완료 ({statusCounts.replied})</option>
            </select>
          </div>
        </section>

        {/* 컴팩트 1줄 게시판 목록: [상태] · [분류] · [업체명/이름] · [제목 1줄] · [일시] */}
        {visibleMessages.length === 0 ? (
          <section className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-10 text-center shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <p className="text-sm font-extrabold text-[#092044]">
              조건에 맞는 쪽지·건의 내역이 없습니다.
            </p>
            <p className="mt-1.5 text-xs leading-5 text-[#5c6d7e]">
              회원이 건의·제안을 보내거나 관리자가 개별·전체 공지 쪽지를 발송하면 이 게시판에 한 줄씩 기록됩니다.
            </p>
          </section>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <ul className="divide-y divide-[#eef2f6]">
              {visibleMessages.map((msg) => {
                const status = resolveAdminMessageStatus(msg);
                const isIncoming = msg.senderRole === "member";
                const isBroadcast = Boolean(msg.broadcastBatchId);
                const isUnreadIncoming = isIncoming && status === "unread";

                const badgeClass = isBroadcast
                  ? "border border-[#092044]/25 bg-[#092044] text-[#f5d47a]"
                  : status === "replied"
                    ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
                    : status === "read"
                      ? "border border-slate-300 bg-slate-100 text-slate-600"
                      : isIncoming
                        ? "border border-[#b42318]/30 bg-[#fef5f4] text-[#b42318]"
                        : "border border-[#c89516]/45 bg-[#fdf8ed] text-[#946c0a]";

                const badgeText = isBroadcast
                  ? `전체공지 ${msg.broadcastReadCount ?? 0}/${msg.broadcastRecipientCount ?? 1}`
                  : `${isIncoming ? "" : "발신·"}${adminMessageStatusLabel(status)}`;

                return (
                  <li key={msg.id}>
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(msg)}
                      className={`flex w-full cursor-pointer items-center gap-1.5 px-2.5 py-2.5 text-left transition hover:bg-[#f8fafc] active:bg-slate-100 ${
                        isUnreadIncoming ? "bg-[#fdf8ed]/60" : ""
                      }`}
                    >
                      {/* 1. 상태 배지 */}
                      <span
                        className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-extrabold leading-none whitespace-nowrap ${badgeClass}`}
                      >
                        {badgeText}
                      </span>

                      {/* 2. 분류 */}
                      <span className="inline-flex shrink-0 items-center rounded border border-[#dfe6ee] bg-[#f8fafc] px-1.5 py-0.5 text-[10px] font-bold leading-none whitespace-nowrap text-[#475569]">
                        {msg.category}
                      </span>

                      {/* 3. 회원 업체명/이름 */}
                      <span className="max-w-[84px] shrink-0 truncate text-[11px] font-extrabold text-[#092044] sm:max-w-[110px]">
                        {msg.memberLabel}
                      </span>

                      {/* 4. 제목 (1줄 truncate) */}
                      <span
                        className={`min-w-0 flex-1 truncate text-xs ${
                          isUnreadIncoming
                            ? "font-extrabold text-[#092044]"
                            : "font-semibold text-[#1e293b]"
                        }`}
                      >
                        {msg.title}
                      </span>

                      {/* 5. 날짜/시간 */}
                      <span className="shrink-0 text-[10px] font-medium tabular-nums whitespace-nowrap text-[#64748b]">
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

      {/* 상세 읽기 + 즉시 답장 모달 (ModalPortal) */}
      {activeMessage ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
            <div
              aria-hidden="true"
              onClick={() => {
                if (!pendingReply) setActiveId(null);
              }}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-msg-detail-title"
              className="pointer-events-auto relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[#dfe6ee] bg-[#f8fafc] shadow-2xl sm:rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-[#e3eaf0] bg-white px-5 py-4">
                <div className="min-w-0 pr-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[#092044] px-2 py-0.5 text-[10.5px] font-extrabold text-[#f5d47a]">
                      {isActiveBroadcast
                        ? "전체 공지 발송"
                        : activeMessage.senderRole === "member"
                          ? "회원 수신"
                          : "관리자 발신"}
                    </span>
                    <span className="rounded-md border border-[#dfe6ee] bg-[#f8fafc] px-2 py-0.5 text-[10.5px] font-bold text-[#475569]">
                      {activeMessage.category}
                    </span>
                    <span className="text-[11px] font-extrabold text-[#092044]">
                      {activeMessage.memberLabel}
                    </span>
                  </div>
                  <h2
                    id="admin-msg-detail-title"
                    className="mt-1.5 break-keep text-base font-extrabold leading-snug text-[#092044]"
                  >
                    {activeMessage.title}
                  </h2>
                  <p className="mt-0.5 text-[11px] font-medium text-[#64748b]">
                    발송일시 {formatDateTime(activeMessage.createdAt)}
                    {isActiveBroadcast
                      ? ` · 열람 ${activeMessage.broadcastReadCount ?? 0}/${activeMessage.broadcastRecipientCount ?? 1}명`
                      : activeMessage.readAt
                        ? ` · 열람 ${formatDateTime(activeMessage.readAt)}`
                        : " · 미열람"}
                    {activeMessage.repliedAt
                      ? ` · 답변완료 ${formatDateTime(activeMessage.repliedAt)}`
                      : ""}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={pendingReply}
                  onClick={() => setActiveId(null)}
                  className="pointer-events-auto shrink-0 cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-1.5 text-xs font-bold text-[#5c6d7e] transition hover:text-[#092044] disabled:opacity-50"
                >
                  닫기
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] touch-pan-y [-webkit-overflow-scrolling:touch]">
                {activeParent ? (
                  <div className="rounded-xl border border-[#dfe6ee] bg-white p-3 text-xs">
                    <p className="font-extrabold text-[#64748b]">
                      이전 연결 쪽지 · {activeParent.category} ({formatDateTime(activeParent.createdAt)})
                    </p>
                    <p className="mt-1 font-bold text-[#092044]">{activeParent.title}</p>
                    <p className="mt-1 whitespace-pre-wrap break-keep leading-5 text-[#5c6d7e]">
                      {activeParent.body}
                    </p>
                  </div>
                ) : null}

                {/* 쪽지 전문 */}
                <div className="rounded-2xl border border-[#e3eaf0] bg-white p-4 text-sm leading-6 whitespace-pre-wrap break-keep text-[#122033]">
                  {activeMessage.body}
                </div>

                {/* 기존 발송된 답장 내역 */}
                {childReplies.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-[#092044]">
                      연결된 답장 내역 ({childReplies.length}건)
                    </p>
                    {childReplies.map((rep) => (
                      <div
                        key={rep.id}
                        className="rounded-xl border border-[#bfe3dc] bg-[#f2fbf9] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-[#0f6b63]">
                            {rep.senderRole === "admin" ? "관리자 답장" : "회원 추가문의"} · {rep.title}
                          </span>
                          <span className="shrink-0 text-[10.5px] text-[#5c6d7e]">
                            {compactDateTime(rep.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap break-keep leading-5 text-[#122033]">
                          {rep.body}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* 개별 쪽지인 경우에만 해당 회원 1:1 즉시 답장 폼 노출 */}
                {isActiveBroadcast ? (
                  <div className="rounded-2xl border border-[#dfe6ee] bg-white p-4 text-xs leading-5 text-[#5c6d7e]">
                    승인 회원 전체({activeMessage.broadcastRecipientCount ?? 0}명)에게 일괄 발송된 공지 쪽지입니다. 현재{" "}
                    <strong className="font-extrabold text-[#092044]">
                      {activeMessage.broadcastReadCount ?? 0}명
                    </strong>
                    이 열람했습니다.
                  </div>
                ) : (
                  <form
                    onSubmit={handleReplySubmit}
                    className="space-y-3 rounded-2xl border border-[#c89516]/45 bg-white p-4"
                  >
                    <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                      {activeMessage.memberLabel} 님에게 답장 보내기
                    </p>

                    {replyError ? <Notice tone="danger">{replyError}</Notice> : null}
                    {replySuccess ? <Notice tone="ok">{replySuccess}</Notice> : null}

                    <div>
                      <label
                        htmlFor={replyCategoryId}
                        className="mb-1 block text-xs font-bold text-[#092044]"
                      >
                        분류
                      </label>
                      <select
                        id={replyCategoryId}
                        value={replyCategory}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (isAdminMessageCategory(val)) setReplyCategory(val);
                        }}
                        className="h-10 w-full cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 text-sm font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
                      >
                        {ADMIN_MESSAGE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-[#092044]">
                        답장 제목 (최대 {ADMIN_MESSAGE_TITLE_MAX}자)
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={ADMIN_MESSAGE_TITLE_MAX}
                        value={replyTitle}
                        onChange={(e) => setReplyTitle(e.target.value)}
                        placeholder="답장 제목 입력"
                        className="h-10 w-full rounded-xl border border-[#dfe6ee] bg-white px-3 text-sm text-[#122033] outline-none focus:border-[#092044]"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-[#092044]">
                        답장 내용 ({replyBody.length.toLocaleString("ko-KR")}/
                        {ADMIN_MESSAGE_BODY_MAX.toLocaleString("ko-KR")}자)
                      </label>
                      <textarea
                        required
                        rows={4}
                        minLength={2}
                        maxLength={ADMIN_MESSAGE_BODY_MAX}
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                        placeholder="회원에게 전달할 답변 내용을 입력해 주세요."
                        className="w-full resize-y rounded-xl border border-[#dfe6ee] bg-white px-3 py-2.5 text-sm leading-6 text-[#122033] outline-none focus:border-[#092044]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={pendingReply}
                      className="flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white transition hover:bg-[#123163] disabled:opacity-50"
                    >
                      {pendingReply ? "답장 발송 중..." : "답장 쪽지 전송"}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {/* + 쪽지·전체공지 발송 모달 (특정 승인 회원 1명 개별 발송 / 승인 회원 전체 일괄 공지 발송) */}
      {composeOpen ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[110] flex items-end justify-center sm:items-center sm:p-4">
            <div
              aria-hidden="true"
              onClick={() => {
                if (!pendingCompose) setComposeOpen(false);
              }}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-msg-compose-title"
              className="pointer-events-auto relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[#dfe6ee] bg-[#f8fafc] shadow-2xl sm:rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-[#e3eaf0] bg-white px-5 py-4">
                <div>
                  <p className="text-[11px] font-extrabold tracking-tight text-[#c89516]">
                    NUO SUPPORT · 관리자 쪽지 발송
                  </p>
                  <h2
                    id="admin-msg-compose-title"
                    className="mt-0.5 text-base font-extrabold text-[#092044]"
                  >
                    {targetMode === "broadcast"
                      ? "승인 회원 전체 공지 쪽지 발송"
                      : "특정 회원 개별 쪽지 발송"}
                  </h2>
                </div>

                <button
                  type="button"
                  disabled={pendingCompose}
                  onClick={() => setComposeOpen(false)}
                  className="pointer-events-auto cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-1.5 text-xs font-bold text-[#5c6d7e] transition hover:text-[#092044] disabled:opacity-50"
                >
                  닫기
                </button>
              </div>

              <form
                onSubmit={handleComposeSubmit}
                className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(3rem+env(safe-area-inset-bottom))] touch-pan-y [-webkit-overflow-scrolling:touch]"
              >
                {composeError ? <Notice tone="danger">{composeError}</Notice> : null}

                {/* 0. 발송 대상 모드 선택 (개별 회원 1명 / 승인 회원 전체 공지) */}
                <div>
                  <span className="mb-1.5 block text-sm font-bold text-[#092044]">
                    발송 대상 선택
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#dfe6ee] bg-white p-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchTargetMode("single")}
                      className={`flex h-10 cursor-pointer items-center justify-center rounded-lg text-xs font-extrabold transition ${
                        targetMode === "single"
                          ? "bg-[#092044] text-white shadow-xs"
                          : "text-[#5c6d7e] hover:text-[#092044]"
                      }`}
                    >
                      특정 회원 1명 개별 발송
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchTargetMode("broadcast")}
                      className={`flex h-10 cursor-pointer items-center justify-center rounded-lg text-xs font-extrabold transition ${
                        targetMode === "broadcast"
                          ? "bg-[#c89516] text-white shadow-xs"
                          : "text-[#5c6d7e] hover:text-[#092044]"
                      }`}
                    >
                      승인 회원 전체 공지 ({recipients.length}명)
                    </button>
                  </div>
                </div>

                {/* 1. 수신 대상 설정 */}
                {targetMode === "broadcast" ? (
                  <div className="rounded-2xl border border-[#c89516]/50 bg-[#fdf8ed] p-3.5 text-xs leading-5 text-[#7a5608]">
                    <p className="font-extrabold text-[#092044]">
                      수신 대상: 승인 완료 일반 회원 전체 ({recipients.length}명)
                    </p>
                    <p className="mt-1 break-keep">
                      각 회원의 &lsquo;내 정보 → 관리자 쪽지함&rsquo;으로 공지 쪽지가 일괄 발송되며, 알림을 허용한 모든 승인 회원 기기로 웹 푸시가 전달됩니다.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <span className="block text-sm font-bold text-[#092044]">
                      수신 회원 검색·선택 <span className="text-xs text-[#b42318]">*</span>
                    </span>

                    {selectedRecipient ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#092044] bg-[#fdf8ed] px-3.5 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-extrabold text-[#092044]">
                            {selectedRecipient.label}
                          </p>
                          {selectedRecipient.businessNumber ? (
                            <p className="text-[11px] text-[#7a5608]">
                              사업자번호 {formatBusinessNumber(selectedRecipient.businessNumber)}
                            </p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedMemberId("")}
                          className="shrink-0 cursor-pointer rounded-lg border border-[#c89516]/50 bg-white px-2.5 py-1 text-xs font-bold text-[#092044]"
                        >
                          변경
                        </button>
                      </div>
                    ) : (
                      <>
                        <input
                          type="search"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="업체명·담당자 이름·사업자번호 검색"
                          aria-label="수신 회원 검색"
                          className={inputClass}
                        />

                        <div className="max-h-40 overflow-y-auto divide-y divide-[#eef2f6] rounded-xl border border-[#dfe6ee] bg-white">
                          {filteredRecipients.length === 0 ? (
                            <p className="px-3.5 py-3 text-xs text-[#64748b]">
                              검색 조건에 맞는 승인 회원이 없습니다.
                            </p>
                          ) : (
                            filteredRecipients.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => setSelectedMemberId(r.id)}
                                className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition hover:bg-[#f8fafc] active:bg-slate-100"
                              >
                                <span className="truncate font-extrabold text-[#092044]">
                                  {r.label}
                                </span>
                                {r.businessNumber ? (
                                  <span className="shrink-0 text-[11px] tabular-nums text-[#64748b]">
                                    {formatBusinessNumber(r.businessNumber)}
                                  </span>
                                ) : null}
                              </button>
                            ))
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* 2. 분류 */}
                <div>
                  <label
                    htmlFor={composeCategoryId}
                    className="mb-1.5 block text-sm font-bold text-[#092044]"
                  >
                    분류
                  </label>
                  <select
                    id={composeCategoryId}
                    required
                    value={composeCategory}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (isAdminMessageCategory(val)) setComposeCategory(val);
                    }}
                    className={`${inputClass} cursor-pointer font-bold text-[#092044]`}
                  >
                    {ADMIN_MESSAGE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 3. 제목 */}
                <Field label={`제목 (최대 ${ADMIN_MESSAGE_TITLE_MAX}자)`}>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={ADMIN_MESSAGE_TITLE_MAX}
                    value={composeTitle}
                    onChange={(e) => setComposeTitle(e.target.value)}
                    placeholder={
                      targetMode === "broadcast"
                        ? "전체 공지 제목을 입력해 주세요"
                        : "제목을 입력해 주세요"
                    }
                    className={inputClass}
                  />
                </Field>

                {/* 4. 본문 */}
                <Field
                  label={`내용 (${composeBody.length.toLocaleString("ko-KR")}/${ADMIN_MESSAGE_BODY_MAX.toLocaleString("ko-KR")}자)`}
                  hint={
                    targetMode === "broadcast"
                      ? `승인 완료 일반 회원 전체(${recipients.length}명)에게 일괄 발송되며 웹 푸시 알림이 함께 전달됩니다.`
                      : "선택한 회원 1명에게만 비공개 쪽지로 전달되며 웹 푸시 알림이 발송됩니다."
                  }
                >
                  <textarea
                    required
                    rows={5}
                    minLength={2}
                    maxLength={ADMIN_MESSAGE_BODY_MAX}
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    placeholder="안내 또는 전달할 내용을 입력해 주세요."
                    className="w-full resize-y rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-3 text-base leading-6 text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12"
                  />
                </Field>

                <PrimaryButton type="submit" pending={pendingCompose}>
                  {targetMode === "broadcast"
                    ? `승인 회원 전체(${recipients.length}명)에게 공지 발송`
                    : "선택한 회원에게 쪽지 발송"}
                </PrimaryButton>
              </form>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {/* 전체 공지 발송 최종 확인 모달 */}
      {broadcastConfirmOpen ? (
        <ConfirmModal
          title="승인 회원 전체 공지 쪽지 발송"
          body={`현재 승인 완료된 일반 회원 전체(${recipients.length}명)에게 '${composeTitle.trim()}' 공지 쪽지와 웹 푸시 알림을 일괄 발송하시겠습니까?`}
          confirmLabel={`${recipients.length}명 일괄 발송`}
          cancelLabel="취소"
          pending={pendingCompose}
          onConfirm={executeBroadcastSend}
          onCancel={() => setBroadcastConfirmOpen(false)}
        />
      ) : null}

      {resultNotice ? (
        <Modal
          title={resultNotice.title}
          body={resultNotice.body}
          actionLabel="확인"
          onClose={() => setResultNotice(null)}
        />
      ) : null}
    </div>
  );
}

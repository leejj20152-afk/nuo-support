"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deletePosNews, movePosNews, savePosNews, setPosNewsActive } from "@/app/actions/pos-news";
import { Notice, inputClass } from "@/components/ui";
import type { PosNewsItem } from "@/lib/pos-news";

type Draft = {
  id: string | null;
  title: string;
  tag: string;
  linkUrl: string;
  active: boolean;
  sortOrder: string;
};

const emptyDraft: Draft = {
  id: null,
  title: "",
  tag: "",
  linkUrl: "",
  active: true,
  sortOrder: "",
};

export function PosNewsManager({ items }: { items: PosNewsItem[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"ok" | "danger">("ok");
  const [pending, startTransition] = useTransition();

  function report(result: { ok: boolean; message: string }, resetDraft = false) {
    setTone(result.ok ? "ok" : "danger");
    setMessage(result.message);
    if (result.ok) {
      if (resetDraft) setDraft(emptyDraft);
      router.refresh();
    }
  }

  return (
    <div className="space-y-4">
      <form
        className="space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
        onSubmit={(event) => {
          event.preventDefault();
          setMessage("");
          const sortOrder = draft.sortOrder.trim() === "" ? undefined : Number(draft.sortOrder);
          startTransition(async () => {
            const result = await savePosNews({
              id: draft.id ?? undefined,
              title: draft.title,
              tag: draft.tag,
              linkUrl: draft.linkUrl,
              active: draft.active,
              sortOrder,
            });
            report(result, true);
          });
        }}
      >
        <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          {draft.id ? "소식 수정" : "소식 등록"}
        </p>
        <label className="block text-xs font-bold text-[#092044]">
          제목 (필수)
          <input
            value={draft.title}
            onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
            maxLength={80}
            required
            placeholder="한 줄로 보일 소식 제목"
            className={`${inputClass} mt-1.5`}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs font-bold text-[#5c6d7e]">
            태그 (선택)
            <input
              value={draft.tag}
              onChange={(event) => setDraft((current) => ({ ...current, tag: event.target.value }))}
              maxLength={20}
              placeholder="뉴스, 이슈"
              className={`${inputClass} mt-1.5`}
            />
          </label>
          <label className="block text-xs font-bold text-[#5c6d7e]">
            표시 순서 (선택)
            <input
              value={draft.sortOrder}
              onChange={(event) => setDraft((current) => ({ ...current, sortOrder: event.target.value }))}
              inputMode="numeric"
              placeholder="비우면 맨 뒤"
              className={`${inputClass} mt-1.5`}
            />
          </label>
        </div>
        <label className="block text-xs font-bold text-[#5c6d7e]">
          연결 링크 (선택)
          <input
            value={draft.linkUrl}
            onChange={(event) => setDraft((current) => ({ ...current, linkUrl: event.target.value }))}
            inputMode="url"
            placeholder="https://"
            className={`${inputClass} mt-1.5`}
          />
        </label>
        <label className="flex items-center gap-2 text-sm font-bold text-[#092044]">
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(event) => setDraft((current) => ({ ...current, active: event.target.checked }))}
            className="h-4 w-4 accent-[#092044]"
          />
          홈에 노출
        </label>
        <div className={draft.id ? "grid grid-cols-2 gap-2" : ""}>
          {draft.id ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setDraft(emptyDraft);
                setMessage("");
              }}
              className="h-11 rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#092044] disabled:opacity-50"
            >
              취소
            </button>
          ) : null}
          <button
            type="submit"
            disabled={pending}
            className="h-11 w-full rounded-xl bg-[#092044] text-sm font-bold text-white disabled:opacity-50"
          >
            {pending ? "저장 중..." : draft.id ? "수정 저장" : "소식 등록"}
          </button>
        </div>
      </form>

      {message ? <Notice tone={tone === "ok" ? "ok" : "danger"}>{message}</Notice> : null}

      {items.length === 0 ? <Notice>등록된 POS 소식이 없습니다. 위에서 제목을 입력해 추가해 주세요.</Notice> : null}

      <div className="space-y-2">
        {items.map((item, index) => (
          <article key={item.id} className="rounded-2xl border border-[#e3eaf0] bg-white p-3.5 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.tag ? (
                    <span className="rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[10px] font-extrabold text-[#7a5608]">
                      {item.tag}
                    </span>
                  ) : null}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      item.active
                        ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
                        : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]"
                    }`}
                  >
                    {item.active ? "노출" : "숨김"}
                  </span>
                  <span className="text-[10px] font-semibold text-[#8aa0b4]">순서 {item.sortOrder}</span>
                </div>
                <h2 className="mt-1.5 truncate text-sm font-extrabold text-[#092044]">{item.title}</h2>
                {item.linkUrl ? <p className="mt-1 truncate text-[11px] text-[#5c6d7e]">{item.linkUrl}</p> : null}
              </div>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              <button
                type="button"
                disabled={pending || index === 0}
                onClick={() => {
                  setMessage("");
                  startTransition(async () => report(await movePosNews(item.id, "up")));
                }}
                className="h-9 rounded-lg border border-[#dfe6ee] bg-white text-[11px] font-bold text-[#092044] disabled:opacity-40"
              >
                위로
              </button>
              <button
                type="button"
                disabled={pending || index === items.length - 1}
                onClick={() => {
                  setMessage("");
                  startTransition(async () => report(await movePosNews(item.id, "down")));
                }}
                className="h-9 rounded-lg border border-[#dfe6ee] bg-white text-[11px] font-bold text-[#092044] disabled:opacity-40"
              >
                아래로
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setMessage("");
                  startTransition(async () => report(await setPosNewsActive(item.id, !item.active)));
                }}
                className="h-9 rounded-lg border border-[#dfe6ee] bg-white text-[11px] font-bold text-[#092044] disabled:opacity-40"
              >
                {item.active ? "숨김" : "노출"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setDraft({
                    id: item.id,
                    title: item.title,
                    tag: item.tag ?? "",
                    linkUrl: item.linkUrl ?? "",
                    active: item.active,
                    sortOrder: String(item.sortOrder),
                  });
                  setMessage("");
                }}
                className="h-9 rounded-lg bg-[#092044] text-[11px] font-bold text-white disabled:opacity-40"
              >
                수정
              </button>
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!window.confirm("이 POS 소식을 삭제할까요?")) return;
                setMessage("");
                startTransition(async () => report(await deletePosNews(item.id)));
              }}
              className="mt-1.5 h-8 w-full rounded-lg text-[11px] font-bold text-[#b42318] disabled:opacity-40"
            >
              삭제
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}

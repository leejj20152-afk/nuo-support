"use client";

import { useEffect, useState } from "react";
import { POS_NEWS_ROLL_MS, POS_NEWS_VISIBLE_ROWS, type PosNewsTickerItem } from "@/lib/pos-news";

const ROW_HEIGHT = 34;
const SLIDE_MS = 650;

export function PosNewsTicker({ items }: { items: PosNewsTickerItem[] }) {
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);
  const count = items.length;
  const visible = Math.min(POS_NEWS_VISIBLE_ROWS, count);
  const rolling = count > 1;

  useEffect(() => {
    if (!rolling || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setAnimate(true);
      setIndex((current) => current + 1);
    }, POS_NEWS_ROLL_MS);
    return () => window.clearInterval(timer);
  }, [paused, rolling]);

  useEffect(() => {
    if (!rolling || index < count) return;
    const timeout = window.setTimeout(() => {
      setAnimate(false);
      setIndex(0);
    }, SLIDE_MS);
    return () => window.clearTimeout(timeout);
  }, [count, index, rolling]);

  if (count === 0) return null;

  const track = rolling ? [...items, ...items.slice(0, visible)] : items;

  return (
    <section
      aria-label="POS 소식"
      className="overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <div className="flex items-center justify-between border-b border-[#e8eef3] px-3 py-1.5">
        <p className="border-l-2 border-[#c89516] pl-2 text-[11px] font-extrabold tracking-tight text-[#092044]">
          POS 소식
        </p>
        <p className="text-[10px] font-semibold text-[#8aa0b4]">뉴스 · 이슈</p>
      </div>
      <div className="overflow-hidden" style={{ height: visible * ROW_HEIGHT }}>
        <div
          style={{
            transform: `translateY(-${index * ROW_HEIGHT}px)`,
            transition: animate && rolling ? `transform ${SLIDE_MS}ms ease` : "none",
          }}
        >
          {track.map((item, rowIndex) => (
            <NewsRow
              key={`${item.id}-${rowIndex}`}
              item={item}
              focusable={!rolling || (rowIndex >= index && rowIndex < index + visible)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function NewsRow({ item, focusable }: { item: PosNewsTickerItem; focusable: boolean }) {
  const className =
    "flex h-[34px] items-center gap-2 border-b border-[#eef3f7] px-3 last:border-b-0 hover:bg-[#f8fafc]";
  const body = (
    <>
      {item.tag ? (
        <span className="max-w-[4.5rem] shrink-0 truncate rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-[#7a5608]">
          {item.tag}
        </span>
      ) : (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#c89516]" aria-hidden="true" />
      )}
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-none text-[#092044]">{item.title}</span>
    </>
  );

  if (!item.linkUrl) {
    return <div className={className}>{body}</div>;
  }

  return (
    <a
      href={item.linkUrl}
      target="_blank"
      rel="noopener noreferrer"
      tabIndex={focusable ? 0 : -1}
      className={className}
    >
      {body}
    </a>
  );
}

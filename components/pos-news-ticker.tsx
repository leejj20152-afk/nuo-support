"use client";

import { useEffect, useState } from "react";
import { POS_NEWS_CYCLE_SIZE, POS_NEWS_ROLL_MS, type PosNewsTickerItem } from "@/lib/pos-news";

const ROW_HEIGHT = 36;
const SLIDE_MS = 650;

export function PosNewsTicker({ items }: { items: PosNewsTickerItem[] }) {
  const cycle = items.slice(0, POS_NEWS_CYCLE_SIZE);
  const count = cycle.length;
  const [cursor, setCursor] = useState(0);
  const [offset, setOffset] = useState(1);
  const [animate, setAnimate] = useState(false);
  const [paused, setPaused] = useState(false);
  const rolling = count > 1;
  const safeCursor = count === 0 ? 0 : cursor % count;

  useEffect(() => {
    if (!rolling || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setAnimate(true);
      setOffset(0);
    }, POS_NEWS_ROLL_MS);
    return () => window.clearInterval(timer);
  }, [paused, rolling]);

  useEffect(() => {
    if (!rolling || offset !== 0) return;
    const timeout = window.setTimeout(() => {
      setAnimate(false);
      setCursor((current) => (current + 1) % count);
      setOffset(1);
    }, SLIDE_MS);
    return () => window.clearTimeout(timeout);
  }, [count, offset, rolling]);

  if (count === 0) return null;

  const current = cycle[safeCursor];
  const incoming = cycle[(safeCursor + 1) % count];
  const track = rolling ? [incoming, current] : [current];

  return (
    <section
      aria-label="POS 소식"
      className="flex h-10 items-center gap-2 overflow-hidden rounded-xl border border-[#e3eaf0] bg-white px-3 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <p className="shrink-0 border-l-2 border-[#c89516] pl-2 text-[11px] font-extrabold tracking-tight text-[#092044]">
        POS 소식
      </p>
      <div className="min-w-0 flex-1 overflow-hidden" style={{ height: ROW_HEIGHT }}>
        <div
          style={{
            transform: rolling ? `translateY(-${offset * ROW_HEIGHT}px)` : undefined,
            transition: animate && rolling ? `transform ${SLIDE_MS}ms ease` : "none",
          }}
        >
          {track.map((item, rowIndex) => (
            <NewsRow key={`${item.id}-${rowIndex}`} item={item} focusable={!rolling || rowIndex === offset} />
          ))}
        </div>
      </div>
    </section>
  );
}

function NewsRow({ item, focusable }: { item: PosNewsTickerItem; focusable: boolean }) {
  const className = "flex h-9 items-center gap-2";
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

  if (!item.linkUrl) return <div className={className}>{body}</div>;

  return (
    <a href={item.linkUrl} target="_blank" rel="noopener noreferrer" tabIndex={focusable ? 0 : -1} className={className}>
      {body}
    </a>
  );
}

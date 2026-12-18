"use client";

import { useMemo, useState } from "react";
import { NavIcon, type IconName } from "@/components/app-shell";
import { StatusPill } from "@/components/ui";
import { formatWon, shortSido } from "@/lib/format";
import { SIDO_ORDER } from "@/lib/regions";
import { DemoAlert, DemoSelect, DemoSend, type DemoConfirm } from "@/app/intro/intro-flow";

/* ──────────────────────────────────────────────────────────────
 * 홍보용 예시 데이터입니다. 실제 업체·의뢰와 무관한 가상 정보이며 실시간 데이터가 아닙니다.
 * ────────────────────────────────────────────────────────────── */

type DemoStatus = "open" | "matched" | "completed";
type DemoScope = "region" | "requested" | "worked";

type DemoJob = {
  id: string;
  company: string;
  sido: string;
  sigungu: string;
  description: string;
  workType: "A/S" | "설치" | "수거" | "기타작업";
  status: DemoStatus;
  fee: number;
  date: string;
  scopes: DemoScope[];
  applicants?: number;
  worker?: string;
};

const DEMO_JOBS: DemoJob[] = [
  {
    id: "d1",
    company: "예시 한식당",
    sido: "서울특별시",
    sigungu: "마포구",
    description: "POS 단말기 부팅 불량 현장 점검 및 교체",
    workType: "A/S",
    status: "open",
    fee: 60000,
    date: "오늘",
    scopes: ["region", "requested"],
    applicants: 2,
  },
  {
    id: "d2",
    company: "예시 분식점",
    sido: "경기도",
    sigungu: "수원시 영통구",
    description: "키오스크 2대 신규 설치 및 결제 단말 연동",
    workType: "설치",
    status: "open",
    fee: 150000,
    date: "오늘",
    scopes: ["region"],
  },
  {
    id: "d3",
    company: "예시 카페",
    sido: "부산광역시",
    sigungu: "금정구",
    description: "테이블오더 태블릿 6대 설치 및 POS 연동 테스트",
    workType: "설치",
    status: "matched",
    fee: 280000,
    date: "어제",
    scopes: ["region", "worked"],
    worker: "예시 시스템",
  },
  {
    id: "d4",
    company: "예시 치킨",
    sido: "인천광역시",
    sigungu: "연수구",
    description: "매장 공유기 교체 및 와이파이·유선 네트워크 점검",
    workType: "기타작업",
    status: "open",
    fee: 70000,
    date: "어제",
    scopes: ["region", "requested"],
    applicants: 1,
  },
  {
    id: "d5",
    company: "예시 호프",
    sido: "대구광역시",
    sigungu: "수성구",
    description: "영수증 프린터·주방 프린터 교체 및 출력 오류 점검",
    workType: "A/S",
    status: "matched",
    fee: 50000,
    date: "12.11",
    scopes: ["region", "requested"],
    worker: "예시 정보통신",
  },
  {
    id: "d6",
    company: "예시 마트",
    sido: "대전광역시",
    sigungu: "유성구",
    description: "구형 POS·단말기 철거 및 수거",
    workType: "수거",
    status: "open",
    fee: 40000,
    date: "12.10",
    scopes: ["region"],
  },
  {
    id: "d7",
    company: "예시 베이커리",
    sido: "서울특별시",
    sigungu: "송파구",
    description: "키오스크 터치 불량 A/S 및 소프트웨어 재설치",
    workType: "A/S",
    status: "completed",
    fee: 80000,
    date: "12.08",
    scopes: ["requested", "worked"],
    worker: "예시 시스템",
  },
  {
    id: "d8",
    company: "예시 주점",
    sido: "경기도",
    sigungu: "성남시 분당구",
    description: "KDS 주방 모니터 2대 설치 및 주문 연동",
    workType: "설치",
    status: "completed",
    fee: 120000,
    date: "12.05",
    scopes: ["worked"],
    worker: "예시 시스템",
  },
];

type DemoView = "home" | "jobs" | "region" | "send" | "alert" | "select";

const BROWSE_TABS: { value: DemoView; label: string }[] = [
  { value: "home", label: "홈 화면" },
  { value: "jobs", label: "내 의뢰" },
  { value: "region", label: "활동 지역" },
];

const FLOW_TABS: { value: DemoView; step: number; label: string }[] = [
  { value: "send", step: 1, label: "의뢰 발송" },
  { value: "alert", step: 2, label: "담당 알림" },
  { value: "select", step: 3, label: "선택·승인" },
];

const NAV_ITEMS: {
  icon: IconName;
  label: string;
  views: DemoView[];
  go: DemoView | null;
  featured?: boolean;
}[] = [
  { icon: "home", label: "홈", views: ["home", "alert"], go: "home" },
  { icon: "list", label: "내 의뢰", views: ["jobs", "send", "select"], go: "jobs" },
  { icon: "direct", label: "직거래", views: [], go: null, featured: true },
  { icon: "market", label: "마켓", views: [], go: null },
  { icon: "user", label: "내 정보", views: ["region"], go: "region" },
];

const VIEW_CAPTIONS: Record<DemoView, string> = {
  home: "홈의 전체 의뢰 목록과 시·도·상태 필터 예시입니다.",
  jobs: "내 의뢰 화면: 헤더 → 풀폭 광고 배너 → 의뢰 목록 선택 순서 예시입니다.",
  region: "가입 시 등록하는 활동 가능 지역(시·도 6열 선택) 예시입니다.",
  send: "1단계 예시: 의뢰자가 지역·작업 항목·방문 조건을 입력해 의뢰를 등록합니다. 등록하면 해당 지역 담당자 전체에게 앱 푸시 알림이 무료로 전달됩니다.",
  alert: "2단계 예시: 해당 지역 회원의 기기로 앱 푸시 알림이 도착하고(푸시 알림 허용 필수), 출동 가능 여부를 응답합니다. 매칭 전에는 가맹점 정보가 보이지 않습니다.",
  select: "3단계 예시: 의뢰자가 후보를 비교해 1곳을 승인하면 진행중으로 바뀌고, 그 업체와만 단독 소통합니다.",
};

export function IntroDemo() {
  const [view, setView] = useState<DemoView>("home");
  const [confirm, setConfirm] = useState<DemoConfirm | null>(null);

  function go(next: DemoView) {
    setConfirm(null);
    setView(next);
  }

  return (
    <div>
      <div className="space-y-2">
        <div>
          <p className="mb-1 px-1 text-[11px] font-extrabold text-[#5c6d7e]">화면 둘러보기</p>
          <div
            role="tablist"
            aria-label="예시 화면 선택"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[#dfe6ee] bg-white p-1 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
          >
            {BROWSE_TABS.map((tab) => {
              const active = view === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => go(tab.value)}
                  className={`flex h-10 items-center justify-center rounded-lg px-1 text-xs font-bold tracking-tight transition-colors ${
                    active ? "bg-[#092044] text-white" : "text-[#5c6d7e] hover:text-[#092044]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <p className="mb-1 px-1 text-[11px] font-extrabold text-[#5c6d7e]">진행 흐름 따라가기 (의뢰 → 알림 → 승인)</p>
          <div
            role="tablist"
            aria-label="진행 흐름 예시 단계"
            className="grid grid-cols-3 gap-1 rounded-xl border border-[#c89516]/45 bg-[#fdf8ed] p-1 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
          >
            {FLOW_TABS.map((tab) => {
              const active = view === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => go(tab.value)}
                  className={`flex h-10 items-center justify-center gap-1 rounded-lg px-1 text-xs font-bold tracking-tight transition-colors ${
                    active ? "bg-[#092044] text-white" : "text-[#7a5608] hover:text-[#092044]"
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                      active ? "bg-[#c89516] text-white" : "bg-white text-[#946c0a] ring-1 ring-[#c89516]/50"
                    }`}
                  >
                    {tab.step}
                  </span>
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 스마트폰 프레임 */}
      <div className="mx-auto mt-4 w-full max-w-[21rem] rounded-[2.2rem] border-[7px] border-[#092044] bg-[#092044] shadow-[0_12px_32px_rgba(9,32,68,0.22)]">
        <div className="relative overflow-hidden rounded-[1.7rem] bg-[#f8fafc]">
          <div className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-6 bg-[#f8fafc]" aria-hidden="true" />
          <div className="pointer-events-none absolute left-1/2 top-1.5 z-10 h-1.5 w-16 -translate-x-1/2 rounded-full bg-[#092044]/80" aria-hidden="true" />
          <span className="absolute right-3 top-1 z-10 rounded-full bg-[#c89516] px-2 py-0.5 text-[9.5px] font-extrabold leading-none text-white shadow">
            예시 화면
          </span>
          <div className="relative">
            <div key={view} className="h-[33rem] overflow-y-auto overscroll-contain pt-6 [scrollbar-width:thin]">
              {view === "home" ? <DemoHome /> : null}
              {view === "jobs" ? <DemoJobs /> : null}
              {view === "region" ? <DemoRegion /> : null}
              {view === "send" ? <DemoSend onNext={() => go("alert")} /> : null}
              {view === "alert" ? <DemoAlert onNext={() => go("select")} /> : null}
              {view === "select" ? <DemoSelect openConfirm={setConfirm} onDone={() => go("jobs")} /> : null}
            </div>
            {confirm ? (
              <div className="absolute inset-0 z-20 flex items-end bg-[#092044]/45 px-3 pb-3 backdrop-blur-[1px]">
                <div role="dialog" aria-modal="true" className="w-full rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-xl">
                  <p className="border-l-2 border-[#c89516] pl-2 text-[11px] font-extrabold text-[#092044]">확인 · 예시 화면</p>
                  <h2 className="mt-1.5 text-base font-extrabold text-[#092044]">{confirm.title}</h2>
                  <p className="mt-2 whitespace-pre-line break-keep text-[12.5px] leading-5 text-[#122033]">{confirm.body}</p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirm(null)}
                      className="flex h-11 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-[13px] font-bold text-[#122033] active:bg-[#f8fafc]"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        confirm.onConfirm();
                        setConfirm(null);
                      }}
                      className="flex h-11 items-center justify-center rounded-xl bg-[#092044] text-[13px] font-extrabold text-white active:bg-[#123163]"
                    >
                      {confirm.confirmLabel}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
          <nav className="border-t border-[#e3eaf0] bg-white" aria-label="예시 하단 메뉴">
            <ul className="grid grid-cols-5 items-stretch">
              {NAV_ITEMS.map((item) => {
                const active = item.views.includes(view);
                return (
                  <li key={item.label} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => item.go && go(item.go)}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex h-14 w-full min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 whitespace-nowrap text-[10px] leading-none ${
                        item.featured
                          ? "font-extrabold text-[#092044]"
                          : active
                            ? "font-semibold text-[#092044]"
                            : "font-semibold text-[#64748b]"
                      }`}
                    >
                      {active ? (
                        <span aria-hidden="true" className="absolute top-0 h-0.5 w-6 rounded-full bg-[#c89516]" />
                      ) : null}
                      {item.featured ? (
                        <span className="flex h-7.5 w-9 items-center justify-center rounded-xl border border-[#c89516]/80 bg-[#092044] shadow-sm">
                          <NavIcon name={item.icon} active={active} featured />
                        </span>
                      ) : (
                        <NavIcon name={item.icon} active={active} />
                      )}
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>

      <p className="mt-3 text-center text-[12px] font-bold leading-5 text-[#092044]">{VIEW_CAPTIONS[view]}</p>
      <p className="mt-1 text-center text-[11.5px] leading-5 text-[#5c6d7e]">
        ※ 위 화면은 실제 앱 구동 화면이 아니라 흐름 설명을 위해 구성한 <strong className="font-bold text-[#092044]">예시 화면</strong>입니다.
        실제 앱의 폼 필드·알림·매칭 후 화면 구성과 일부 다를 수 있으며, 표시된 업체명·연락처·주소·금액·의뢰 내용은 모두 가상 데이터로 실시간
        정보가 아닙니다. 탭과 버튼을 눌러 체험해 볼 수 있습니다.
      </p>
    </div>
  );
}

/* ───────────── 공용 조각 ───────────── */

function DemoBanner({ bleed = false, tall = false }: { bleed?: boolean; tall?: boolean }) {
  return (
    <div
      aria-label="광고 배너 예시"
      className={`relative flex items-center justify-between overflow-hidden bg-gradient-to-r from-[#092044] via-[#12376b] to-[#1d4f8f] px-4 text-white ${
        bleed ? "" : "rounded-2xl"
      } ${tall ? "h-[104px]" : "h-[84px]"}`}
    >
      <div className="min-w-0">
        <p className="text-[10px] font-bold tracking-wide text-[#e9c46a]">제휴 광고 배너 예시</p>
        <p className="mt-1 text-[15px] font-extrabold leading-tight">POS·키오스크 현장 출동</p>
        <p className="mt-0.5 text-[11px] font-medium text-white/80">제휴사 홍보가 4초마다 자동으로 넘어갑니다</p>
      </div>
      <div aria-hidden="true" className="flex shrink-0 gap-1">
        <span className="h-1.5 w-4 rounded-full bg-[#c89516]" />
        <span className="h-1.5 w-1.5 rounded-full bg-white/50" />
        <span className="h-1.5 w-1.5 rounded-full bg-white/50" />
      </div>
    </div>
  );
}

function DemoJobRow({ job, showApplicants = true }: { job: DemoJob; showApplicants?: boolean }) {
  return (
    <article className="overflow-hidden rounded-xl border border-[#e3eaf0] bg-white shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
      <div className="flex items-start justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0 flex-1 space-y-1 py-0.5">
          <div className="flex items-center gap-x-1.5 leading-tight">
            <span className="min-w-0 shrink truncate text-[13px] font-bold text-[#092044]">{job.company}</span>
            <span className="shrink-0 text-[#cbd5e1]" aria-hidden="true">
              ·
            </span>
            <span className="min-w-0 shrink-[2] truncate text-xs font-medium text-[#475569]">
              {shortSido(job.sido)} {job.sigungu}
            </span>
          </div>
          <p className="truncate text-[11px] font-normal text-[#5c6d7e]">{job.description}</p>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="inline-flex shrink-0 items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#092044]">
              {job.workType}
            </span>
            <StatusPill status={job.status} compact />
            {showApplicants && job.status === "open" && job.applicants ? (
              <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#c89516] bg-[#fdf8ed] px-2 py-0.5 text-[10.5px] font-extrabold leading-none text-[#092044]">
                지원자 {job.applicants}명
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="whitespace-nowrap text-[10px] font-medium text-[#94a3b8]">{job.date}</span>
          <div className="flex flex-col items-end gap-1">
            <p className="whitespace-nowrap text-[13px] font-extrabold tracking-tight tabular-nums text-[#092044]">
              {formatWon(job.fee)}원
            </p>
            {job.status === "open" ? (
              <span className="inline-flex h-6 items-center justify-center whitespace-nowrap rounded-lg bg-[#092044] px-2 text-[10.5px] font-bold text-white">
                작업희망
              </span>
            ) : job.worker ? (
              <p className="max-w-[6.5rem] truncate text-[10px] font-semibold leading-tight text-[#946c0a]">
                작업업체:{job.worker}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

function FilterButtons<T extends string>({
  options,
  value,
  onChange,
  cols,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (next: T) => void;
  cols: string;
}) {
  return (
    <div className={`grid ${cols} gap-1.5`}>
      {options.map(([optionValue, label]) => {
        const active = value === optionValue;
        return (
          <button
            key={optionValue}
            type="button"
            onClick={() => onChange(optionValue)}
            className={`h-8 whitespace-nowrap rounded-lg px-1 text-[10.5px] font-bold transition-colors ${
              active
                ? optionValue === "completed"
                  ? "bg-slate-600 text-white"
                  : "bg-[#092044] text-white"
                : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/* ───────────── 홈 화면 ───────────── */

type HomeFilter = "active" | "open" | "matched";

function DemoHome() {
  const [sido, setSido] = useState("");
  const [filter, setFilter] = useState<HomeFilter>("active");

  const regionJobs = useMemo(
    () => DEMO_JOBS.filter((job) => job.status !== "completed" && (!sido || job.sido === sido)),
    [sido],
  );
  const counts = useMemo(() => {
    const open = regionJobs.filter((job) => job.status === "open").length;
    const matched = regionJobs.filter((job) => job.status === "matched").length;
    return { active: open + matched, open, matched };
  }, [regionJobs]);
  const visible = regionJobs.filter((job) => (filter === "active" ? true : job.status === filter));

  return (
    <div className="min-h-full bg-[#f8fafc]">
      <header className="border-b border-[#e5ebf1] bg-white px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="inline-block origin-bottom-left -skew-x-12 whitespace-nowrap border-b-2 border-[#c89516] pb-1 text-[15px] font-extrabold leading-none tracking-tight text-[#092044]">
            누오서포트
          </h1>
          <span className="max-w-[6rem] truncate rounded-lg border border-[#dfe6ee] bg-[#f8fafc] px-2.5 py-1 text-[11px] font-semibold text-[#092044]">
            예시 회원사
          </span>
        </div>
        <p className="mt-1.5 text-[11.5px] font-medium leading-4 text-[#5c6d7e]">전국 POS 현장출동 네트워크 커뮤니티</p>
      </header>

      <div className="space-y-3 px-3 py-3">
        <div className="flex h-9 items-center gap-2 rounded-xl border border-[#e3eaf0] bg-white px-3 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <p className="shrink-0 border-l-2 border-[#c89516] pl-2 text-[10.5px] font-extrabold text-[#092044]">POS 소식</p>
          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-[#092044]">예시: 새 단말기 업데이트 안내</span>
        </div>

        <DemoBanner />

        <section aria-label="전체 의뢰 목록 예시" className="space-y-2.5">
          <div className="space-y-2.5 rounded-2xl border border-[#e3eaf0] bg-white px-3.5 py-3 shadow-[0_1px_6px_rgba(9,32,68,0.03)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="whitespace-nowrap border-l-2 border-[#c89516] pl-2 text-[13px] font-extrabold text-[#092044]">전체 의뢰</h2>
                <span className="inline-flex shrink-0 items-center rounded-full border border-[#e2e8f0] bg-[#f8fafc] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#092044]">
                  {visible.length}건
                </span>
              </div>
              <select
                aria-label="광역시·도 지역 선택(예시)"
                value={sido}
                onChange={(event) => setSido(event.target.value)}
                className="h-8 cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] pl-2.5 pr-2 text-xs font-bold text-[#092044] outline-none"
              >
                <option value="">전체 지역</option>
                {SIDO_ORDER.map((item) => (
                  <option key={item} value={item}>
                    {shortSido(item)}
                  </option>
                ))}
              </select>
            </div>
            <div className="border-t border-[#eef2f6] pt-2.5">
              <FilterButtons<HomeFilter>
                cols="grid-cols-3"
                value={filter}
                onChange={setFilter}
                options={[
                  ["active", `요청·진행 (${counts.active})`],
                  ["open", `요청중 (${counts.open})`],
                  ["matched", `진행중 (${counts.matched})`],
                ]}
              />
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-7 text-center">
              <p className="text-[13px] font-bold text-[#092044]">이 지역에는 예시 의뢰가 없습니다.</p>
              <p className="mt-1 text-xs text-[#5c6d7e]">다른 지역이나 전체 지역을 선택해 보세요.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {visible.map((job) => (
                <DemoJobRow key={job.id} job={job} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ───────────── 내 의뢰 화면: 헤더 → 풀폭 광고 배너 → 의뢰 목록 선택 ───────────── */

type JobsFilter = "active" | "open" | "matched" | "completed";

const SCOPE_TABS: readonly (readonly [DemoScope, string])[] = [
  ["region", "내 지역 의뢰"],
  ["requested", "내가 의뢰한 건"],
  ["worked", "내가 작업한 건"],
];

function DemoJobs() {
  const [scope, setScope] = useState<DemoScope>("region");
  const [filter, setFilter] = useState<JobsFilter>("active");

  const scoped = useMemo(() => DEMO_JOBS.filter((job) => job.scopes.includes(scope)), [scope]);
  const counts = useMemo(() => {
    const open = scoped.filter((job) => job.status === "open").length;
    const matched = scoped.filter((job) => job.status === "matched").length;
    const completed = scoped.filter((job) => job.status === "completed").length;
    return { active: open + matched, open, matched, completed };
  }, [scoped]);
  const visible = scoped.filter((job) => {
    if (filter === "active") return job.status !== "completed";
    return job.status === filter;
  });

  return (
    <div className="min-h-full bg-[#f8fafc] pb-4">
      <header className="border-b border-[#e5ebf1] bg-white px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold tracking-tight text-[#092044]">내 의뢰</h1>
            <p className="mt-1 text-[12px] leading-[1.15rem] text-[#5c6d7e]">
              활동 지역 의뢰 확인·작업희망 신청 및 새 현장 의뢰등록을 진행할 수 있습니다.
            </p>
          </div>
          <span className="mt-0.5 inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg bg-[#092044] px-2.5 text-[11px] font-bold text-white">
            + 의뢰등록
          </span>
        </div>
      </header>

      <div className="my-3">
        <DemoBanner bleed tall />
      </div>

      <div className="px-3">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#dfe6ee] bg-white p-1">
          {SCOPE_TABS.map(([value, label]) => {
            const active = scope === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setScope(value);
                  setFilter("active");
                }}
                className={`flex h-9 items-center justify-center rounded-lg px-0.5 text-center text-[11px] font-bold tracking-tight transition-colors ${
                  active ? "bg-[#092044] text-white" : "text-[#5c6d7e]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 space-y-2.5">
          <div className="rounded-xl border border-[#e3eaf0] bg-white p-2">
            <FilterButtons<JobsFilter>
              cols="grid-cols-2"
              value={filter}
              onChange={setFilter}
              options={[
                ["active", `요청·진행 (${counts.active})`],
                ["open", `요청중 (${counts.open})`],
                ["matched", `진행중 (${counts.matched})`],
                ["completed", `작업완료 (${counts.completed})`],
              ]}
            />
          </div>

          {visible.length === 0 ? (
            <div className="rounded-2xl border border-[#dfe6ee] bg-white px-4 py-3 text-[13px] font-medium leading-6 text-[#122033]">
              이 조건에 해당하는 예시 의뢰가 없습니다. 다른 상태를 눌러 보세요.
            </div>
          ) : (
            <div className="space-y-2">
              {visible.map((job) => (
                <DemoJobRow key={`${scope}-${job.id}`} job={job} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────── 활동 지역 선택 예시(시·도 6열 다중 행) ───────────── */

const DEMO_PICKED = new Set<string>(["서울특별시", "경기도", "인천광역시"]);

function DemoRegion() {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(DEMO_PICKED));

  function toggle(sido: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(sido)) next.delete(sido);
      else next.add(sido);
      return next;
    });
  }

  return (
    <div className="min-h-full bg-[#f8fafc] pb-4">
      <header className="border-b border-[#e5ebf1] bg-white px-4 pb-3 pt-3">
        <h1 className="text-lg font-extrabold tracking-tight text-[#092044]">활동 가능 지역</h1>
        <p className="mt-1 text-[12px] leading-[1.15rem] text-[#5c6d7e]">
          가입할 때 활동할 수 있는 지역을 등록하면, 해당 지역의 새 의뢰가 올라올 때 앱 푸시 알림을 받습니다(푸시 알림 허용 필요).
        </p>
      </header>
      <div className="space-y-3 px-3 pt-3">
        <section className="rounded-2xl border border-[#e3eaf0] bg-white p-3 shadow-[0_1px_6px_rgba(9,32,68,0.03)]">
          <h2 className="border-l-2 border-[#c89516] pl-2 text-[13px] font-extrabold text-[#092044]">광역시·도 선택</h2>
          <div className="mt-2.5 grid grid-cols-6 gap-1.5">
            {SIDO_ORDER.map((item) => {
              const active = picked.has(item);
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggle(item)}
                  className={`flex h-9 min-w-0 items-center justify-center whitespace-nowrap rounded-lg border px-0.5 text-xs font-bold transition-colors ${
                    active
                      ? "border-[#092044] bg-[#092044] text-white"
                      : "border-[#dfe6ee] bg-[#f8fafc] text-[#475569]"
                  }`}
                >
                  {shortSido(item)}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {picked.size === 0 ? (
              <p className="text-xs leading-5 text-[#5c6d7e]">시·도를 눌러 예시 활동 지역을 골라 보세요.</p>
            ) : (
              SIDO_ORDER.filter((item) => picked.has(item)).map((item) => (
                <span
                  key={item}
                  className="rounded-lg border border-[#c89516]/35 bg-[#fdf8ed] px-2.5 py-1 text-xs font-bold text-[#092044]"
                >
                  {shortSido(item)} ✓
                </span>
              ))
            )}
          </div>
        </section>
        <div className="rounded-2xl border border-[#c89516]/40 bg-[#fdf8ed] px-3.5 py-3 text-[12px] font-medium leading-5 text-[#7a5608]">
          실제 가입 화면에서는 시·군·구까지 세부 선택합니다. 가입 후 관리자 승인이 완료되면 활동 지역 의뢰를 확인하고 작업희망을 신청할 수 있습니다.
        </div>
      </div>
    </div>
  );
}

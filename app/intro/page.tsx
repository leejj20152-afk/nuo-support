import Link from "next/link";
import type { Metadata } from "next";
import { HomeHeroBanner } from "@/components/home-hero";
import { IntroDemo } from "@/app/intro/intro-demo";

export const metadata: Metadata = {
  title: "앱 소개",
  description:
    "누오서포트는 포스IT코리아가 운영하는 외주대행·현장 출동 협업 서비스입니다. 원거리 출동과 인력·모집 부담을 권역별로 나누는 웹 앱을 소개합니다.",
  robots: { index: true, follow: true },
};

const PURPOSES = [
  {
    title: "원거리 출동 부담 분담",
    body: "멀리 떨어진 현장까지 직접 가지 않아도, 그 지역에서 활동하는 회원사에 의뢰해 이동 시간과 비용을 줄입니다.",
  },
  {
    title: "급한 현장 일손 지원",
    body: "장애·설치 일정이 겹쳐 손이 모자랄 때 활동 지역 회원들에게 알림이 전송되어 빠르게 작업 희망자를 찾을 수 있습니다.",
  },
  {
    title: "인력·모집 부담 분담",
    body: "혼자 인력을 구하고 관리하는 부담을 권역별 협업 팀이 나눠 맡아, 필요할 때만 서로 돕는 구조를 만듭니다.",
  },
] as const;

const COLLAB_TYPES = [
  {
    label: "대리점·업체",
    body: "사업자 정보와 활동 지역을 등록해 의뢰를 올리고, 지역 의뢰에 작업을 희망할 수 있습니다.",
  },
  {
    label: "연대(크루)",
    body: "이미 가입한 업체의 직원이 연대 직원으로 신청합니다. 최초 가입자의 승인과 연대책임 동의로 진행됩니다.",
  },
  {
    label: "개인 프리랜서",
    body: "본인 증명사진으로 가입해 활동 지역의 현장 작업에 참여할 수 있습니다.",
  },
] as const;

const FLOW_STEPS = [
  "의뢰자가 현장 의뢰를 등록합니다.",
  "알림톡 발송을 선택하면 활동 지역 회원에게 알림이 전송됩니다.",
  "작업 희망자가 작업희망을 신청합니다.",
  "의뢰자가 희망자 중 1곳을 선택·승인하면 매칭됩니다.",
  "매칭된 업체와 단독 소통하며 가맹점 정보와 현장 내용을 주고받습니다.",
  "작업 완료 후 평가를 남깁니다.",
] as const;

const FOUNDING_PAINS = [
  {
    title: "소규모 대리점 운영",
    body: "영업도, 사무도, 현장도 대표님 한 분이 도맡는 경우가 많습니다. 일손이 모자라도 사람을 쉽게 늘릴 수 없습니다.",
  },
  {
    title: "멀리 있는 가맹점 대응",
    body: "먼 지역의 가맹점 한 곳에 장애가 나면, 이동에만 하루가 가고 비용과 시간 부담이 고스란히 남습니다.",
  },
  {
    title: "기사 채용과 관리",
    body: "좋은 기사님을 구하기도, 한번 채용한 뒤 일정과 현장을 관리하기도 쉽지 않습니다.",
  },
] as const;

const CONFIDENTIAL_STAGES = [
  {
    label: "매칭 전",
    tone: "border-[#dfe6ee] bg-white",
    body: "알림과 의뢰 목록에는 지역·작업 항목·희망 일정·비용 요약만 보입니다. 매장명·상세 주소·연락처 등 가맹점 정보는 불특정 다수에게 공개하지 않습니다.",
  },
  {
    label: "매칭 승인",
    tone: "border-[#c89516]/50 bg-[#fdf8ed]",
    body: "의뢰자가 후보를 비교해 1곳을 최종 선택·승인하면 의뢰가 ‘진행중’으로 바뀝니다. 선택되지 않은 후보에게는 계속 비공개입니다.",
  },
  {
    label: "매칭 후",
    tone: "border-[#092044]/30 bg-[#f2f6fb]",
    body: "최종 매칭된 업체와 단독으로 소통하며 가맹점 정보와 현장 세부 내용을 주고받습니다. 작업 목적 외에는 사용하거나 제3자에게 전달하지 않는 것을 원칙으로 합니다.",
  },
] as const;

export default function IntroPage() {
  return (
    <div className="min-h-full bg-[#f8fafc] text-[#122033]">
      <HomeHeroBanner />

      <div className="space-y-8 px-4 pb-10 pt-5">
        {/* 1. 서비스 취지 및 협업 구조 */}
        <section aria-labelledby="intro-purpose" className="space-y-3">
          <SectionTitle id="intro-purpose">서비스 소개</SectionTitle>
          <div className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <p className="text-[15px] font-extrabold leading-6 text-[#092044]">
              POS 현장출동, 이제 혼자 뛰지 마세요.
            </p>
            <p className="mt-2 break-keep text-sm leading-6 text-[#122033]">
              누오서포트는 <strong className="font-extrabold text-[#092044]">포스IT코리아</strong>가 운영하는 외주대행·현장 출동 협업
              서비스입니다. 별도 설치 없이 쓰는 PWA 웹 앱으로, 원거리 출동과 인력·모집 부담을{" "}
              <strong className="font-extrabold text-[#092044]">권역별로 나누어</strong> POS·키오스크·테이블오더·네트워크 현장 업무를 서로
              돕습니다.
            </p>
          </div>

          {/* 앱 제작 목적 · 공감대 기반 모집 취지 */}
          <div className="rounded-2xl border border-[#092044]/20 bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">이 앱을 만든 이유</h3>
            <p className="mt-2.5 break-keep text-[15px] font-extrabold leading-6 text-[#092044]">
              작은 대리점을 꾸리는 일은, 혼자 감당하기엔 늘 빠듯합니다.
            </p>
            <p className="mt-2 break-keep text-[13px] leading-6 text-[#334155]">
              현장을 아는 대표님이라면 이런 날이 낯설지 않으실 겁니다.
            </p>
            <ul className="mt-2 space-y-2">
              {FOUNDING_PAINS.map((pain) => (
                <li key={pain.title} className="rounded-xl bg-[#f8fafc] px-3.5 py-2.5">
                  <p className="text-[13px] font-extrabold text-[#092044]">{pain.title}</p>
                  <p className="mt-0.5 break-keep text-[13px] leading-5 text-[#475569]">{pain.body}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 break-keep text-[13px] leading-6 text-[#334155]">
              누오서포트는 이 고충을 각자 짊어지지 말고 <strong className="font-extrabold text-[#092044]">서로 나누자는 마음</strong>에서
              시작했습니다. 같은 어려움을 겪어 본 대표님과 현장 파트너가 권역별로 모여, 필요할 때 서로 돕는 협력 구조를 만드는 것이 이 앱의
              목적입니다.
            </p>
            <p className="mt-2 break-keep rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] px-3.5 py-2.5 text-[13px] font-semibold leading-6 text-[#7a5608]">
              광고하고 영업하려는 서비스가 아닙니다. 이런 마음에 공감하시는 분들과 함께 만들어 가고 싶습니다.
            </p>
          </div>

          <div className="rounded-2xl border-2 border-[#c89516] bg-[#fdf8ed] p-4 shadow-[0_2px_10px_rgba(200,149,22,0.12)]">
            <p className="inline-flex items-center rounded-full bg-[#092044] px-2.5 py-1 text-[11px] font-extrabold text-[#f5d47a]">
              비영리 목적 무료 운영
            </p>
            <p className="mt-2 break-keep text-[15px] font-extrabold leading-6 text-[#092044]">
              누오서포트는 비영리 목적의 무료 서비스입니다.
            </p>
            <ul className="mt-2 space-y-1.5 text-[13px] font-medium leading-5 text-[#7a5608]">
              <li className="flex gap-2">
                <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#c89516]" />
                <span className="min-w-0 break-keep">
                  의뢰 <strong className="font-extrabold text-[#092044]">단순 게재는 이용료가 일체 들지 않습니다.</strong>
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#c89516]" />
                <span className="min-w-0 break-keep">
                  <strong className="font-extrabold text-[#092044]">알림톡을 발송할 때에만</strong> 소정의 문자 이용료가 발생합니다.
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#c89516]" />
                <span className="min-w-0 break-keep">
                  <strong className="font-extrabold text-[#092044]">알림톡 발송 인원 수는 직접 조정</strong>할 수 있고, 알림톡 없이{" "}
                  <strong className="font-extrabold text-[#092044]">단순 게재만으로도 의뢰</strong>할 수 있습니다.
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#c89516]" />
                <span className="min-w-0 break-keep">그 외 모든 서비스는 비영리 목적으로 무료로 이용하실 수 있습니다.</span>
              </li>
            </ul>
          </div>

          <ul className="space-y-2">
            {PURPOSES.map((item, index) => (
              <li
                key={item.title}
                className="flex gap-3 rounded-xl border border-[#e3eaf0] bg-white px-3.5 py-3 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#092044] text-xs font-extrabold text-white"
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#092044]">{item.title}</p>
                  <p className="mt-0.5 break-keep text-[13px] leading-5 text-[#475569]">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="rounded-2xl border border-[#c89516]/40 bg-[#fdf8ed] px-4 py-3 text-sm font-medium leading-6 text-[#7a5608]">
            <p className="font-extrabold text-[#092044]">3월 본격 시행 안내</p>
            <p className="mt-0.5 break-keep">
              3월 본격 시행에 앞서 <strong className="font-extrabold">권역별 팀 구성</strong>을 진행하고 있습니다. 지금 가입해 활동 가능
              지역을 등록해 두시면 권역 팀 구성과 시행 준비에 함께하실 수 있습니다.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">함께하는 방식</h3>
            <ul className="grid gap-2">
              {COLLAB_TYPES.map((item) => (
                <li key={item.label} className="rounded-xl border border-[#e3eaf0] bg-white px-3.5 py-3">
                  <p className="text-[13px] font-extrabold text-[#092044]">{item.label}</p>
                  <p className="mt-0.5 break-keep text-[13px] leading-5 text-[#475569]">{item.body}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">이렇게 진행됩니다</h3>
            <ol className="space-y-1.5">
              {FLOW_STEPS.map((step, index) => (
                <li
                  key={step}
                  className="flex items-center gap-2.5 rounded-xl border border-[#e3eaf0] bg-white px-3 py-2.5 text-[13px] font-semibold text-[#092044]"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#fdf8ed] text-[11px] font-extrabold text-[#946c0a] ring-1 ring-[#c89516]/40">
                    {index + 1}
                  </span>
                  <span className="min-w-0 break-keep">{step}</span>
                </li>
              ))}
            </ol>
            <p className="px-1 text-[11.5px] leading-5 text-[#5c6d7e]">
              가입 후 관리자 승인이 완료되면 활동 지역 의뢰를 확인할 수 있습니다. 외주 작업 비용은 당사자 간 협의 후 직접 거래합니다.
            </p>
          </div>
        </section>

        {/* 1-1. 가맹점 정보 기밀 보안 · 단독 소통 원칙 */}
        <section aria-labelledby="intro-confidential" className="space-y-3">
          <SectionTitle id="intro-confidential">가맹점 정보 보호 원칙</SectionTitle>
          <div className="rounded-2xl border-2 border-[#092044] bg-white p-4 shadow-[0_4px_14px_rgba(9,32,68,0.08)]">
            <p className="break-keep text-[15px] font-extrabold leading-6 text-[#092044]">
              가맹점 정보는 <span className="rounded bg-[#fdf8ed] px-1 text-[#946c0a]">최종 매칭된 업체와만</span> 단독 소통으로 주고받습니다.
            </p>
            <p className="mt-2 break-keep text-[13px] leading-5 text-[#475569]">
              가맹점 정보는 기밀이 중요한 정보입니다. 누오서포트는 매칭 전에 불필요한 정보가 퍼지지 않도록, 필요한 순간에 필요한 업체에게만 안내하는 방식으로
              운영합니다.
            </p>
          </div>
          <ol className="space-y-2">
            {CONFIDENTIAL_STAGES.map((stage, index) => (
              <li key={stage.label} className={`rounded-xl border px-3.5 py-3 ${stage.tone}`}>
                <p className="flex items-center gap-2 text-[13px] font-extrabold text-[#092044]">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#092044] text-[11px] text-white">
                    {index + 1}
                  </span>
                  {stage.label}
                </p>
                <p className="mt-1 break-keep text-[13px] leading-5 text-[#334155]">{stage.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* 2. 가상 화면 미리보기 */}
        <section aria-labelledby="intro-demo" className="space-y-3">
          <SectionTitle id="intro-demo">앱 화면 미리보기</SectionTitle>
          <p className="break-keep text-[13px] leading-5 text-[#475569]">
            홈·내 의뢰 목록과 함께, ‘의뢰 발송 → 지역 담당 알림 → 의뢰자 선택·승인’ 과정을 단계별로 눌러 볼 수 있습니다. POS 점검,
            키오스크 설치, 테이블오더 연동, 네트워크 작업 의뢰를 예시로 담았고, 매칭 전에는 가맹점 정보가 가려지는 모습도 확인할 수 있습니다.
          </p>
          <p className="break-keep rounded-xl border border-[#e3eaf0] bg-white px-3.5 py-2.5 text-[12px] font-medium leading-5 text-[#5c6d7e]">
            아래 화면은 실제 앱 구동 화면이 아니라 <strong className="font-bold text-[#092044]">흐름 설명을 위해 구성한 예시 화면</strong>입니다.
            실제 앱의 폼 필드·알림·매칭 후 화면 구성과 일부 다를 수 있습니다.
          </p>
          <IntroDemo />
        </section>

        {/* 3. 홈 화면 설치 안내 */}
        <section aria-labelledby="intro-install" className="space-y-3">
          <SectionTitle id="intro-install">스마트폰에 앱처럼 설치하기</SectionTitle>
          <p className="break-keep text-[13px] leading-5 text-[#475569]">
            앱스토어 없이 브라우저에서 바로 홈 화면에 추가해 앱처럼 꺼내 쓸 수 있습니다.
          </p>
          <div className="grid gap-2">
            <InstallCard
              title="안드로이드 (크롬)"
              steps={[
                "크롬으로 nuo.positkorea.co.kr 에 접속합니다.",
                "오른쪽 위 메뉴(⋮)를 누릅니다.",
                "‘앱 설치’ 또는 ‘홈 화면에 추가’를 누릅니다.",
              ]}
            />
            <InstallCard
              title="아이폰 (사파리)"
              steps={[
                "사파리로 nuo.positkorea.co.kr 에 접속합니다.",
                "하단의 공유 버튼(□↑)을 누릅니다.",
                "‘홈 화면에 추가’를 누르고 ‘추가’를 선택합니다.",
              ]}
            />
          </div>
          <p className="rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-2.5 text-[12px] leading-5 text-[#5c6d7e]">
            카카오톡 등 앱 안에서 열었다면 ‘다른 브라우저로 열기’로 크롬·사파리에서 연 뒤 설치해 주세요. 기종과 브라우저 버전에 따라
            메뉴 이름이 조금 다를 수 있습니다.
          </p>
        </section>

        {/* 4. 가입하기 */}
        <section
          aria-labelledby="intro-cta"
          className="rounded-2xl border border-[#092044] bg-[#092044] px-5 py-6 text-center shadow-[0_8px_24px_rgba(9,32,68,0.18)]"
        >
          <h2 id="intro-cta" className="text-lg font-extrabold text-white">
            지금 누오서포트와 함께하세요
          </h2>
          <p className="mt-1.5 break-keep text-[13px] leading-5 text-white/80">
            사업자·활동 지역을 등록하고 가입확인서를 제출하면 관리자 검토 후 승인됩니다.
          </p>
          <Link
            href="/signup"
            prefetch
            className="mt-5 flex h-14 w-full items-center justify-center rounded-xl bg-[#c89516] text-lg font-extrabold text-[#092044] shadow-[0_4px_14px_rgba(0,0,0,0.2)] transition active:bg-[#b3860f]"
          >
            가입하기
          </Link>
          <p className="mt-4 text-sm text-white/80">
            이미 계정이 있으신가요?{" "}
            <Link
              href="/login"
              prefetch
              className="font-extrabold text-white underline decoration-[#c89516] decoration-2 underline-offset-4"
            >
              로그인
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}

function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="border-l-[3px] border-[#c89516] pl-2.5 text-base font-extrabold tracking-tight text-[#092044]">
      {children}
    </h2>
  );
}

function InstallCard({ title, steps }: { title: string; steps: readonly string[] }) {
  return (
    <div className="rounded-xl border border-[#e3eaf0] bg-white px-3.5 py-3 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
      <p className="text-[13px] font-extrabold text-[#092044]">{title}</p>
      <ol className="mt-1.5 space-y-1 text-[13px] leading-5 text-[#122033]">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-1.5">
            <span className="shrink-0 font-bold text-[#946c0a]">{index + 1}.</span>
            <span className="min-w-0 break-keep">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

import Image from "next/image";

export function HomeHeroBanner() {
  return (
    <section className="@container border-b border-[#e5e8ec] bg-white">
      <div className="flex items-center gap-1 py-1.5 pr-1 @[22rem]:gap-2 @[22rem]:py-2 @[24rem]:pr-2">
        <div className="flex min-w-0 flex-1 justify-center px-3 @[22rem]:px-4">
          <div className="min-w-0">
            <h1
              className="w-fit origin-bottom-left -skew-x-12 border-b-2 border-[#c89516] pb-1 text-[1.5rem] font-extrabold leading-none tracking-tight text-[#092044] @[22rem]:text-[1.8rem] @[26rem]:text-[2rem]"
              style={{ textShadow: "-3px 1px 0 rgba(9, 32, 68, 0.10)" }}
            >
              누오서포트
            </h1>
            <p className="mt-1.5 text-[13px] font-medium leading-5 text-[#2c4a68] @[22rem]:text-sm">
              <span className="block">전국 POS 현장출동</span>
              <span className="block">네트워크 커뮤니티</span>
            </p>
          </div>
        </div>
        <div className="w-[56%] max-w-[18.5rem] shrink-0">
          <Image
            src="/brand/nuo-logo.png"
            alt="NUO SUPPORT 캐릭터 로고"
            width={728}
            height={438}
            preload
            sizes="(max-width: 448px) 56vw, 296px"
            style={{ width: "100%", height: "auto" }}
            className="block"
          />
        </div>
      </div>
    </section>
  );
}

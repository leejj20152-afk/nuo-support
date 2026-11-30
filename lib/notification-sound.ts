"use client";

type AudioContextCtor = typeof AudioContext;

let context: AudioContext | null = null;
let unlockBound = false;

function getContext() {
  if (typeof window === "undefined") return null;
  if (context) return context;
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    context = null;
  }
  return context;
}

/** 브라우저 자동재생 정책상 첫 사용자 입력 이후에만 소리를 낼 수 있어, 첫 터치·키 입력에서 오디오를 깨워 둡니다. */
export function bindNotificationSoundUnlock() {
  if (unlockBound || typeof window === "undefined") return;
  unlockBound = true;
  const unlock = () => {
    const ctx = getContext();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

/** 두 음으로 된 짧은 알림음(딩-동)을 재생합니다. 재생할 수 없는 환경에서는 조용히 넘어갑니다. */
export async function playNotificationChime() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") await ctx.resume();
    if (ctx.state !== "running") return;
    const start = ctx.currentTime + 0.02;
    const notes: Array<[number, number]> = [
      [1318.5, 0],
      [987.77, 0.18],
    ];
    for (const [frequency, offset] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.55);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + offset);
      osc.stop(start + offset + 0.6);
    }
    if ("vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
  } catch {
    // 오디오 장치 오류는 알림 표시와 무관하므로 무시합니다.
  }
}

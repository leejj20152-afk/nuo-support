"use client";

import {
  ACTIVITY_DAY_OPTIONS,
  ACTIVITY_END_HOURS,
  ACTIVITY_START_HOURS,
  formatActivitySchedule,
  isOvernightSchedule,
  normalizeActivitySchedule,
  type ActivitySchedule,
} from "@/lib/activity-schedule";
import { inputClass } from "@/components/ui";

const WEEKDAYS = [1, 2, 3, 4, 5];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

function sameDays(a: number[], b: number[]) {
  return a.length === b.length && a.every((day) => b.includes(day));
}

export function ActivitySchedulePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ActivitySchedule;
  onChange: (next: ActivitySchedule) => void;
  disabled?: boolean;
}) {
  const valid = normalizeActivitySchedule(value.days, value.startHour, value.endHour);
  const overnight = value.startHour !== value.endHour && isOvernightSchedule(value);

  function toggleDay(day: number) {
    const days = value.days.includes(day) ? value.days.filter((d) => d !== day) : [...value.days, day];
    onChange({ ...value, days: days.sort((a, b) => a - b) });
  }

  const presetClass = (active: boolean) =>
    `h-8 rounded-lg border px-2.5 text-[11px] font-bold transition-colors disabled:opacity-60 ${
      active
        ? "border-[#c89516]/60 bg-[#fdf8ed] text-[#092044]"
        : "border-[#dfe6ee] bg-white text-[#5c6d7e] hover:text-[#092044]"
    }`;

  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-[#092044]">푸시 수신 요일</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...value, days: WEEKDAYS })}
              className={presetClass(sameDays(value.days, WEEKDAYS))}
            >
              평일
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...value, days: ALL_DAYS })}
              className={presetClass(sameDays(value.days, ALL_DAYS))}
            >
              매일
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
          {ACTIVITY_DAY_OPTIONS.map((option) => {
            const selected = value.days.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                onClick={() => toggleDay(option.value)}
                className={`h-10 rounded-lg text-sm font-bold transition-colors disabled:opacity-60 ${
                  selected
                    ? "bg-[#092044] text-white shadow-xs"
                    : `bg-transparent hover:text-[#092044] ${option.value === 0 ? "text-[#b42318]" : "text-[#5c6d7e]"}`
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-[#092044]">푸시 수신 시간대 (한국 시간)</span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...value, startHour: 0, endHour: 24 })}
            className={presetClass(value.startHour === 0 && value.endHour === 24)}
          >
            24시간
          </button>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <select
            aria-label="푸시 수신 시작 시각"
            disabled={disabled}
            value={value.startHour}
            onChange={(event) => onChange({ ...value, startHour: Number(event.target.value) })}
            className={inputClass}
          >
            {ACTIVITY_START_HOURS.map((hour) => (
              <option key={hour} value={hour}>
                {String(hour).padStart(2, "0")}:00
              </option>
            ))}
          </select>
          <span className="text-sm font-bold text-[#5c6d7e]">~</span>
          <select
            aria-label="푸시 수신 종료 시각"
            disabled={disabled}
            value={value.endHour}
            onChange={(event) => onChange({ ...value, endHour: Number(event.target.value) })}
            className={inputClass}
          >
            {ACTIVITY_END_HOURS.map((hour) => (
              <option key={hour} value={hour}>
                {hour === 24 ? "24:00 (자정)" : `${String(hour).padStart(2, "0")}:00`}
                {hour <= value.startHour && hour !== 24 ? " · 익일" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        className={`rounded-lg border px-3 py-2 text-xs leading-5 ${
          valid ? "border-[#e5ebf1] bg-[#f8fafc] text-[#122033]" : "border-[#f1c4c0] bg-[#fef5f4] text-[#b42318]"
        }`}
      >
        {valid ? (
          <>
            <strong className="font-bold text-[#092044]">{formatActivitySchedule(valid)}</strong>
            {overnight ? " · 선택한 요일 밤에 시작해 다음 날 새벽까지 이어지는 시간대입니다." : null}
          </>
        ) : value.days.length === 0 ? (
          "수신 요일을 1개 이상 선택해 주세요."
        ) : (
          "시작과 종료 시각이 같을 수 없습니다. 24시간 수신은 '24시간'을 눌러 주세요."
        )}
      </div>
    </div>
  );
}

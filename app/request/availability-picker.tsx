"use client";

import { useState } from "react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";
import {
  HOURS,
  MINUTES,
  emptyWindow,
  toYMD,
  dateLabel,
  type Window,
} from "./availability";

// Shared availability editor: a calendar date picker + hh/mm dropdowns per
// window, with add/remove. Used by the create and edit request forms.
export function AvailabilityWindows({
  windows,
  onChange,
  errors,
  today,
  maxDate,
  minWindows,
  maxWindows,
}: {
  windows: Window[];
  onChange: (w: Window[]) => void;
  errors: Record<number, string>;
  today: Date;
  maxDate: Date;
  minWindows: number;
  maxWindows: number;
}) {
  const [openCal, setOpenCal] = useState<number | null>(null);

  function update(i: number, field: keyof Window, value: string) {
    onChange(windows.map((w, idx) => (idx === i ? { ...w, [field]: value } : w)));
  }
  function add() {
    if (windows.length < maxWindows) onChange([...windows, emptyWindow()]);
  }
  function remove(i: number) {
    if (windows.length > minWindows) onChange(windows.filter((_, idx) => idx !== i));
  }

  return (
    <div>
      <div className="space-y-3">
        {windows.map((w, i) => (
          <div key={i} className="rounded-md border border-black/[.1] p-3 dark:border-white/[.15]">
            <div className="flex flex-wrap items-end gap-3">
              {/* Date */}
              <div className="relative">
                <label className="block text-xs text-gray-500 dark:text-gray-400">Date</label>
                <button
                  type="button"
                  onClick={() => setOpenCal(openCal === i ? null : i)}
                  className={`${inputClass} w-auto min-w-[9rem] text-left`}
                >
                  {w.date ? dateLabel(w.date) : "Pick a date"}
                </button>
                {openCal === i && (
                  <div className="absolute left-0 z-20 mt-1 rounded-md border border-black/[.15] bg-white p-2 text-gray-900 shadow-lg dark:border-white/[.2] dark:bg-neutral-900 dark:text-gray-100">
                    <DayPicker
                      mode="single"
                      selected={
                        w.date
                          ? new Date(
                              Number(w.date.slice(0, 4)),
                              Number(w.date.slice(5, 7)) - 1,
                              Number(w.date.slice(8, 10)),
                            )
                          : undefined
                      }
                      onSelect={(d) => {
                        if (d) update(i, "date", toYMD(d));
                        setOpenCal(null);
                      }}
                      disabled={{ before: today, after: maxDate }}
                      startMonth={today}
                      endMonth={maxDate}
                      // Use the app's teal (light + dark) instead of the
                      // library's default blue, which is unreadable in dark mode.
                      style={
                        {
                          "--rdp-accent-color": "var(--primary)",
                          "--rdp-accent-background-color": "var(--primary-soft)",
                        } as React.CSSProperties
                      }
                    />
                  </div>
                )}
              </div>

              {/* Start */}
              <div>
                <label className="block text-xs text-gray-500 dark:text-gray-400">Start</label>
                <div className="flex items-center gap-1">
                  <select value={w.startH} onChange={(e) => update(i, "startH", e.target.value)} className={`${selectClass} w-auto`}>
                    <option className={optionClass} value="">hh</option>
                    {HOURS.map((h) => (<option key={h} className={optionClass} value={h}>{h}</option>))}
                  </select>
                  <span>:</span>
                  <select value={w.startM} onChange={(e) => update(i, "startM", e.target.value)} className={`${selectClass} w-auto`}>
                    <option className={optionClass} value="">mm</option>
                    {MINUTES.map((m) => (<option key={m} className={optionClass} value={m}>{m}</option>))}
                  </select>
                </div>
              </div>

              {/* End */}
              <div>
                <label className="block text-xs text-gray-500 dark:text-gray-400">End</label>
                <div className="flex items-center gap-1">
                  <select value={w.endH} onChange={(e) => update(i, "endH", e.target.value)} className={`${selectClass} w-auto`}>
                    <option className={optionClass} value="">hh</option>
                    {HOURS.map((h) => (<option key={h} className={optionClass} value={h}>{h}</option>))}
                  </select>
                  <span>:</span>
                  <select value={w.endM} onChange={(e) => update(i, "endM", e.target.value)} className={`${selectClass} w-auto`}>
                    <option className={optionClass} value="">mm</option>
                    {MINUTES.map((m) => (<option key={m} className={optionClass} value={m}>{m}</option>))}
                  </select>
                </div>
              </div>

              {windows.length > minWindows && (
                <button
                  type="button"
                  onClick={() => remove(i)}
                  className="text-xs text-gray-500 hover:underline dark:text-gray-400"
                >
                  Remove
                </button>
              )}
            </div>
            {errors[i] && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors[i]}</p>}
          </div>
        ))}
      </div>

      {windows.length < maxWindows && (
        <button
          type="button"
          onClick={add}
          className="mt-3 text-sm text-gray-600 hover:underline dark:text-gray-300"
        >
          + Add another window
        </button>
      )}
    </div>
  );
}

const fieldBase =
  "mt-1 rounded-md border border-black/[.15] px-3 py-2 text-sm outline-none focus:border-black/[.4] dark:border-white/[.2] dark:focus:border-white/[.5]";
const inputClass = `${fieldBase} bg-transparent`;
const selectClass = `${fieldBase} bg-white text-gray-900 dark:bg-neutral-900 dark:text-gray-100`;
const optionClass = "bg-white text-gray-900 dark:bg-neutral-900 dark:text-gray-100";

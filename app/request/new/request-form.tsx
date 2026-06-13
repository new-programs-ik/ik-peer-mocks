"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";
import { createClient } from "@/utils/supabase/client";
import { INTERVIEW_TYPES } from "../interview-types";
import { friendlyTz } from "../timezone";

const DOMAINS = [
  "backend",
  "frontend",
  "fullstack",
  "data_ml",
  "mobile",
  "devops",
  "product",
  "other",
];

const LEVELS = [
  { value: "junior", label: "Junior" },
  { value: "mid", label: "Mid" },
  { value: "senior", label: "Senior" },
  { value: "staff_plus", label: "Staff+" },
];

const MIN_WINDOWS = 3;
const MAX_WINDOWS = 5;
const MIN_MINUTES = 60;
const DAYS_AHEAD = 14;

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

type Prefill = {
  learnerId: string;
  timezone: string;
  role_domain: string;
  target_company: string;
  level: string;
};

type Window = {
  date: string; // YYYY-MM-DD
  startH: string;
  startM: string;
  endH: string;
  endM: string;
};

const emptyWindow = (): Window => ({ date: "", startH: "", startM: "", endH: "", endM: "" });

// ---- timezone helpers: convert a naive wall-clock time in `tz` to a UTC instant ----
function zoneOffsetMs(instant: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const p of dtf.formatToParts(new Date(instant))) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = Number(map.hour) % 24;
  const asUTC = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second),
  );
  return asUTC - instant;
}

// "2026-06-20" + "14:00" interpreted in `timeZone` -> a real UTC instant (ms).
function wallTimeToUtcMs(date: string, time: string, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const off1 = zoneOffsetMs(guess, timeZone);
  let utc = guess - off1;
  const off2 = zoneOffsetMs(utc, timeZone);
  if (off2 !== off1) utc = guess - off2;
  return utc;
}

// YYYY-MM-DD from a Date's local calendar fields.
function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

function dateLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export default function RequestForm({ prefill }: { prefill: Prefill }) {
  const router = useRouter();
  const supabase = createClient();

  const tz =
    prefill.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  // Selectable date range: today .. today + DAYS_AHEAD.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + DAYS_AHEAD);

  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState("");
  const [roleDomain, setRoleDomain] = useState(prefill.role_domain);
  const [targetCompany, setTargetCompany] = useState(prefill.target_company);
  const [level, setLevel] = useState(prefill.level);
  const [types, setTypes] = useState<string[]>([]);
  const [crossCountry, setCrossCountry] = useState(false);
  const [windows, setWindows] = useState<Window[]>([emptyWindow(), emptyWindow(), emptyWindow()]);
  const [openCal, setOpenCal] = useState<number | null>(null);

  const [errors, setErrors] = useState<{
    topic?: string;
    types?: string;
    windows: Record<number, string>;
    form?: string;
  }>({ windows: {} });
  const [saving, setSaving] = useState(false);

  function toggleType(v: string) {
    setTypes((t) => (t.includes(v) ? t.filter((x) => x !== v) : [...t, v]));
  }
  function updateWindow(i: number, field: keyof Window, value: string) {
    setWindows((ws) => ws.map((w, idx) => (idx === i ? { ...w, [field]: value } : w)));
  }
  function addWindow() {
    setWindows((ws) => (ws.length < MAX_WINDOWS ? [...ws, emptyWindow()] : ws));
  }
  function removeWindow(i: number) {
    setWindows((ws) => (ws.length > MIN_WINDOWS ? ws.filter((_, idx) => idx !== i) : ws));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: { topic?: string; types?: string; windows: Record<number, string>; form?: string } = {
      windows: {},
    };

    if (!topic.trim()) errs.topic = "Please say what you want to practice.";
    if (types.length === 0) errs.types = "Pick at least one interview type.";

    const slots: { start: string; end: string }[] = [];
    windows.forEach((w, i) => {
      if (!w.date || !w.startH || !w.startM || !w.endH || !w.endM) {
        errs.windows[i] = "Pick a date, a start time, and an end time.";
        return;
      }
      const startMs = wallTimeToUtcMs(w.date, `${w.startH}:${w.startM}`, tz);
      const endMs = wallTimeToUtcMs(w.date, `${w.endH}:${w.endM}`, tz);
      if (endMs <= startMs) {
        errs.windows[i] = "End time must be after start time.";
        return;
      }
      if (endMs - startMs < MIN_MINUTES * 60 * 1000) {
        errs.windows[i] = `Window must be at least ${MIN_MINUTES} minutes.`;
        return;
      }
      slots.push({ start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString() });
    });

    if (windows.length < MIN_WINDOWS || windows.length > MAX_WINDOWS) {
      errs.form = `Please provide between ${MIN_WINDOWS} and ${MAX_WINDOWS} time windows.`;
    }

    if (errs.topic || errs.types || errs.form || Object.keys(errs.windows).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({ windows: {} });
    setSaving(true);

    const { data: req, error: reqErr } = await supabase
      .from("request")
      .insert({
        requester_id: prefill.learnerId,
        topic: topic.trim(),
        description: description.trim() || null,
        role_domain: roleDomain || null,
        target_company: targetCompany.trim() || null,
        level: level || null,
        interview_types: types,
        cross_country_ok: crossCountry,
        status: "open",
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id")
      .single();

    if (reqErr || !req) {
      setSaving(false);
      setErrors({ windows: {}, form: `Could not create request: ${reqErr?.message ?? "unknown error"}` });
      return;
    }

    const { error: slotErr } = await supabase.from("slot").insert(
      slots.map((s) => ({
        request_id: req.id,
        start_time: s.start,
        end_time: s.end,
        status: "open",
      })),
    );

    if (slotErr) {
      await supabase.from("request").delete().eq("id", req.id);
      setSaving(false);
      setErrors({ windows: {}, form: `Could not save time windows: ${slotErr.message}` });
      return;
    }

    router.push("/requests?created=1");
  }

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-lg space-y-5" noValidate>
      {errors.form && (
        <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {errors.form}
        </p>
      )}

      <div>
        <label className="block text-sm font-medium">What do you want to practice?</label>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="e.g. Graph problems, distributed systems design…"
          className={`${inputClass} w-full`}
        />
        {errors.topic && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.topic}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium">
          What do you want to focus on? (optional)
        </label>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
          Topics, target role/company, specific areas to practice.
        </p>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          className={`${inputClass} w-full resize-y`}
        />
      </div>

      <div>
        <label className="block text-sm font-medium">Role / domain</label>
        <select value={roleDomain} onChange={(e) => setRoleDomain(e.target.value)} className={`${selectClass} w-full`}>
          <option className={optionClass} value="">—</option>
          {DOMAINS.map((d) => (
            <option key={d} className={optionClass} value={d}>{d}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium">Target company (optional)</label>
        <input
          type="text"
          value={targetCompany}
          onChange={(e) => setTargetCompany(e.target.value)}
          className={`${inputClass} w-full`}
        />
      </div>

      <div>
        <label className="block text-sm font-medium">Level</label>
        <select value={level} onChange={(e) => setLevel(e.target.value)} className={`${selectClass} w-full`}>
          <option className={optionClass} value="">—</option>
          {LEVELS.map((l) => (
            <option key={l.value} className={optionClass} value={l.value}>{l.label}</option>
          ))}
        </select>
      </div>

      <fieldset>
        <legend className="text-sm font-medium">Interview types (choose at least one)</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {INTERVIEW_TYPES.map((it) => (
            <label key={it.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={types.includes(it.value)}
                onChange={() => toggleType(it.value)}
                className="h-4 w-4"
              />
              {it.label}
            </label>
          ))}
        </div>
        {errors.types && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.types}</p>}
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={crossCountry}
          onChange={(e) => setCrossCountry(e.target.checked)}
          className="h-4 w-4"
        />
        Open to matching with people in other countries
      </label>

      <div>
        <label className="block text-sm font-medium">
          Availability ({MIN_WINDOWS}–{MAX_WINDOWS} windows, each ≥ {MIN_MINUTES} min)
        </label>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Times are in your timezone:{" "}
          <span className="font-medium">{friendlyTz(tz)}</span> ({tz})
        </p>
        <p className="mt-2 rounded-md bg-black/[.03] px-3 py-2 text-xs text-gray-600 dark:bg-white/[.04] dark:text-gray-300">
          Sessions are designed as 90 minutes — about 45 minutes each, so you both
          interview one another. You and your match can agree to run shorter or longer.
        </p>

        <div className="mt-3 space-y-3">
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
                          if (d) updateWindow(i, "date", toYMD(d));
                          setOpenCal(null);
                        }}
                        disabled={{ before: today, after: maxDate }}
                        startMonth={today}
                        endMonth={maxDate}
                      />
                    </div>
                  )}
                </div>

                {/* Start */}
                <div>
                  <label className="block text-xs text-gray-500 dark:text-gray-400">Start</label>
                  <div className="flex items-center gap-1">
                    <select value={w.startH} onChange={(e) => updateWindow(i, "startH", e.target.value)} className={`${selectClass} w-auto`}>
                      <option className={optionClass} value="">hh</option>
                      {HOURS.map((h) => (<option key={h} className={optionClass} value={h}>{h}</option>))}
                    </select>
                    <span>:</span>
                    <select value={w.startM} onChange={(e) => updateWindow(i, "startM", e.target.value)} className={`${selectClass} w-auto`}>
                      <option className={optionClass} value="">mm</option>
                      {MINUTES.map((m) => (<option key={m} className={optionClass} value={m}>{m}</option>))}
                    </select>
                  </div>
                </div>

                {/* End */}
                <div>
                  <label className="block text-xs text-gray-500 dark:text-gray-400">End</label>
                  <div className="flex items-center gap-1">
                    <select value={w.endH} onChange={(e) => updateWindow(i, "endH", e.target.value)} className={`${selectClass} w-auto`}>
                      <option className={optionClass} value="">hh</option>
                      {HOURS.map((h) => (<option key={h} className={optionClass} value={h}>{h}</option>))}
                    </select>
                    <span>:</span>
                    <select value={w.endM} onChange={(e) => updateWindow(i, "endM", e.target.value)} className={`${selectClass} w-auto`}>
                      <option className={optionClass} value="">mm</option>
                      {MINUTES.map((m) => (<option key={m} className={optionClass} value={m}>{m}</option>))}
                    </select>
                  </div>
                </div>

                {windows.length > MIN_WINDOWS && (
                  <button
                    type="button"
                    onClick={() => removeWindow(i)}
                    className="text-xs text-gray-500 hover:underline dark:text-gray-400"
                  >
                    Remove
                  </button>
                )}
              </div>
              {errors.windows[i] && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.windows[i]}</p>
              )}
            </div>
          ))}
        </div>

        {windows.length < MAX_WINDOWS && (
          <button
            type="button"
            onClick={addWindow}
            className="mt-3 text-sm text-gray-600 hover:underline dark:text-gray-300"
          >
            + Add another window
          </button>
        )}
      </div>

      <div className="flex items-center gap-4 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Posting…" : "Post request"}
        </button>
        <a href="/requests" className="text-sm text-gray-500 hover:underline dark:text-gray-400">
          Cancel
        </a>
      </div>
    </form>
  );
}

const fieldBase =
  "mt-1 rounded-md border border-black/[.15] px-3 py-2 text-sm outline-none focus:border-black/[.4] dark:border-white/[.2] dark:focus:border-white/[.5]";
const inputClass = `${fieldBase} bg-transparent`;
const selectClass = `${fieldBase} bg-white text-gray-900 dark:bg-neutral-900 dark:text-gray-100`;
const optionClass = "bg-white text-gray-900 dark:bg-neutral-900 dark:text-gray-100";

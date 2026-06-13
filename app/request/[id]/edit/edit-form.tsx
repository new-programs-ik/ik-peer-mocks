"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { INTERVIEW_TYPES } from "../../interview-types";
import { friendlyTz } from "../../timezone";
import { AvailabilityWindows } from "../../availability-picker";
import {
  MIN_WINDOWS,
  MAX_WINDOWS,
  MIN_MINUTES,
  DAYS_AHEAD,
  EDIT_MIN_HOURS_AHEAD,
  windowsToSlots,
  type Window,
} from "../../availability";

const DOMAINS = ["backend", "frontend", "fullstack", "data_ml", "mobile", "devops", "product", "other"];
const LEVELS = [
  { value: "junior", label: "Junior" },
  { value: "mid", label: "Mid" },
  { value: "senior", label: "Senior" },
  { value: "staff_plus", label: "Staff+" },
];

type Prefill = {
  requestId: string;
  tz: string;
  topic: string;
  description: string;
  role_domain: string;
  target_company: string;
  level: string;
  max_sessions: string;
  interview_types: string[];
  lockedSlots: { label: string; reason: string }[];
  editableWindows: Window[];
  editableSlotIds: string[];
  lockedCount: number;
};

export default function EditForm({ prefill }: { prefill: Prefill }) {
  const router = useRouter();
  const supabase = createClient();
  const tz = prefill.tz || "UTC";

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + DAYS_AHEAD);

  const [topic, setTopic] = useState(prefill.topic);
  const [description, setDescription] = useState(prefill.description);
  const [roleDomain, setRoleDomain] = useState(prefill.role_domain);
  const [targetCompany, setTargetCompany] = useState(prefill.target_company);
  const [level, setLevel] = useState(prefill.level);
  const [maxSessions, setMaxSessions] = useState(prefill.max_sessions);
  const [types, setTypes] = useState<string[]>(prefill.interview_types);
  const [windows, setWindows] = useState<Window[]>(prefill.editableWindows);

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: { topic?: string; types?: string; windows: Record<number, string>; form?: string } = {
      windows: {},
    };

    if (!topic.trim()) errs.topic = "Please say what you want to practice.";
    if (types.length === 0) errs.types = "Pick at least one interview type.";

    const minStartMs = Date.now() + EDIT_MIN_HOURS_AHEAD * 3600 * 1000;
    const { slots: newSlots, errors: winErrors } = windowsToSlots(windows, tz, {
      minStartMs,
      tooSoonMsg: "Pick a time more than 24 hours from now.",
    });
    errs.windows = winErrors;

    const total = prefill.lockedCount + windows.length;
    if (total < MIN_WINDOWS || total > MAX_WINDOWS) {
      errs.form = `You need between ${MIN_WINDOWS} and ${MAX_WINDOWS} time windows in total${
        prefill.lockedCount > 0 ? ` (including ${prefill.lockedCount} locked)` : ""
      }.`;
    }

    if (errs.topic || errs.types || errs.form || Object.keys(errs.windows).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({ windows: {} });
    setSaving(true);

    // 1. Update the request details.
    const { error: upErr } = await supabase
      .from("request")
      .update({
        topic: topic.trim(),
        description: description.trim() || null,
        role_domain: roleDomain || null,
        target_company: targetCompany.trim() || null,
        level: level || null,
        interview_types: types,
        max_sessions: Number(maxSessions),
      })
      .eq("id", prefill.requestId);
    if (upErr) {
      setSaving(false);
      setErrors({ windows: {}, form: `Could not save changes: ${upErr.message}` });
      return;
    }

    // 2. Insert the new editable windows (then remove the old editable slots).
    if (newSlots.length > 0) {
      const { error: insErr } = await supabase.from("slot").insert(
        newSlots.map((s) => ({
          request_id: prefill.requestId,
          start_time: s.start,
          end_time: s.end,
          status: "open",
        })),
      );
      if (insErr) {
        setSaving(false);
        setErrors({ windows: {}, form: `Could not save time windows: ${insErr.message}` });
        return;
      }
    }

    // 3. Remove the previous editable slots (DB only allows open, >24h slots).
    if (prefill.editableSlotIds.length > 0) {
      const { error: delErr } = await supabase
        .from("slot")
        .delete()
        .in("id", prefill.editableSlotIds);
      if (delErr) {
        setSaving(false);
        setErrors({
          windows: {},
          form:
            "Some time slots became locked (within 24 hours) while saving. Please reload this page and try again.",
        });
        return;
      }
    }

    router.push("/requests?updated=1");
  }

  const minWindows = Math.max(0, MIN_WINDOWS - prefill.lockedCount);
  const maxWindows = MAX_WINDOWS - prefill.lockedCount;

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-lg space-y-5" noValidate>
      {errors.form && (
        <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {errors.form}
        </p>
      )}

      <div>
        <label className="block text-sm font-medium">What do you want to practice?</label>
        <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} className={`${inputClass} w-full`} />
        {errors.topic && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.topic}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium">What do you want to focus on? (optional)</label>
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
          {DOMAINS.map((d) => (<option key={d} className={optionClass} value={d}>{d}</option>))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium">Target company (optional)</label>
        <input type="text" value={targetCompany} onChange={(e) => setTargetCompany(e.target.value)} className={`${inputClass} w-full`} />
      </div>

      <div>
        <label className="block text-sm font-medium">Level</label>
        <select value={level} onChange={(e) => setLevel(e.target.value)} className={`${selectClass} w-full`}>
          <option className={optionClass} value="">—</option>
          {LEVELS.map((l) => (<option key={l.value} className={optionClass} value={l.value}>{l.label}</option>))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium">How many sessions are you open to? (1–3)</label>
        <select value={maxSessions} onChange={(e) => setMaxSessions(e.target.value)} className={`${selectClass} w-auto`}>
          <option className={optionClass} value="1">1</option>
          <option className={optionClass} value="2">2</option>
          <option className={optionClass} value="3">3</option>
        </select>
      </div>

      <fieldset>
        <legend className="text-sm font-medium">Interview types (choose at least one)</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {INTERVIEW_TYPES.map((it) => (
            <label key={it.value} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={types.includes(it.value)} onChange={() => toggleType(it.value)} className="h-4 w-4" />
              {it.label}
            </label>
          ))}
        </div>
        {errors.types && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.types}</p>}
      </fieldset>

      <div>
        <label className="block text-sm font-medium">
          Availability ({MIN_WINDOWS}–{MAX_WINDOWS} windows total, each ≥ {MIN_MINUTES} min)
        </label>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Times are in your timezone: <span className="font-medium">{friendlyTz(tz)}</span> ({tz})
        </p>

        {prefill.lockedSlots.length > 0 && (
          <div className="mt-3 rounded-md border border-black/[.1] bg-black/[.02] p-3 text-sm dark:border-white/[.12] dark:bg-white/[.03]">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Locked slots (can&apos;t be edited)</p>
            <ul className="mt-1 space-y-1">
              {prefill.lockedSlots.map((s, i) => (
                <li key={i} className="text-gray-600 dark:text-gray-300">
                  {s.label} <span className="text-xs text-gray-400">— {s.reason}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3">
          <AvailabilityWindows
            windows={windows}
            onChange={setWindows}
            errors={errors.windows}
            today={today}
            maxDate={maxDate}
            minWindows={minWindows}
            maxWindows={maxWindows}
          />
        </div>
      </div>

      <div className="flex items-center gap-4 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save changes"}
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

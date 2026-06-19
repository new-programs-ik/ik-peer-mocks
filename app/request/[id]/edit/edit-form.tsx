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
  windowsToSlots,
  type Window,
} from "../../availability";
import { updateRequestDetails, applyRequestSlotChanges } from "./actions";
import { moderateRequestDescription } from "../../actions";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { DOMAINS } from "@/lib/domains";
import { RequiredMark, RequiredNote } from "@/components/ui/field";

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
  interview_types: string[];
  windows: Window[];
  originalSlots: string[];
};

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

const REASONS: Record<string, string> = {
  invalid_slots: "Please check your time windows (each at least 60 minutes, end after start, in the future).",
  invalid_slot_count: `Please provide between ${MIN_WINDOWS} and ${MAX_WINDOWS} time windows.`,
  slot_in_past: "Times must be in the future.",
  request_not_open: "This request can no longer be edited.",
  not_owner: "This isn't your request.",
  no_learner: "Please sign in again.",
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
  const [types, setTypes] = useState<string[]>(prefill.interview_types);
  const [windows, setWindows] = useState<Window[]>(prefill.windows);

  const [errors, setErrors] = useState<{ topic?: string; types?: string; windows: Record<number, string>; form?: string }>({
    windows: {},
  });
  const [saving, setSaving] = useState(false);

  function toggleType(v: string) {
    setTypes((t) => (t.includes(v) ? t.filter((x) => x !== v) : [...t, v]));
  }

  function detailsChanged(): boolean {
    return (
      topic !== prefill.topic ||
      description !== prefill.description ||
      roleDomain !== prefill.role_domain ||
      targetCompany !== prefill.target_company ||
      level !== prefill.level ||
      !sameSet(types, prefill.interview_types)
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: { topic?: string; types?: string; windows: Record<number, string>; form?: string } = {
      windows: {},
    };
    if (!topic.trim()) errs.topic = "Please say what you want to practice.";
    if (types.length === 0) errs.types = "Pick at least one interview type.";

    const { slots, errors: winErrors } = windowsToSlots(windows, tz, {
      minStartMs: Date.now(),
      tooSoonMsg: "Pick a time in the future.",
    });
    errs.windows = winErrors;
    if (windows.length < MIN_WINDOWS || windows.length > MAX_WINDOWS) {
      errs.form = `Please provide between ${MIN_WINDOWS} and ${MAX_WINDOWS} time windows.`;
    }
    if (errs.topic || errs.types || errs.form || Object.keys(errs.windows).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({ windows: {} });

    const newSig = slots.map((s) => `${s.start}|${s.end}`).sort();
    const oldSig = [...prefill.originalSlots].sort();
    const slotsChanged = newSig.length !== oldSig.length || newSig.some((s, i) => s !== oldSig[i]);
    const detailsDiff = detailsChanged();

    if (!slotsChanged && !detailsDiff) {
      router.push("/requests");
      return;
    }

    // Moderate a changed description (server-side) BEFORE saving either path.
    if (description.trim() && description !== prefill.description) {
      const mod = await moderateRequestDescription(description.trim(), prefill.requestId);
      if (!mod.allowed) {
        setErrors({ windows: {}, form: BLOCKED_MESSAGE });
        return;
      }
    }

    if (slotsChanged) {
      const confirmed = window.confirm(
        "Changing the times will CANCEL any pending invitations and require confirmed people to reconfirm (or decline). Continue?",
      );
      if (!confirmed) return;

      setSaving(true);
      // Persist detail changes directly first (own-row update; no extra email).
      if (detailsDiff) {
        const { error } = await supabase
          .from("request")
          .update({
            topic: topic.trim(),
            description: description.trim() || null,
            role_domain: roleDomain || null,
            target_company: targetCompany.trim() || null,
            level: level || null,
            interview_types: types,
          })
          .eq("id", prefill.requestId);
        if (error) {
          setSaving(false);
          setErrors({ windows: {}, form: `Could not save details: ${error.message}` });
          return;
        }
      }
      const res = await applyRequestSlotChanges(prefill.requestId, slots);
      if (maybeConsentRedirect(res.reason)) return;
      if (!res.ok) {
        setSaving(false);
        setErrors({ windows: {}, form: REASONS[res.reason ?? ""] ?? res.message ?? "Could not save changes." });
        return;
      }
      router.push("/requests?updated=1");
      return;
    }

    // Detail-only change.
    setSaving(true);
    const res = await updateRequestDetails(prefill.requestId, {
      topic: topic.trim(),
      role_domain: roleDomain || null,
      target_company: targetCompany.trim() || null,
      level: level || null,
      interview_types: types,
      description: description.trim() || null,
    });
    if (maybeConsentRedirect(res.reason)) return;
    if (!res.ok) {
      setSaving(false);
      setErrors({ windows: {}, form: REASONS[res.reason ?? ""] ?? res.message ?? "Could not save changes." });
      return;
    }
    router.push("/requests?updated=1");
  }

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-lg space-y-5" noValidate>
      {errors.form && (
        <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {errors.form}
        </p>
      )}

      <RequiredNote />

      <div>
        <label className="block text-sm font-medium">
          What do you want to practice?<RequiredMark />
        </label>
        <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} aria-required className={`${inputClass} w-full`} />
        {errors.topic && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.topic}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium">What do you want to focus on? (optional)</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={`${inputClass} w-full resize-y`} />
      </div>

      <div>
        <label className="block text-sm font-medium">Role / domain</label>
        <select value={roleDomain} onChange={(e) => setRoleDomain(e.target.value)} className={`${selectClass} w-full`}>
          <option className={optionClass} value="">—</option>
          {DOMAINS.map((d) => (<option key={d.value} className={optionClass} value={d.value}>{d.label}</option>))}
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

      <fieldset>
        <legend className="text-sm font-medium">
          Interview types (choose at least one)<RequiredMark />
        </legend>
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
          Availability — add at least one window (up to {MAX_WINDOWS}), each ≥ {MIN_MINUTES} min<RequiredMark />
        </label>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Times are in your timezone: <span className="font-medium">{friendlyTz(tz)}</span> ({tz})
        </p>
        <p className="mt-2 rounded-md bg-black/[.03] px-3 py-2 text-xs text-gray-600 dark:bg-white/[.04] dark:text-gray-300">
          Changing any time will cancel pending invitations and ask confirmed people to
          reconfirm. Detail-only changes just notify the people involved.
        </p>
        <div className="mt-3">
          <AvailabilityWindows
            windows={windows}
            onChange={setWindows}
            errors={errors.windows}
            today={today}
            maxDate={maxDate}
            minWindows={MIN_WINDOWS}
            maxWindows={MAX_WINDOWS}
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

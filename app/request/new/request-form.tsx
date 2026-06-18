"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { moderateRequestDescription } from "../actions";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { INTERVIEW_TYPES } from "../interview-types";
import { friendlyTz } from "../timezone";
import { AvailabilityWindows } from "../availability-picker";
import {
  MIN_WINDOWS,
  MAX_WINDOWS,
  MIN_MINUTES,
  DAYS_AHEAD,
  emptyWindow,
  windowsToSlots,
  type Window,
} from "../availability";

import { DOMAINS } from "@/lib/domains";
import { RequiredMark, RequiredNote } from "@/components/ui/field";

const LEVELS = [
  { value: "junior", label: "Junior" },
  { value: "mid", label: "Mid" },
  { value: "senior", label: "Senior" },
  { value: "staff_plus", label: "Staff+" },
];

type Prefill = {
  learnerId: string;
  timezone: string;
  role_domain: string;
  target_company: string;
  level: string;
};

export default function RequestForm({ prefill }: { prefill: Prefill }) {
  const router = useRouter();
  const supabase = createClient();

  const tz =
    prefill.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + DAYS_AHEAD);

  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState("");
  const [roleDomain, setRoleDomain] = useState(prefill.role_domain);
  const [targetCompany, setTargetCompany] = useState(prefill.target_company);
  const [level, setLevel] = useState(prefill.level);
  const [maxSessions, setMaxSessions] = useState("1");
  const [types, setTypes] = useState<string[]>([]);
  const [crossCountry, setCrossCountry] = useState(false);
  const [windows, setWindows] = useState<Window[]>([emptyWindow(), emptyWindow(), emptyWindow()]);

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

    const { slots, errors: winErrors } = windowsToSlots(windows, tz);
    errs.windows = winErrors;

    if (windows.length < MIN_WINDOWS || windows.length > MAX_WINDOWS) {
      errs.form = `Please provide between ${MIN_WINDOWS} and ${MAX_WINDOWS} time windows.`;
    }

    if (errs.topic || errs.types || errs.form || Object.keys(errs.windows).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({ windows: {} });
    setSaving(true);

    // Moderate the description (server-side) BEFORE saving. Blocked -> keep all
    // their input and ask them to rephrase.
    if (description.trim()) {
      const mod = await moderateRequestDescription(description.trim());
      if (!mod.allowed) {
        setSaving(false);
        setErrors({ windows: {}, form: BLOCKED_MESSAGE });
        return;
      }
    }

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
        max_sessions: Number(maxSessions),
        status: "open",
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id")
      .single();

    if (reqErr || !req) {
      setSaving(false);
      const msg = reqErr?.message ?? "";
      if (msg.includes("consent_required")) {
        router.push("/consent");
        return;
      }
      if (msg.includes("account_suspended")) {
        setErrors({
          windows: {},
          form:
            "Your account is suspended, so you can't post a request. Please contact your program team.",
        });
        return;
      }
      if (msg.includes("open_request_limit_reached")) {
        setErrors({
          windows: {},
          form:
            "You already have 3 open requests — the maximum. Close or delete one (or wait for it to be booked or expire) before posting another.",
        });
      } else {
        setErrors({ windows: {}, form: `Could not create request: ${msg || "unknown error"}` });
      }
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

      <RequiredNote />

      <div>
        <label className="block text-sm font-medium">
          What do you want to practice?<RequiredMark />
        </label>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-required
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
            <option key={d.value} className={optionClass} value={d.value}>{d.label}</option>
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

      <div>
        <label className="block text-sm font-medium">
          How many sessions are you open to? (1–3)
        </label>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
          Each time slot can be booked by one person; this caps how many separate mock
          sessions you&apos;ll do from this request.
        </p>
        <select value={maxSessions} onChange={(e) => setMaxSessions(e.target.value)} className={`${selectClass} w-auto`}>
          <option className={optionClass} value="1">1</option>
          <option className={optionClass} value="2">2</option>
          <option className={optionClass} value="3">3</option>
        </select>
      </div>

      <fieldset>
        <legend className="text-sm font-medium">
          Interview types (choose at least one)<RequiredMark />
        </legend>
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
          Availability ({MIN_WINDOWS}–{MAX_WINDOWS} windows, each ≥ {MIN_MINUTES} min)<RequiredMark />
        </label>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Times are in your timezone:{" "}
          <span className="font-medium">{friendlyTz(tz)}</span> ({tz})
        </p>
        <p className="mt-2 rounded-md bg-black/[.03] px-3 py-2 text-xs text-gray-600 dark:bg-white/[.04] dark:text-gray-300">
          Sessions are designed as 90 minutes — about 45 minutes each, so you both
          interview one another. You and your match can agree to run shorter or longer.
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

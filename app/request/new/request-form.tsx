"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { moderateRequestDescription } from "../actions";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { InterviewTypePicker } from "../interview-type-picker";
import { friendlyTz } from "../timezone";
import { AvailabilityWindows } from "../availability-picker";
import {
  MIN_WINDOWS,
  MAX_WINDOWS,
  windowsToSlots,
  type Window,
} from "../availability";

import { DOMAINS } from "@/lib/domains";
import { LEVELS } from "../levels";
import { RequiredMark, RequiredNote } from "@/components/ui/field";
import { tryAction, CONNECTION_MESSAGE } from "@/lib/safe-action";
import { focusFirstError } from "@/lib/focus-error";
import { expiryFor } from "@/lib/request-life";
import { HelpLink } from "@/components/ui/help-link";
import { SUPPORT_EMAIL } from "@/lib/support";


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

  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState("");
  const [roleDomain, setRoleDomain] = useState(prefill.role_domain);
  const [targetCompany, setTargetCompany] = useState(prefill.target_company);
  const [level, setLevel] = useState(prefill.level);
  const [maxSessions, setMaxSessions] = useState("1");
  const [types, setTypes] = useState<string[]>([]);
  const [crossCountry, setCrossCountry] = useState(false);
  const [windows, setWindows] = useState<Window[]>([]);

  const [errors, setErrors] = useState<{
    topic?: string;
    types?: string;
    windows: Record<number, string>;
    form?: string;
  }>({ windows: {} });
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);


  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: { topic?: string; types?: string; windows: Record<number, string>; form?: string } = {
      windows: {},
    };

    if (!topic.trim()) errs.topic = "Please say what you want to practice.";
    if (types.length === 0) errs.types = "Pick at least one interview type.";

    const { slots, errors: winErrors } = windowsToSlots(windows, tz, {
      minStartMs: Date.now(),
      tooSoonMsg: "This time has already started. Remove it and pick a later one.",
    });
    errs.windows = winErrors;

    if (windows.length < MIN_WINDOWS) {
      errs.form = "Add at least one time when you're free.";
    } else if (windows.length > MAX_WINDOWS) {
      errs.form = `You can add up to ${MAX_WINDOWS} free times.`;
    }

    if (errs.topic || errs.types || errs.form || Object.keys(errs.windows).length > 0) {
      setErrors(errs);
      focusFirstError(formRef.current);
      return;
    }
    setErrors({ windows: {} });
    setSaving(true);

    // Saves the request. Answers true once it is saved and the page is moving
    // on, or the sentence to show when it could not be saved.
    const post = async (): Promise<true | string> => {
      // Moderate the description (server-side) BEFORE saving. Blocked -> keep all
      // their input and ask them to rephrase.
      if (description.trim()) {
        const mod = await moderateRequestDescription(description.trim());
        if (!mod.allowed) return BLOCKED_MESSAGE;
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
          // 7 days from now, or when the last free time ends if that is later.
          expires_at: expiryFor(Date.now(), slots.map((s) => s.end)),
        })
        .select("id")
        .single();

      if (reqErr || !req) {
        const msg = reqErr?.message ?? "";
        if (msg.includes("consent_required")) {
          router.push("/consent?next=/request/new");
          return true;
        }
        if (msg.includes("account_suspended")) {
          return `Your account is suspended, so you can't post a request. If you think that's a mistake, email ${SUPPORT_EMAIL}.`;
        }
        if (msg.includes("open_request_limit_reached")) {
          return "You already have 3 open requests — the maximum. Close or delete one (or wait for it to be booked or expire) before posting another.";
        }
        // The database's own message is for the logs, not the learner.
        console.error("[request] create failed:", msg);
        return "We couldn't post your request. Please try again.";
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
        console.error("[request] saving free times failed:", slotErr.message);
        return "We couldn't save your free times, so the request wasn't posted. Please try again.";
      }

      router.push("/requests?created=1");
      return true;
    };

    // null = the call never completed (no connection, or the server failed).
    const outcome = await tryAction(post);
    if (outcome === true) return; // on the way to My Requests; the button stays busy
    setSaving(false);
    setErrors({ windows: {}, form: outcome ?? CONNECTION_MESSAGE });
    focusFirstError(formRef.current);
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="w-full max-w-lg space-y-5" noValidate>
      {errors.form && (
        <p
          role="alert"
          tabIndex={-1}
          className="rounded-md border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger outline-none"
        >
          {errors.form}
        </p>
      )}

      <RequiredNote />

      <div data-tour="post-topic">
        <label className="block text-sm font-medium">
          What do you want to practice?<RequiredMark />
        </label>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-required
          aria-invalid={errors.topic ? true : undefined}
          placeholder="e.g. Graph problems, distributed systems design…"
          className={`${inputClass} w-full`}
        />
        {errors.topic && <p data-field-error className="mt-1 text-xs text-danger">{errors.topic}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium">
          What do you want to focus on? (optional)
        </label>
        <p className="mt-0.5 text-xs text-subtle">
          Topics, target role/company, specific areas to practice.
        </p>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          maxLength={2000}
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
          How many people can book this request?
        </label>
        <p className="mt-0.5 text-xs text-subtle">
          Each booking is a separate 90-minute mock with a different partner, in one of your free
          times. Most people pick 1.
        </p>
        <select value={maxSessions} onChange={(e) => setMaxSessions(e.target.value)} className={`${selectClass} w-auto`}>
          <option className={optionClass} value="1">1 person</option>
          <option className={optionClass} value="2">2 people</option>
          <option className={optionClass} value="3">3 people</option>
        </select>
      </div>

      <fieldset data-tour="post-types">
        <legend className="text-sm font-medium">
          Interview types (choose at least one)<RequiredMark />
        </legend>
        <InterviewTypePicker roleDomain={roleDomain} value={types} onChange={setTypes} />
        {errors.types && <p data-field-error className="mt-1 text-xs text-danger">{errors.types}</p>}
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
          When are you free? Add 1 to {MAX_WINDOWS} times<RequiredMark />
        </label>
        <p className="mt-1 text-xs text-subtle">
          Times are in your time zone:{" "}
          <span className="font-medium">{friendlyTz(tz)}</span> ({tz}) ·{" "}
          <HelpLink to="faq-free-times">Rules for free times</HelpLink>
        </p>
        <p className="mt-2 rounded-md bg-surface-muted px-3 py-2 text-xs text-muted">
          A mock is 90 minutes: about 45 minutes each, so you both interview one another. You
          and your partner can agree to run shorter or longer.
        </p>
        <div className="mt-3" data-tour="post-times">
          <AvailabilityWindows
            windows={windows}
            onChange={setWindows}
            errors={errors.windows}
            tz={tz}
            maxWindows={MAX_WINDOWS}
          />
        </div>
      </div>

      {(errors.form || errors.topic || errors.types || Object.keys(errors.windows).length > 0) && (
        <p className="text-sm text-danger">Something above needs fixing before this can be posted.</p>
      )}

      <div className="flex items-center gap-4 pt-2">
        <button
          type="submit"
          data-tour="post-submit"
          disabled={saving}
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-6 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:scale-[0.97] disabled:opacity-50"
        >
          {saving ? "Posting…" : "Post request"}
        </button>
        <a href="/requests" className="text-sm text-subtle hover:underline">
          Cancel
        </a>
      </div>
    </form>
  );
}

const fieldBase =
  "mt-1 rounded-md border border-border-strong px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20";
const inputClass = `${fieldBase} bg-surface`;
const selectClass = `${fieldBase} bg-surface text-foreground`;
const optionClass = "bg-surface text-foreground";

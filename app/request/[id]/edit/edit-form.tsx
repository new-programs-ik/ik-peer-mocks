"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { InterviewTypePicker } from "../../interview-type-picker";
import { friendlyTz } from "../../timezone";
import { AvailabilityWindows } from "../../availability-picker";
import {
  MIN_WINDOWS,
  MAX_WINDOWS,
  endsAfter,
  sameWindows,
  windowsToSlots,
  type Window,
} from "../../availability";
import { updateRequestDetails, applyRequestSlotChanges } from "./actions";
import { moderateRequestDescription } from "../../actions";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { DOMAINS } from "@/lib/domains";
import { LEVELS } from "../../levels";
import { RequiredMark, RequiredNote } from "@/components/ui/field";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { tryAction, actionMessage, CONNECTION_MESSAGE } from "@/lib/safe-action";
import { focusFirstError } from "@/lib/focus-error";
import { HelpLink } from "@/components/ui/help-link";


type Prefill = {
  requestId: string;
  tz: string;
  topic: string;
  description: string;
  role_domain: string;
  target_company: string;
  level: string;
  interview_types: string[];
  // The free times still ahead (the ones this form can change).
  windows: Window[];
  // Free times that have already started: not editable, shown as a note.
  startedWindows: Window[];
  startedLabels: string[];
  // When the request expires; a free time added here must end by then.
  expiresAt: string | null;
};

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

const REASONS: Record<string, string> = {
  invalid_slots: "Please check your free times (each at least 90 minutes and in the future).",
  invalid_slot_count: `Add between ${MIN_WINDOWS} and ${MAX_WINDOWS} free times.`,
  slot_in_past: "Times must be in the future.",
  request_not_open: "This request can no longer be edited.",
  not_owner: "This isn't your request.",
  no_learner: "Please sign in again.",
  details_failed: "Couldn't save your changes. Please try again.",
};

const SAVE_FAILED = "Couldn't save your changes. Please try again.";

export default function EditForm({ prefill }: { prefill: Prefill }) {
  const router = useRouter();
  const supabase = createClient();
  const tz = prefill.tz || "UTC";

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
  // A time change is waiting for the owner's "yes" (it undoes other people's plans).
  const [confirmingTimes, setConfirmingTimes] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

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

  // What the request's details are now, as typed in the form.
  const details = () => ({
    topic: topic.trim(),
    description: description.trim() || null,
    role_domain: roleDomain || null,
    target_company: targetCompany.trim() || null,
    level: level || null,
    interview_types: types,
  });

  // Checks the form and works out what changed. Answers null (with the problems
  // on screen and in view) when something needs fixing first.
  function prepare() {
    const errs: { topic?: string; types?: string; windows: Record<number, string>; form?: string } = {
      windows: {},
    };
    if (!topic.trim()) errs.topic = "Please say what you want to practice.";
    if (types.length === 0) errs.types = "Pick at least one interview type.";

    // The free times are only checked when they were changed. Left as they
    // were, nothing about them is saved, so nothing about them can block a
    // change to the topic or the notes.
    const slotsChanged = !sameWindows(windows, prefill.windows);
    let slots: { start: string; end: string }[] = [];
    if (slotsChanged) {
      const converted = windowsToSlots(windows, tz, {
        minStartMs: Date.now(),
        tooSoonMsg: "This time has already started. Remove it and pick a later one.",
      });
      slots = converted.slots;
      errs.windows = converted.errors;
      // A time added here must end before the request expires.
      const expiryMs = prefill.expiresAt ? new Date(prefill.expiresAt).getTime() : null;
      if (expiryMs !== null) {
        windows.forEach((w, i) => {
          const isNew = !prefill.windows.some((p) => sameWindows([p], [w]));
          if (isNew && !errs.windows[i] && endsAfter(w, tz, expiryMs)) {
            errs.windows[i] = "This ends after the request expires. Remove it and pick an earlier time.";
          }
        });
      }
      if (windows.length < MIN_WINDOWS) {
        errs.form = "Add at least one time when you're free.";
      } else if (windows.length > MAX_WINDOWS) {
        errs.form = `You can add up to ${MAX_WINDOWS} free times.`;
      }
    }
    if (errs.topic || errs.types || errs.form || Object.keys(errs.windows).length > 0) {
      setErrors(errs);
      focusFirstError(formRef.current);
      return null;
    }
    setErrors({ windows: {} });

    return { slots, slotsChanged, detailsDiff: detailsChanged() };
  }

  // Shows why a save did not go through, and makes the form usable again.
  function showProblem(form: string) {
    setSaving(false);
    setErrors({ windows: {}, form });
    focusFirstError(formRef.current);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const plan = prepare();
    if (!plan) return;
    if (!plan.slotsChanged && !plan.detailsDiff) {
      router.push("/requests");
      return;
    }

    // Busy from here on, so Save can't be pressed twice while the text is checked.
    setSaving(true);

    // Moderate a changed description (server-side) BEFORE saving either path.
    if (description.trim() && description !== prefill.description) {
      const mod = await tryAction(() => moderateRequestDescription(description.trim(), prefill.requestId));
      if (!mod) return showProblem(CONNECTION_MESSAGE);
      if (!mod.allowed) return showProblem(BLOCKED_MESSAGE);
    }

    if (plan.slotsChanged) {
      // Changing the times undoes other people's plans, so ask first, in the page.
      setSaving(false);
      setConfirmingTimes(true);
      return;
    }

    // Detail-only change.
    const res = await tryAction(() => updateRequestDetails(prefill.requestId, details()));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (!res?.ok) return showProblem(actionMessage(res, REASONS, SAVE_FAILED));
    router.push("/requests?updated=1");
  }

  // Runs once the owner has confirmed the time change.
  async function saveTimes() {
    const plan = prepare(); // checked again: the form may have been touched since
    if (!plan) {
      setConfirmingTimes(false);
      return;
    }
    setSaving(true);
    const res = await tryAction(async () => {
      // Persist detail changes directly first (own-row update; no extra email).
      if (plan.detailsDiff) {
        const { error } = await supabase.from("request").update(details()).eq("id", prefill.requestId);
        if (error) {
          console.error("[request] saving details failed:", error.message);
          return { ok: false, reason: "details_failed" };
        }
      }
      return applyRequestSlotChanges(prefill.requestId, plan.slots);
    });
    if (res && maybeConsentRedirect(res.reason)) return;
    if (!res?.ok) {
      setConfirmingTimes(false);
      return showProblem(actionMessage(res, REASONS, SAVE_FAILED));
    }
    router.push("/requests?updated=1");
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

      <div>
        <label className="block text-sm font-medium">
          What do you want to practice?<RequiredMark />
        </label>
        <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} aria-required aria-invalid={errors.topic ? true : undefined} className={`${inputClass} w-full`} />
        {errors.topic && <p data-field-error className="mt-1 text-xs text-danger">{errors.topic}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium">What do you want to focus on? (optional)</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={2000} className={`${inputClass} w-full resize-y`} />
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
        <InterviewTypePicker roleDomain={roleDomain} value={types} onChange={setTypes} />
        {errors.types && <p data-field-error className="mt-1 text-xs text-danger">{errors.types}</p>}
      </fieldset>

      <div>
        <label className="block text-sm font-medium">
          When are you free? Add 1 to {MAX_WINDOWS} times<RequiredMark />
        </label>
        <p className="mt-1 text-xs text-subtle">
          Times are in your time zone: <span className="font-medium">{friendlyTz(tz)}</span> ({tz}) ·{" "}
          <HelpLink to="faq-free-times">Rules for free times</HelpLink>
        </p>
        <p className="mt-2 rounded-md bg-surface-muted px-3 py-2 text-xs text-muted">
          Changing your free times cancels invitations still waiting and asks anyone already
          booked to pick a new time. Changing only the details just lets them know.
        </p>
        {prefill.startedLabels.length > 0 && (
          <p className="mt-2 rounded-md bg-surface-muted px-3 py-2 text-xs text-muted">
            Already started, so not listed below: {prefill.startedLabels.join("; ")}.{" "}
            {prefill.startedLabels.length === 1 ? "It" : "They"} can&apos;t be changed here; if you change
            your free times, {prefill.startedLabels.length === 1 ? "it is" : "they are"} no longer offered.
          </p>
        )}
        <div className="mt-3">
          <AvailabilityWindows
            windows={windows}
            onChange={setWindows}
            errors={errors.windows}
            tz={tz}
            maxWindows={MAX_WINDOWS}
            latestEnd={prefill.expiresAt}
            fixed={prefill.startedWindows}
          />
        </div>
      </div>

      {(errors.form || errors.topic || errors.types || Object.keys(errors.windows).length > 0) && (
        <p className="text-sm text-danger">Something above needs fixing before this can be saved.</p>
      )}

      {confirmingTimes ? (
        <ConfirmInline
          title="Change the times on this request?"
          body="Invitations and raised hands still waiting on it will be cancelled, and anyone already booked will be asked to pick a new time."
          confirmLabel="Yes, change the times"
          busyLabel="Saving…"
          cancelLabel="Go back"
          busy={saving}
          onConfirm={saveTimes}
          onCancel={() => setConfirmingTimes(false)}
        />
      ) : (
      <div className="flex items-center gap-4 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-6 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:scale-[0.97] disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
        <a href="/requests" className="text-sm text-subtle hover:underline">
          Cancel
        </a>
      </div>
      )}
    </form>
  );
}

const fieldBase =
  "mt-1 rounded-md border border-border-strong px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20";
const inputClass = `${fieldBase} bg-surface`;
const selectClass = `${fieldBase} bg-surface text-foreground`;
const optionClass = "bg-surface text-foreground";

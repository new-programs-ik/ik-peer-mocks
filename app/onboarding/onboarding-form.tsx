"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LANGUAGES,
  RECENT_LEVELS,
  EDUCATION_OPTIONS,
  needsCodingLanguage,
  parseEducation,
} from "./options";
import {
  PILOT_COUNTRIES,
  INDIA_TIMEZONE,
  US_TIMEZONES,
  isTimezoneConsistent,
} from "../request/timezone";
import { normalizeLinkedIn } from "./linkedin";
import { saveProfile } from "./actions";
import {
  DOMAIN_VALUES,
  domainLabel,
  toCanonicalDomain,
  canonicalOrOther,
} from "@/lib/domains";
import { RequiredMark, RequiredNote } from "@/components/ui/field";
import { readableName } from "@/lib/display-name";
import { tryAction, CONNECTION_MESSAGE } from "@/lib/safe-action";
import { focusFirstError } from "@/lib/focus-error";

// Canonical primary-domain taxonomy values (labels rendered via domainLabel).
const DOMAINS = DOMAIN_VALUES as readonly string[];

// The learner fields this form reads/writes (plus id for the update filter and
// the read-only email/cohort/status).
export type Learner = {
  id: string;
  email: string | null;
  cohort: string | null;
  status: string | null;
  full_name: string | null;
  country: string | null;
  timezone: string | null;
  linkedin_url: string | null;
  primary_language: string | null;
  language_skill: number | null;
  total_experience_years: number | null;
  primary_domain: string | null;
  primary_domain_years: number | null;
  secondary_domain: string | null;
  role_domain: string | null;
  wants_switch: boolean | null;
  target_domain: string | null;
  recent_company: string | null;
  recent_title: string | null;
  recent_level: string | null;
  target_companies: string[] | null;
  tech_stack: string[] | null;
  education: string | null;
};

const s = (v: string | null) => v ?? "";
const list = (v: string[] | null) => (v ? v.join(", ") : "");

export default function OnboardingForm({
  learner,
  mode,
  suggestedName,
}: {
  learner: Learner;
  mode: "edit" | "create";
  suggestedName: string | null;
}) {
  const router = useRouter();

  const [form, setForm] = useState({
    // A scrambled imported name is ignored so the sign-in (Google) name is offered.
    full_name: readableName(learner.full_name) ?? (suggestedName ?? ""),
    country: s(learner.country),
    timezone: s(learner.timezone),
    linkedin_url: s(learner.linkedin_url),
    primary_language: s(learner.primary_language),
    language_skill: learner.language_skill === null ? "" : String(learner.language_skill),
    total_experience_years:
      learner.total_experience_years === null ? "" : String(learner.total_experience_years),
    // Resolve any stored value (canonical OR legacy raw text) to a canonical
    // value so the dropdown shows the right option and saving stays canonical.
    primary_domain: learner.primary_domain ? canonicalOrOther(learner.primary_domain) : "",
    primary_domain_years:
      learner.primary_domain_years === null ? "" : String(learner.primary_domain_years),
    secondary_domain: toCanonicalDomain(learner.secondary_domain) ?? "",
    role_domain: toCanonicalDomain(learner.role_domain) ?? "",
    wants_switch: learner.wants_switch === true,
    target_domain: toCanonicalDomain(learner.target_domain) ?? "",
    recent_company: s(learner.recent_company),
    recent_title: s(learner.recent_title),
    recent_level: s(learner.recent_level),
    target_companies: list(learner.target_companies),
    tech_stack: list(learner.tech_stack),
    education: s(learner.education),
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function set(field: string, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  // Country drives timezone: India snaps to IST (its only zone); the US requires
  // picking one of the US zones (clear any stale IST when switching).
  function setCountry(value: string) {
    setForm((f) => {
      let timezone = f.timezone;
      if (value === "India") timezone = INDIA_TIMEZONE;
      else if (value === "United States") {
        const usZones = US_TIMEZONES.map((o) => o.iana);
        timezone = usZones.includes(f.timezone) ? f.timezone : "";
      } else {
        timezone = "";
      }
      return { ...f, country: value, timezone };
    });
    setErrors((e) => ({ ...e, country: "", timezone: "" }));
  }

  // empty string -> null; otherwise non-negative integer or an error
  function numberOrError(value: string, label: string, errs: Record<string, string>, key: string) {
    if (value.trim() === "") return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) {
      errs[key] = `${label} must be a whole number that is 0 or more.`;
      return null;
    }
    return n;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const errs: Record<string, string> = {};
    if (!form.full_name.trim()) errs.full_name = "Full name is required.";
    if (!(PILOT_COUNTRIES as readonly string[]).includes(form.country)) {
      errs.country = "Please choose your country.";
    } else if (!isTimezoneConsistent(form.country, form.timezone)) {
      errs.timezone = "Please choose a time zone that matches your country.";
    }
    if (!normalizeLinkedIn(form.linkedin_url).ok) {
      errs.linkedin_url = "Please add your LinkedIn profile URL to continue.";
    }
    if (needsCodingLanguage(form.primary_domain) && !form.primary_language.trim()) {
      errs.primary_language = "Please choose your primary coding language.";
    }
    if (!form.primary_domain) errs.primary_domain = "Please choose a primary domain.";

    const totalExp = numberOrError(
      form.total_experience_years,
      "Total experience",
      errs,
      "total_experience_years",
    );
    const domainYears = numberOrError(
      form.primary_domain_years,
      "Years in primary domain",
      errs,
      "primary_domain_years",
    );

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      focusFirstError(formRef.current);
      return;
    }
    setErrors({});
    setSaving(true);

    const toList = (v: string) => {
      const items = v.split(",").map((x) => x.trim()).filter(Boolean);
      return items.length > 0 ? items : null;
    };
    const orNull = (v: string) => (v.trim() === "" ? null : v.trim());

    // Authoritative validation + save happen server-side (saveProfile).
    const res = await tryAction(() =>
      saveProfile({
        full_name: form.full_name.trim(),
        country: form.country,
        timezone: form.timezone,
        linkedin_url: form.linkedin_url,
        primary_language: form.primary_language.trim(),
        language_skill: form.language_skill === "" ? null : Number(form.language_skill),
        total_experience_years: totalExp,
        primary_domain: form.primary_domain,
        primary_domain_years: domainYears,
        secondary_domain: form.secondary_domain || null,
        role_domain: form.role_domain || null,
        wants_switch: form.wants_switch,
        target_domain: form.target_domain || null,
        recent_company: orNull(form.recent_company),
        recent_title: orNull(form.recent_title),
        recent_level: orNull(form.recent_level),
        target_companies: toList(form.target_companies),
        tech_stack: toList(form.tech_stack),
        education: orNull(form.education),
      }),
    );

    if (!res || !res.ok) {
      setSaving(false);
      if (!res) setFormError(CONNECTION_MESSAGE); // the call never got an answer
      else if (res.field) setErrors({ [res.field]: res.message });
      else setFormError(res.message);
      focusFirstError(formRef.current);
      return;
    }
    router.push("/home?updated=1");
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="w-full max-w-lg space-y-5" noValidate>
      {formError && (
        <p
          role="alert"
          tabIndex={-1}
          className="rounded-md border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger outline-none"
        >
          {formError}
        </p>
      )}

      <RequiredNote />

      {/* Read-only, managed by IK */}
      <div className="rounded-md border border-border bg-surface-muted p-4 text-sm">
        <p className="text-subtle">Managed by IK (read-only):</p>
        <p className="mt-1">
          <span className="font-medium">Email:</span> {learner.email ?? "—"}
          <span className="ml-4 font-medium">Cohort:</span> {learner.cohort ?? "—"}
        </p>
      </div>

      <Text label="Full name" field="full_name" value={form.full_name} set={set} error={errors.full_name} required />

      <Field label="Country" error={errors.country} required htmlFor="pf-country">
        <select {...controlProps("country", errors.country)} value={form.country} onChange={(e) => setCountry(e.target.value)} aria-required className={selectClass}>
          <option className={optionClass} value="">Select…</option>
          {PILOT_COUNTRIES.map((c) => (
            <option key={c} className={optionClass} value={c}>{c}</option>
          ))}
        </select>
      </Field>

      <Field label="Time zone" error={errors.timezone} required htmlFor="pf-timezone">
        {form.country === "India" ? (
          <div className="mt-1 rounded-md border border-border-strong bg-surface-muted px-3 py-2 text-sm">
            IST — India (Kolkata)
            <span className="ml-2 text-xs text-subtle">set automatically</span>
          </div>
        ) : form.country === "United States" ? (
          <select {...controlProps("timezone", errors.timezone)} value={form.timezone} onChange={(e) => set("timezone", e.target.value)} aria-required className={selectClass}>
            <option className={optionClass} value="">Select your US time zone…</option>
            {US_TIMEZONES.map((o) => (
              <option key={o.iana} className={optionClass} value={o.iana}>{o.label}</option>
            ))}
          </select>
        ) : (
          <p className="mt-1 text-sm text-subtle">Choose your country first.</p>
        )}
      </Field>

      <div data-tour="profile-linkedin">
        <Text
          label="LinkedIn profile URL"
          field="linkedin_url"
          value={form.linkedin_url}
          set={set}
          error={errors.linkedin_url}
          required
        />
      </div>

      <SelectField
        label={
          needsCodingLanguage(form.primary_domain)
            ? "Primary coding language"
            : "Primary coding language (optional for your role)"
        }
        field="primary_language"
        value={form.primary_language}
        set={set}
        options={LANGUAGES}
        error={errors.primary_language}
        required={needsCodingLanguage(form.primary_domain)}
        allowBlank={!needsCodingLanguage(form.primary_domain)}
      />

      <Field label="How strong are you in that language?">
        <select
          value={form.language_skill}
          onChange={(e) => set("language_skill", e.target.value)}
          className={selectClass}
        >
          <option className={optionClass} value="">—</option>
          <option className={optionClass} value="1">1 — Beginner</option>
          <option className={optionClass} value="2">2 — Comfortable</option>
          <option className={optionClass} value="3">3 — Strong</option>
          <option className={optionClass} value="4">4 — Expert</option>
        </select>
      </Field>

      {/* The fields matching runs on (marked for the page tour). */}
      <div data-tour="profile-match" className="space-y-5">
      <NumberField
        label="Total work experience (years)"
        field="total_experience_years"
        value={form.total_experience_years}
        set={set}
        error={errors.total_experience_years}
      />

      <SelectField
        label="Primary domain"
        field="primary_domain"
        value={form.primary_domain}
        set={set}
        options={DOMAINS}
        labelFor={domainLabel}
        error={errors.primary_domain}
        required
      />
      <NumberField
        label="Years in primary domain"
        field="primary_domain_years"
        value={form.primary_domain_years}
        set={set}
        error={errors.primary_domain_years}
      />
      <SelectField label="Secondary domain" field="secondary_domain" value={form.secondary_domain} set={set} options={DOMAINS} labelFor={domainLabel} allowBlank />
      <SelectField label="Primary domain of recent role" field="role_domain" value={form.role_domain} set={set} options={DOMAINS} labelFor={domainLabel} allowBlank />
      </div>

      <Field label="Interested in switching domains?">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.wants_switch}
            onChange={(e) => set("wants_switch", e.target.checked)}
            className="h-4 w-4"
          />
          Yes, I want to switch domains
        </label>
      </Field>
      <SelectField label="Target domain (if switching)" field="target_domain" value={form.target_domain} set={set} options={DOMAINS} labelFor={domainLabel} allowBlank />

      <Text label="Most recent company" field="recent_company" value={form.recent_company} set={set} />
      <Text label="Title at this company" field="recent_title" value={form.recent_title} set={set} />
      <SelectField
        label="Level of this role"
        field="recent_level"
        value={form.recent_level}
        set={set}
        options={RECENT_LEVELS}
        allowBlank
      />

      <Text label="Target companies (comma-separated)" field="target_companies" value={form.target_companies} set={set} />
      <Text label="Tech stack (comma-separated)" field="tech_stack" value={form.tech_stack} set={set} />
      <Field label="Formal training / education (pick all that apply)">
        <EducationPicker value={form.education} onChange={(v) => set("education", v)} />
      </Field>

      {(formError || Object.values(errors).some(Boolean)) && (
        <p className="text-sm text-danger">Something above needs fixing before this can be saved.</p>
      )}

      <div className="flex items-center gap-4 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-6 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:scale-[0.97] disabled:opacity-50"
        >
          {saving ? "Saving…" : mode === "create" ? "Create profile" : "Confirm profile"}
        </button>
        {/* A first-time profile can't be skipped (Home would send them straight
            back here), so there is nothing to cancel to: the way out is "Sign
            out" at the top. When editing, Cancel returns to Settings. */}
        {mode === "edit" && (
          <Link href="/settings" className="text-sm text-subtle hover:underline">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}

// ---- shared styling ----
const fieldBase =
  "mt-1 w-full rounded-md border border-border-strong px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20";
const inputClass = `${fieldBase} bg-surface`;
// Explicit background + text color so the open dropdown menu and its options are
// always readable (fixes white-on-white options).
const selectClass = `${fieldBase} bg-surface text-foreground`;
const optionClass = "bg-surface text-foreground";

// Multi-select chips for education. Stored as a comma-separated string (the
// export's format); stored parts that aren't in the list stay selectable.
function EducationPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const selected = parseEducation(value);
  const options = [...EDUCATION_OPTIONS, ...selected.filter((s) => !EDUCATION_OPTIONS.includes(s))];
  function toggle(opt: string) {
    const next = selected.includes(opt) ? selected.filter((s) => s !== opt) : [...selected, opt];
    onChange(next.join(", "));
  }
  return (
    <div className="mt-1 flex flex-wrap gap-2">
      {options.map((opt) => {
        const on = selected.includes(opt);
        return (
          <button
            key={opt}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(opt)}
            className={
              on
                ? "rounded-md border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-on-primary transition-colors"
                : "rounded-md border border-border-strong bg-surface px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
            }
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

// ---- small presentational helpers ----
function Field({
  label,
  error,
  required,
  htmlFor,
  children,
}: {
  label: string;
  error?: string;
  required?: boolean;
  // The id of the control this label names, so tapping the label focuses the
  // control and screen readers read the two together.
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {label}
        {required && <RequiredMark />}
      </label>
      {children}
      {error && (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} data-field-error className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

// What a control needs so its label, its error and assistive tech line up.
function controlProps(field: string, error?: string) {
  return {
    id: `pf-${field}`,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": error ? `pf-${field}-error` : undefined,
  };
}

type SetFn = (field: string, value: string | boolean) => void;

function Text({
  label,
  field,
  value,
  set,
  error,
  required,
}: {
  label: string;
  field: string;
  value: string;
  set: SetFn;
  error?: string;
  required?: boolean;
}) {
  return (
    <Field label={label} error={error} required={required} htmlFor={`pf-${field}`}>
      <input
        type="text"
        {...controlProps(field, error)}
        value={value}
        onChange={(e) => set(field, e.target.value)}
        aria-required={required || undefined}
        className={inputClass}
      />
    </Field>
  );
}

function NumberField({
  label,
  field,
  value,
  set,
  error,
}: {
  label: string;
  field: string;
  value: string;
  set: SetFn;
  error?: string;
}) {
  return (
    <Field label={label} error={error} htmlFor={`pf-${field}`}>
      <input
        type="number"
        {...controlProps(field, error)}
        min={0}
        value={value}
        onChange={(e) => set(field, e.target.value)}
        className={inputClass}
      />
    </Field>
  );
}

// Generic single-select. If the stored value isn't in `options`, it's preserved
// by prepending it as a selectable option (so existing data is never lost).
function SelectField({
  label,
  field,
  value,
  set,
  options,
  error,
  allowBlank,
  labelFor,
  required,
}: {
  label: string;
  field: string;
  value: string;
  set: SetFn;
  options: readonly string[];
  error?: string;
  allowBlank?: boolean;
  // Optional value -> display label (e.g. canonical domain labels). Defaults to
  // showing the value itself.
  labelFor?: (v: string) => string;
  required?: boolean;
}) {
  const opts = value && !options.includes(value) ? [value, ...options] : options;
  const show = labelFor ?? ((v: string) => v);
  return (
    <Field label={label} error={error} required={required} htmlFor={`pf-${field}`}>
      <select
        {...controlProps(field, error)}
        value={value}
        onChange={(e) => set(field, e.target.value)}
        aria-required={required || undefined}
        className={selectClass}
      >
        {allowBlank ? (
          <option className={optionClass} value="">
            —
          </option>
        ) : (
          value === "" && (
            <option className={optionClass} value="">
              Select…
            </option>
          )
        )}
        {opts.map((o) => (
          <option key={o} className={optionClass} value={o}>
            {show(o)}
          </option>
        ))}
      </select>
    </Field>
  );
}

"use client";

import { useState } from "react";
import { cn } from "@/components/ui/cn";
import { pop } from "@/lib/motion";
import { INTERVIEW_TYPES, interviewTypeLabel, typesForDomain } from "./interview-types";

// Tappable chips for the interview types that fit the chosen role. Anything
// already selected stays visible even if the role changes (nothing disappears
// silently); "Show all types" reveals the full list for edge cases.
export function InterviewTypePicker({
  roleDomain,
  value,
  onChange,
}: {
  roleDomain: string | null;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const offered = showAll ? INTERVIEW_TYPES : typesForDomain(roleDomain);
  const offeredValues = new Set(offered.map((t) => t.value));
  // Selected types the current list doesn't include (role changed, or a legacy value).
  const extra = value.filter((v) => !offeredValues.has(v)).map((v) => ({ value: v, label: interviewTypeLabel(v) }));
  const chips = [...offered, ...extra];
  const isFullList = offered.length === INTERVIEW_TYPES.length;

  function toggle(v: string) {
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  }

  const hint = showAll
    ? "Showing every interview type."
    : isFullList
      ? "Pick a role above to see just its rounds."
      : "Showing the rounds for the role you picked above.";

  return (
    <div>
      <p className="mt-0.5 text-xs text-subtle">{hint}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {chips.map((t) => {
          const on = value.includes(t.value);
          return (
            <button
              key={t.value}
              type="button"
              aria-pressed={on}
              onClick={(e) => {
                if (!on) pop(e.currentTarget);
                toggle(t.value);
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium",
                "transition-[color,background-color,border-color,scale] duration-150 active:scale-[0.93]",
                on
                  ? "border-primary bg-primary text-on-primary"
                  : "border-border-strong bg-surface text-foreground hover:border-foreground/40 hover:bg-surface-muted",
              )}
            >
              {on && (
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z"
                    clipRule="evenodd"
                  />
                </svg>
              )}
              {t.label}
            </button>
          );
        })}
      </div>
      {(!isFullList || showAll) && (
        <button
          type="button"
          onClick={() => setShowAll((s) => !s)}
          className="mt-2 text-sm font-medium text-primary hover:underline"
        >
          {showAll ? "Show types for this role only" : "Show all types"}
        </button>
      )}
    </div>
  );
}

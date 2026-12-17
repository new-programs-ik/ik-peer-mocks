"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { sendProductFeedback } from "@/app/feedback/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { RequiredMark, RequiredNote } from "@/components/ui/field";
import { InlineMessage } from "@/components/ui/inline-message";
import { focusFirstError } from "@/lib/focus-error";
import { pop } from "@/lib/motion";
import {
  DAILY_LIMIT,
  FEEDBACK_KINDS,
  FEEDBACK_OPEN_EVENT,
  KIND_LABEL,
  MESSAGE_MAX,
  RATINGS,
  feedbackProblems,
  type FeedbackKind,
  type FeedbackProblem,
} from "@/lib/product-feedback";
import { actionMessage, tryAction } from "@/lib/safe-action";

const FIELD_ERRORS: Record<FeedbackProblem, string> = {
  rating: "Pick a number from 1 to 5.",
  kinds: "Pick at least one.",
  message: "Write a few words.",
  too_long: `Keep it to ${MESSAGE_MAX.toLocaleString("en-US")} characters or fewer.`,
};

const SEND_ERRORS: Record<string, string> = {
  ...FIELD_ERRORS,
  too_many: `You've sent ${DAILY_LIMIT} messages in the last 24 hours. Please try again tomorrow.`,
  no_learner: "Please sign in again, then send it.",
};

const RATING_WORDS: Record<number, string> = { 1: "not well", 5: "really well" };

// One choice in a row of chips: a real radio button, or a real tick-box when
// several may be picked (keyboard and screen readers get the usual controls),
// drawn like the app's other chips.
function Choice({
  name,
  multiple = false,
  checked,
  onPick,
  label,
  srLabel,
  describedBy,
  className,
}: {
  name: string;
  multiple?: boolean;
  checked: boolean;
  onPick: () => void;
  label: string;
  srLabel?: string;
  describedBy?: string;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "inline-flex cursor-pointer items-center justify-center rounded-md border px-3 py-2 text-sm font-medium",
        "transition-[color,background-color,border-color] duration-150",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface",
        checked
          ? "border-primary bg-primary text-on-primary"
          : "border-border-strong bg-surface text-foreground hover:border-foreground/40 hover:bg-surface-muted",
        className,
      )}
    >
      <input
        type={multiple ? "checkbox" : "radio"}
        name={name}
        checked={checked}
        onChange={(e) => {
          if (e.currentTarget.checked) pop(e.currentTarget.parentElement);
          onPick();
        }}
        aria-label={srLabel}
        aria-describedby={describedBy}
        className="sr-only"
      />
      {label}
    </label>
  );
}

// Focusable from code, so a failed send can put the keyboard on the message.
function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} data-field-error tabIndex={-1} className="mt-1.5 text-sm text-danger outline-none">
      {children}
    </p>
  );
}

// "Send feedback": one form for the whole app, in a dialog over the page the
// person is on (the page is sent with it). The buttons that open it
// (send-feedback-button.tsx) send FEEDBACK_OPEN_EVENT. Closing it keeps the
// draft; once a message has gone, the next one starts fresh.
export function FeedbackDialog({ email }: { email: string | null }) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const thanksRef = useRef<HTMLParagraphElement>(null);

  const [page, setPage] = useState<string | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [kinds, setKinds] = useState<FeedbackKind[]>([]);
  const [message, setMessage] = useState("");
  const [contactOk, setContactOk] = useState(false);
  // After a first try at sending, each field says what's missing, as it changes.
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const problems = tried ? feedbackProblems({ rating, kinds, message }) : [];
  const bad = (p: FeedbackProblem) => problems.includes(p);
  const messageProblem = bad("message") ? "message" : bad("too_long") ? "too_long" : null;

  useEffect(() => {
    function open() {
      const dialog = dialogRef.current;
      if (!dialog || dialog.open) return;
      setPage(window.location.pathname);
      setError(null);
      dialog.showModal();
      // The title, not the close button: a screen reader starts at the top.
      titleRef.current?.focus();
    }
    window.addEventListener(FEEDBACK_OPEN_EVENT, open);
    return () => window.removeEventListener(FEEDBACK_OPEN_EVENT, open);
  }, []);

  useEffect(() => {
    if (sent) thanksRef.current?.focus();
  }, [sent]);

  function close() {
    dialogRef.current?.close();
  }

  function startOver() {
    setRating(null);
    setKinds([]);
    setMessage("");
    setContactOk(false);
    setTried(false);
    setError(null);
    setSent(false);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    setTried(true);
    setError(null);
    if (feedbackProblems({ rating, kinds, message }).length > 0) {
      focusFirstError(formRef.current);
      return;
    }
    setSending(true);
    const res = await tryAction(() => sendProductFeedback({ rating, kinds, message, page, contactOk }));
    setSending(false);
    if (res?.ok) {
      setSent(true);
      return;
    }
    setError(actionMessage(res, SEND_ERRORS, "Couldn't send it. Please try again."));
    focusFirstError(formRef.current);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => {
        // Escape while it is being sent would hide the answer.
        if (sending) e.preventDefault();
      }}
      onClose={() => {
        if (sent) startOver();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-md border border-border bg-surface p-0 text-foreground shadow-pop backdrop:bg-[#0b1a2b]/60"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id={`${id}-title`}
              ref={titleRef}
              tabIndex={-1}
              className="font-display text-xl font-semibold tracking-tight text-foreground outline-none"
            >
              Send feedback
            </h2>
            {!sent && (
              <p className="mt-1 text-sm text-muted">Tell the IK team what to improve, or what&apos;s working well.</p>
            )}
          </div>
          <button
            type="button"
            onClick={close}
            disabled={sending}
            aria-label="Close"
            className="-mr-1.5 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-foreground disabled:opacity-50"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {sent ? (
          <div className="mt-5">
            <div className="flex items-center gap-3">
              <svg viewBox="0 0 52 52" className="booked-tick h-10 w-10 shrink-0" aria-hidden="true">
                <circle cx="26" cy="26" r="23" />
                <path d="M15 27l8 8 15-17" />
              </svg>
              <p ref={thanksRef} tabIndex={-1} role="status" className="font-display text-lg font-semibold text-foreground outline-none">
                Thanks, we read every message.
              </p>
            </div>
            {contactOk && (
              <p className="mt-2 text-sm text-muted">
                If we have a question, we&apos;ll write to {email ?? "you"}.
              </p>
            )}
            <div className="mt-6">
              <Button type="button" size="sm" onClick={close}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <form ref={formRef} onSubmit={submit} noValidate className="mt-4 space-y-5">
            <RequiredNote />

            <div
              role="radiogroup"
              tabIndex={-1}
              aria-labelledby={`${id}-rating`}
              aria-required="true"
              aria-invalid={bad("rating") || undefined}
              aria-describedby={bad("rating") ? `${id}-rating-error` : undefined}
              className="outline-none"
            >
              <p id={`${id}-rating`} className="text-sm font-semibold text-foreground">
                How is IK Peer Mocks going for you?
                <RequiredMark />
              </p>
              <div className="mt-2 grid max-w-xs grid-cols-5 gap-2">
                {RATINGS.map((n) => (
                  <Choice
                    key={n}
                    name={`${id}-rating-choice`}
                    checked={rating === n}
                    onPick={() => setRating(n)}
                    label={String(n)}
                    srLabel={`${n} out of 5${RATING_WORDS[n] ? `, ${RATING_WORDS[n]}` : ""}`}
                  />
                ))}
              </div>
              <div className="mt-1 flex max-w-xs justify-between text-xs text-subtle" aria-hidden="true">
                <span>Not well</span>
                <span>Really well</span>
              </div>
              {bad("rating") && <FieldError id={`${id}-rating-error`}>{FIELD_ERRORS.rating}</FieldError>}
            </div>

            {/* Several may apply to one message: tick-boxes, at least one. */}
            <div role="group" aria-labelledby={`${id}-kinds`} aria-describedby={`${id}-kinds-hint`}>
              <p id={`${id}-kinds`} className="text-sm font-semibold text-foreground">
                What is it about?
                <RequiredMark />
              </p>
              <p id={`${id}-kinds-hint`} className="text-xs text-subtle">
                Pick any that fit.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {FEEDBACK_KINDS.map((k) => (
                  <Choice
                    key={k}
                    multiple
                    name={`${id}-kinds-choice`}
                    checked={kinds.includes(k)}
                    onPick={() => setKinds((now) => (now.includes(k) ? now.filter((x) => x !== k) : [...now, k]))}
                    label={KIND_LABEL[k]}
                    describedBy={bad("kinds") ? `${id}-kinds-error` : undefined}
                  />
                ))}
              </div>
              {bad("kinds") && <FieldError id={`${id}-kinds-error`}>{FIELD_ERRORS.kinds}</FieldError>}
            </div>

            <div>
              <label htmlFor={`${id}-message`} className="text-sm font-semibold text-foreground">
                Tell us more
                <RequiredMark />
              </label>
              <textarea
                id={`${id}-message`}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                maxLength={MESSAGE_MAX}
                required
                aria-required="true"
                aria-invalid={messageProblem ? true : undefined}
                aria-describedby={messageProblem ? `${id}-message-error` : `${id}-message-count`}
                placeholder="What happened, what would help, or what you liked."
                className="mt-2 block w-full resize-y rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <div className="flex items-start justify-between gap-3">
                {messageProblem ? (
                  <FieldError id={`${id}-message-error`}>{FIELD_ERRORS[messageProblem]}</FieldError>
                ) : (
                  <span />
                )}
                <p id={`${id}-message-count`} className="num mt-1.5 shrink-0 text-xs text-subtle">
                  {message.length.toLocaleString("en-US")} / {MESSAGE_MAX.toLocaleString("en-US")}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <input
                id={`${id}-contact`}
                type="checkbox"
                checked={contactOk}
                onChange={(e) => setContactOk(e.target.checked)}
                aria-describedby={email ? `${id}-contact-hint` : undefined}
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <div>
                <label htmlFor={`${id}-contact`} className="text-sm text-foreground">
                  It&apos;s OK to contact me about this
                </label>
                {email && (
                  <p id={`${id}-contact-hint`} className="text-xs text-subtle">
                    We&apos;d write to {email}.
                  </p>
                )}
              </div>
            </div>

            <p className="text-xs text-subtle">Only the IK team reads this, and it&apos;s linked to your account.</p>

            <InlineMessage>{error}</InlineMessage>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={sending}>
                {sending ? "Sending…" : "Send feedback"}
              </Button>
              <Button type="button" variant="subtle" onClick={close} disabled={sending}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

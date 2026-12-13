"use client";

import { useEffect, useRef } from "react";
import { Button } from "./button";
import { InlineMessage } from "./inline-message";
import { Reveal } from "@/components/motion/reveal";

// An "are you sure?" step shown in the page (never a browser pop-up): what is
// about to happen, what it means, a clearly labelled way out. Used for anything
// that can't simply be undone. When it opens, focus moves to it so keyboard and
// screen-reader users land on the question instead of losing their place. It
// slides open (Reveal) rather than popping in.
export function ConfirmInline({
  title,
  body,
  confirmLabel,
  busyLabel,
  cancelLabel = "Keep it",
  tone = "danger",
  busy = false,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  body?: React.ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  cancelLabel?: string;
  // "danger" for a destructive step, "primary" for one that is just weighty.
  tone?: "danger" | "primary";
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <Reveal className="w-full">
    <div role="group" aria-label={title} className="w-full rounded-md border border-border bg-surface-muted p-3 text-left">
      <p ref={titleRef} tabIndex={-1} className="text-sm font-medium text-foreground outline-none">
        {title}
      </p>
      {body && <div className="mt-1 text-xs text-muted">{body}</div>}
      <InlineMessage className="mt-2">{error}</InlineMessage>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="button" variant={tone} size="sm" onClick={onConfirm} disabled={busy}>
          {busy ? (busyLabel ?? "Working…") : confirmLabel}
        </Button>
        <Button type="button" variant="subtle" size="sm" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </Button>
      </div>
    </div>
    </Reveal>
  );
}

"use client";

import { useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { shake } from "@/lib/motion";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/ui/inline-message";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The sign-in service's own wording is technical. Say what to do instead.
function linkProblem(error: { status?: number; message?: string }): string {
  const text = (error.message ?? "").toLowerCase();
  if (error.status === 429 || text.includes("rate limit") || text.includes("security purposes")) {
    return "You've asked for a few links already. Wait a minute, then try again.";
  }
  return "We couldn't send the link just now. Try again, or continue with Google.";
}

// Combined sign-in: "Continue with Google" OR a passwordless email magic link.
// Both land on /auth/callback -> /home, which runs the SAME resolve-or-create
// setup, so either method reaches the one account for that email.
export default function SignInButton() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  async function continueWithGoogle() {
    setGoogleBusy(true);
    setStatus("idle");
    setMsg(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      // When it works the browser leaves for Google, so the button stays busy.
      if (!error) return;
      console.error("[sign-in] google:", error.message);
    } catch (err) {
      console.error("[sign-in] google:", err);
    }
    setGoogleBusy(false);
    setStatus("error");
    setMsg("Couldn't open Google sign-in. Check your connection and try again.");
  }

  async function sendLink(e?: React.FormEvent) {
    e?.preventDefault();
    // Magic-link inherently verifies the address; normalize to match how the
    // resolve-or-create keys emails (trim + lowercase).
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      setStatus("error");
      setMsg("Please enter a valid email address.");
      // Put the keyboard back on the field and shake it once.
      emailRef.current?.focus();
      shake(emailRef.current);
      return;
    }
    setEmail(normalized);
    setStatus("sending");
    setMsg(null);
    let problem: { status?: number; message?: string } | null = null;
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: normalized,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      problem = error;
    } catch (err) {
      problem = { message: String(err) };
    }
    if (problem) {
      console.error("[sign-in] email link:", problem.message);
      setStatus("error");
      setMsg(linkProblem(problem));
    } else {
      setStatus("sent");
    }
  }

  // "Check your inbox" confirmation state.
  if (status === "sent") {
    return (
      <div className="mt-8 w-full max-w-sm text-center">
        <div className="rounded-md border border-border bg-surface p-6">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m3 7 9 6 9-6" />
            </svg>
          </div>
          <h2 className="mt-3 text-base font-semibold text-foreground">Check your inbox</h2>
          <p className="mt-1 text-sm text-muted">
            We sent a sign-in link to <span className="font-medium text-foreground">{email}</span>.
            Click it to continue. The link can take a minute to arrive.
          </p>
          <div className="mt-5 flex flex-col items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => sendLink()}>
              Resend link
            </Button>
            <button
              type="button"
              onClick={() => {
                setStatus("idle");
                setMsg(null);
              }}
              className="text-sm text-subtle transition-colors hover:text-foreground"
            >
              Use a different email
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8 w-full max-w-sm">
      <Button variant="secondary" className="w-full" onClick={continueWithGoogle} disabled={googleBusy}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
          <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z" />
        </svg>
        {googleBusy ? "Opening Google…" : "Continue with Google"}
      </Button>

      <div className="my-4 flex items-center gap-3 text-xs text-subtle">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={sendLink} className="space-y-2" noValidate>
        <label htmlFor="signin-email" className="sr-only">Email address (required)</label>
        <input
          id="signin-email"
          ref={emailRef}
          type="email"
          required
          aria-required
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (status === "error") {
              setStatus("idle");
              setMsg(null);
            }
          }}
          className="h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-primary/30"
        />
        <Button type="submit" variant="primary" className="w-full" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Send me a sign-in link"}
        </Button>
      </form>

      {status === "error" && <InlineMessage className="mt-2">{msg}</InlineMessage>}
      <p className="mt-3 text-center text-xs text-subtle">
        No password needed — we&apos;ll email you a secure sign-in link.
      </p>
    </div>
  );
}

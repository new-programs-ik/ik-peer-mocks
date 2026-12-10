"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonClasses } from "@/components/ui/button";
import { joinCohortAction } from "./actions";

export function JoinCohortButton({
  code,
  by,
  mode,
  cohortName,
  currentName,
}: {
  code: string;
  by: string | null;
  mode: "join" | "move" | "already";
  cohortName: string;
  currentName: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (mode === "already") {
    return (
      <div className="mt-6">
        <p className="text-sm text-muted">You&apos;re already in {cohortName}.</p>
        <Link href="/home" className={`${buttonClasses("primary", "lg")} mt-4 w-full`}>
          Go to your home
        </Link>
      </div>
    );
  }

  async function go() {
    setBusy(true);
    setMsg(null);
    const r = await joinCohortAction(code, by, mode === "move");
    setBusy(false);
    if (r.ok) router.push("/home?joined=1");
    else setMsg(r.message ?? "Couldn't join. Please try again.");
  }

  return (
    <div className="mt-6">
      {mode === "move" && (
        <p className="mb-4 text-sm text-muted">
          You&apos;re in <strong className="text-foreground">{currentName ?? "another cohort"}</strong> now. You can
          be in one cohort at a time.
        </p>
      )}
      <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={go}>
        {busy ? "Joining…" : mode === "move" ? `Move to ${cohortName}` : `Join ${cohortName}`}
      </Button>
      {mode === "move" && (
        <Link href="/home" className={`${buttonClasses("secondary", "lg")} mt-3 w-full`}>
          Stay in {currentName ?? "my cohort"}
        </Link>
      )}
      {msg && <p className="mt-3 text-sm text-danger">{msg}</p>}
    </div>
  );
}

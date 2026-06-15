"use client";

import { useState } from "react";
import { loadMatches } from "../matches/actions";
import { MatchesResults } from "../matches/match-card";
import { MatchesSkeleton } from "../matches/matches-skeleton";
import { Button } from "@/components/ui/button";
import type { LoadResult } from "../matches/types";

const PAGE = 5;
const MAX_REVEALS = 2; // top 5 + 2 reveals = up to 15 shown

function asOf(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

// Per-request "View suggestions" expander. Loads that request's ranked list on
// demand (cached; <24h served without recompute). Shows the top 5, then reveals
// ranks 6–10 and 11–15 in place (cap 2) so earlier tiers stay reviewable.
export function SuggestionsPanel({ requestId }: { requestId: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<LoadResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [reveals, setReveals] = useState(0);

  async function load(force = false) {
    setLoading(true);
    setReveals(0); // a fresh ranking generation resets the reveal back to top 5
    const res = await loadMatches(requestId, force);
    setResult(res);
    setLoading(false);
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !result) void load(false);
  }

  return (
    <div>
      <Button variant={open ? "secondary" : "primary"} size="sm" onClick={toggle}>
        {open ? "Hide suggestions" : "View suggestions"}
      </Button>

      {open && (
        <div className="mt-3">
          {loading && !result ? (
            <MatchesSkeleton />
          ) : !result ? null : !result.ok ? (
            <p className="text-sm text-muted">
              {result.kind === "not_found"
                ? "Couldn't load suggestions for this request."
                : result.message}
            </p>
          ) : (
            (() => {
              const total = result.matches.length;
              const shown = Math.min(total, PAGE + reveals * PAGE);
              const visible = result.matches.slice(0, shown);
              const canReveal = reveals < MAX_REVEALS && shown < total;
              const exhaustedNote = total > PAGE && !canReveal;
              return (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-subtle">
                      {result.source === "ai" ? "Ranked by AI" : "Ranked automatically"} · as of{" "}
                      {asOf(result.computedAt)}
                    </p>
                    <Button variant="subtle" size="sm" onClick={() => load(true)} disabled={loading}>
                      {loading ? "Refreshing…" : "Refresh suggestions"}
                    </Button>
                  </div>

                  <MatchesResults matches={visible} requestId={requestId} />

                  {canReveal && (
                    <div className="mt-4 flex justify-center">
                      <Button variant="secondary" size="sm" onClick={() => setReveals((r) => r + 1)}>
                        Show next {Math.min(PAGE, total - shown)}
                      </Button>
                    </div>
                  )}
                  {exhaustedNote && (
                    <p className="mt-4 text-center text-xs text-subtle">No more matches to show.</p>
                  )}
                </>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}

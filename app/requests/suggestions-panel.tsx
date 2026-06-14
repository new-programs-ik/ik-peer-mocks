"use client";

import { useState } from "react";
import { loadMatches } from "../matches/actions";
import { MatchesResults } from "../matches/match-card";
import { MatchesSkeleton } from "../matches/matches-skeleton";
import { Button } from "@/components/ui/button";
import type { LoadResult } from "../matches/types";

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

// Per-request "View suggestions" expander. Loads that request's ranked matches
// on demand (cached; <24h served without recompute), with a manual Refresh.
export function SuggestionsPanel({ requestId }: { requestId: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<LoadResult | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(force = false) {
    setLoading(true);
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
    <div className="mt-4 border-t border-border pt-4">
      <Button variant="secondary" size="sm" onClick={toggle}>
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
              <MatchesResults matches={result.matches} requestId={requestId} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { loadSuggestionTiers } from "../matches/actions";
import { MatchesResults } from "../matches/match-card";
import { MatchesSkeleton } from "../matches/matches-skeleton";
import { Button } from "@/components/ui/button";
import { compareSuggestions } from "@/lib/matching/cohort-order";
import type { TieredResult } from "../matches/types";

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

// Per-request "View suggestions" expander. Tiers load LAZILY: opening computes
// only the top 5; "Show next 5" computes the next tier (ranks 6–10, then 11–15)
// on demand. All revealed tiers stay in one scrolling list, kept in score order
// (see `visible`). No manual refresh — the cache auto-invalidates on edit and
// recomputes when >24h stale.
export function SuggestionsPanel({ requestId }: { requestId: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<TieredResult | null>(null);
  const [loading, setLoading] = useState(false); // initial open
  const [revealing, setRevealing] = useState(false); // a "next tier" in flight

  async function fetchTiers(wantTiers: number, kind: "open" | "reveal") {
    if (kind === "open") setLoading(true);
    else setRevealing(true);
    const res = await loadSuggestionTiers(requestId, wantTiers);
    setResult(res);
    setLoading(false);
    setRevealing(false);
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !result) void fetchTiers(1, "open");
  }

  // Each "Show next 5" batch is scored by its own AI pass, so a later card can
  // outscore an earlier one. Re-sort the whole list with the same fixed rules the
  // matching engine uses (pilot partners, then role/cohort group, then score).
  const visible =
    result && result.ok
      ? result.tiers
          .flat()
          // Pilot partners first, then role/cohort group, then score (fixed rules).
          .sort(compareSuggestions)
      : [];
  const tierCount = result && result.ok ? result.tiers.length : 0;

  return (
    <div>
      <Button variant={open ? "secondary" : "primary"} size="sm" onClick={toggle}>
        {open ? "Hide suggestions" : "View suggestions"}
      </Button>

      {/* Once loaded, the list stays mounted while hidden: each card remembers
          whether you invited that person, and unmounting would forget it. */}
      {(open || result) && (
        <div className="mt-3" hidden={!open}>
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
              <p className="text-xs text-subtle">
                {result.source === "ai" ? "Ranked by AI" : "Ranked automatically"} · as of{" "}
                {asOf(result.computedAt)}
              </p>

              <MatchesResults matches={visible} requestId={requestId} invited={result.invited} />

              {result.canRevealMore ? (
                <div className="mt-4 flex justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => fetchTiers(tierCount + 1, "reveal")}
                    disabled={revealing}
                  >
                    {revealing ? "Finding more…" : "Show next 5"}
                  </Button>
                </div>
              ) : (
                visible.length > 5 && (
                  <p className="mt-4 text-center text-xs text-subtle">No more matches to show.</p>
                )
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

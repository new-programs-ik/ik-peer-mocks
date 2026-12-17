"use client";

import { useState } from "react";
import { loadSuggestionTiers } from "../matches/actions";
import { MatchesResults } from "../matches/match-card";
import { MatchesSkeleton } from "../matches/matches-skeleton";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/ui/inline-message";
import { tryAction, CONNECTION_MESSAGE } from "@/lib/safe-action";
import { compareSuggestions } from "@/lib/matching/cohort-order";
import { HelpLink } from "@/components/ui/help-link";
import { Collapse } from "@/components/ui/collapse";
import { useGlide } from "@/components/motion/use-glide";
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
  // "Show next 5" failed while cards are already on screen.
  const [revealProblem, setRevealProblem] = useState<string | null>(null);
  // "Show next 5" has been used at least once (so "no more" is worth saying
  // even when the list is short).
  const [askedForMore, setAskedForMore] = useState(false);
  const panelId = `suggestions-${requestId}`;
  // When the next batch is sorted in, cards glide to their new places.
  const { ref: glideRef, snapshot: noteCardPlaces } = useGlide<HTMLDivElement>();

  async function fetchTiers(wantTiers: number, kind: "open" | "reveal") {
    if (kind === "open") setLoading(true);
    else setRevealing(true);
    setRevealProblem(null);
    const res = await tryAction(() => loadSuggestionTiers(requestId, wantTiers));
    setLoading(false);
    setRevealing(false);
    if (res?.ok) {
      // Note where each card is now, just before the list changes.
      if (kind === "reveal") {
        noteCardPlaces();
        setAskedForMore(true);
      }
      setResult(res);
    } else if (kind === "reveal" && result?.ok) {
      // Keep the cards already shown: only the next batch did not arrive.
      setRevealProblem(res && res.kind === "error" && res.message ? res.message : CONNECTION_MESSAGE);
    } else {
      setResult(res ?? { ok: false, kind: "error", message: CONNECTION_MESSAGE });
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    // First open, or the last attempt failed: (re)load.
    if (next && (!result || !result.ok)) void fetchTiers(1, "open");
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
      <Button
        data-tour="req-suggest"
        variant={open ? "secondary" : "primary"}
        size="sm"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
      >
        {open ? "Hide suggestions" : "View suggestions"}
      </Button>

      {/* The list slides open and closed. Once loaded it stays mounted while
          closed: each card remembers whether you invited that person, and
          unmounting would forget it. */}
      <Collapse open={open} id={panelId}>
        <div className="pb-1 pt-3" ref={glideRef}>
          {loading && !result ? (
            <MatchesSkeleton />
          ) : !result ? null : !result.ok ? (
            <div className="flex flex-wrap items-center gap-3">
              <InlineMessage>
                {result.kind === "not_found"
                  ? "Couldn't load suggestions for this request."
                  : (result.message ?? "We couldn't load suggestions just now.")}
              </InlineMessage>
              <Button variant="secondary" size="sm" onClick={() => fetchTiers(1, "open")} disabled={loading}>
                {loading ? "Loading…" : "Try again"}
              </Button>
            </div>
          ) : (
            <>
              <p className="text-xs text-subtle">
                {result.source === "ai" ? "Ranked by AI" : "Ranked automatically"} · as of{" "}
                {asOf(result.computedAt)} · <HelpLink to="faq-suggestions">How suggestions work</HelpLink>
              </p>

              <MatchesResults matches={visible} requestId={requestId} invited={result.invited} />

              {result.canRevealMore ? (
                <div className="mt-4 flex flex-col items-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => fetchTiers(tierCount + 1, "reveal")}
                    disabled={revealing}
                  >
                    {revealing ? "Finding more…" : "Show next 5"}
                  </Button>
                  <InlineMessage className="mt-2">{revealProblem}</InlineMessage>
                </div>
              ) : (
                (visible.length > 5 || askedForMore) && (
                  <p className="mt-4 text-center text-xs text-subtle">No more matches to show.</p>
                )
              )}
            </>
          )}
        </div>
      </Collapse>
    </div>
  );
}

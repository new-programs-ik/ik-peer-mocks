"use client";

import { useEffect, useState } from "react";
import { loadMatches } from "./actions";
import { MatchesResults } from "./match-card";
import { MatchesSkeleton } from "./matches-skeleton";
import { Card } from "@/components/ui/card";
import { interviewTypeLabel } from "../request/interview-types";
import { cn } from "@/components/ui/cn";
import type { LoadResult, RequestTab } from "./types";

function subline(r: RequestTab): string {
  return [
    r.role_domain,
    r.level,
    (r.interview_types ?? []).map(interviewTypeLabel).join(", ") || null,
  ]
    .filter(Boolean)
    .join("  ·  ");
}

// Lists the learner's open requests as tabs and loads each request's matches ON
// DEMAND (one AI call at a time). The first request auto-loads; others load when
// selected. Results are cached per request so re-selecting is instant.
export function MatchesBrowser({
  requests,
  initialId,
}: {
  requests: RequestTab[];
  initialId?: string;
}) {
  const firstId =
    initialId && requests.some((r) => r.id === initialId) ? initialId : requests[0].id;
  const [selectedId, setSelectedId] = useState(firstId);
  const [cache, setCache] = useState<Record<string, LoadResult>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  useEffect(() => {
    if (cache[selectedId] || loadingId === selectedId) return;
    let active = true;
    setLoadingId(selectedId);
    loadMatches(selectedId).then((res) => {
      if (!active) return;
      setCache((c) => ({ ...c, [selectedId]: res }));
      setLoadingId((cur) => (cur === selectedId ? null : cur));
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const selected = requests.find((r) => r.id === selectedId)!;
  const result = cache[selectedId];
  const isLoading = loadingId === selectedId && !result;

  return (
    <div className="mt-6">
      {/* Request tabs */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {requests.map((r) => {
          const active = r.id === selectedId;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedId(r.id)}
              aria-pressed={active}
              className={cn(
                "cursor-pointer rounded-lg border px-4 py-2.5 text-left transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                active
                  ? "border-primary bg-surface-muted text-foreground"
                  : "border-border bg-surface text-muted hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <span className="block truncate text-sm font-semibold">
                {r.topic ?? "(untitled request)"}
              </span>
              <span className="mt-0.5 block truncate text-xs text-subtle">
                {subline(r) || "—"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected request's matches */}
      <section className="mt-6">
        <h2 className="text-base font-semibold text-foreground">
          {selected.topic ?? "Your request"}
        </h2>
        <p className="mt-0.5 text-sm text-muted">{subline(selected) || "—"}</p>

        {isLoading || !result ? (
          <MatchesSkeleton />
        ) : !result.ok ? (
          <Card className="mt-5 text-center">
            <h3 className="text-base font-semibold text-foreground">
              {result.kind === "not_found" ? "Request not found" : "Couldn't load matches"}
            </h3>
            <p className={result.kind === "error" ? "mt-2 text-sm text-danger" : "mt-2 text-sm text-muted"}>
              {result.kind === "not_found"
                ? "This request doesn't exist, or it isn't yours."
                : result.message}
            </p>
          </Card>
        ) : (
          <>
            <p className="mt-1 text-xs text-subtle">
              {result.source === "ai"
                ? "Ranked by AI from your eligible peers."
                : "Ranked automatically from your eligible peers."}
            </p>
            <MatchesResults matches={result.matches} requestId={selectedId} />
          </>
        )}
      </section>
    </div>
  );
}

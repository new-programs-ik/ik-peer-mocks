import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Tag } from "@/components/ui/tag";
import { Button } from "@/components/ui/button";
import type { UiMatch } from "./types";

// Presentational only (client-safe). Renders the ranked match cards or a
// designed empty state.
export function MatchesResults({ matches }: { matches: UiMatch[] }) {
  if (matches.length === 0) {
    return (
      <Card className="mt-5 text-center">
        <h3 className="text-base font-semibold text-foreground">No matches yet</h3>
        <p className="mt-2 text-sm text-muted">
          No eligible peers turned up for this request. Try broadening it — allow other
          countries, widen the level — or check back as more learners join.
        </p>
      </Card>
    );
  }

  return (
    <ul className="mt-5 space-y-4">
      {matches.map((m, i) => (
        <li key={m.id}>
          <MatchCard rank={i + 1} match={m} />
        </li>
      ))}
    </ul>
  );
}

function MatchCard({ rank, match }: { rank: number; match: UiMatch }) {
  const secondary = [match.domain, match.seniority, match.country].filter(Boolean).join("  ·  ");
  return (
    <Card>
      <div className="flex items-start gap-4">
        <div className="relative">
          <Avatar name={match.name} size="lg" />
          <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-surface text-[11px] font-semibold text-subtle">
            {rank}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 className="truncate text-base font-semibold text-foreground">
              {match.name ?? "Peer"}
            </h3>
            <div className="flex items-center gap-1.5">
              <Badge level={match.confidence} />
              <span className="text-xs font-medium text-subtle">· {match.finalScore}</span>
            </div>
          </div>
          {secondary && <p className="mt-0.5 text-sm text-muted">{secondary}</p>}

          {match.rationale && (
            <p className="mt-3 text-sm leading-relaxed text-foreground">{match.rationale}</p>
          )}

          {match.reasons.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {match.reasons.map((r, i) => (
                <Tag key={i}>{r}</Tag>
              ))}
            </div>
          )}

          <div className="mt-4 flex justify-end">
            {/* Visual only — invitations aren't enabled yet (built in a later step). */}
            <Button variant="primary" size="sm" disabled title="Invitations are coming soon">
              Invite
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

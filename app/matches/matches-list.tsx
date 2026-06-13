import { getMatchesForOwner } from "./get-matches";
import { interviewTypeLabel } from "../request/interview-types";
import { Card } from "@/components/ui/card";
import { Badge, type Confidence } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Tag } from "@/components/ui/tag";
import { Button } from "@/components/ui/button";

type Result = Extract<Awaited<ReturnType<typeof getMatchesForOwner>>, { state: "ok" }>["result"];

// Async server component: runs ownership-checked matching, then renders the
// designed states. Streams in behind the Suspense skeleton in page.tsx.
export default async function MatchesList({ requestId }: { requestId?: string }) {
  const view = await getMatchesForOwner(requestId);

  if (view.state === "no_request") {
    return (
      <Notice
        title="No open request yet"
        body="Post a mock-interview request and we'll suggest peers to practice with."
      />
    );
  }
  if (view.state === "not_found") {
    return <Notice title="Request not found" body="This request doesn't exist, or it isn't yours." />;
  }
  if (view.state === "error") {
    return <Notice title="Couldn't load matches" body={view.message} tone="danger" />;
  }
  if (view.state === "no_learner") {
    return null; // page redirects to onboarding
  }

  return <Loaded result={view.result} />;
}

function Loaded({ result }: { result: Result }) {
  const { request, matches, source } = result;
  const subline = [
    request.topic,
    request.role_domain,
    request.level,
    (request.interview_types ?? []).map(interviewTypeLabel).join(", ") || null,
  ]
    .filter(Boolean)
    .join("  ·  ");

  return (
    <div>
      <p className="mt-1 text-sm text-muted">{subline || "Your request"}</p>
      <p className="mt-1 text-xs text-subtle">
        {source === "ai" ? "Ranked by AI from your eligible peers." : "Ranked automatically from your eligible peers."}
      </p>

      {matches.length === 0 ? (
        <div className="mt-8">
          <Notice
            title="No matches yet"
            body="No eligible peers turned up for this request. Try broadening it — e.g. allow other countries, widen the level, or check back as more learners join."
          />
        </div>
      ) : (
        <ul className="mt-6 space-y-4">
          {matches.map((m, i) => (
            <li key={m.id}>
              <MatchCard rank={i + 1} match={m} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MatchCard({ rank, match }: { rank: number; match: Result["matches"][number] }) {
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
              <Badge level={match.confidence as Confidence} />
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

function Notice({
  title,
  body,
  tone,
}: {
  title: string;
  body: string;
  tone?: "danger";
}) {
  return (
    <Card className="text-center">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className={tone === "danger" ? "mt-2 text-sm text-danger" : "mt-2 text-sm text-muted"}>{body}</p>
    </Card>
  );
}

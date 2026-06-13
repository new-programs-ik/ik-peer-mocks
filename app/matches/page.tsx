import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getMatchesForOwner } from "./get-matches";

// Deliberately plain verification page — no design yet. Confirms live matching
// (deterministic filter + AI re-rank) works on the server for the request owner.
export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string }>;
}) {
  const { request } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id");
  if (!learners || learners.length === 0) redirect("/onboarding");

  const view = await getMatchesForOwner(request);

  return (
    <main style={{ padding: 24, maxWidth: 720, margin: "0 auto", lineHeight: 1.5 }}>
      <h1>Matches (verification page)</h1>
      <p>
        <Link href="/dashboard">← back to dashboard</Link>
      </p>

      {view.state === "no_request" && (
        <p>You have no open requests. Create one at /request/new, then come back.</p>
      )}

      {view.state === "no_learner" && <p>No learner profile found for your account.</p>}

      {view.state === "not_found" && <p>Request not found, or it isn&apos;t yours.</p>}

      {view.state === "error" && <p>Matching failed: {view.message}</p>}

      {view.state === "ok" && <Results result={view.result} />}
    </main>
  );
}

function Results({
  result,
}: {
  result: NonNullable<Awaited<ReturnType<typeof getMatchesForOwner>> & { state: "ok" }>["result"];
}) {
  const { request, requester, poolSize, eligibleCount, matches, source, usage } = result;
  return (
    <div>
      <h2>Request</h2>
      <p>
        Requester: {requester.full_name ?? "(no name)"} ({requester.country ?? "?"})
        <br />
        Topic: {request.topic ?? "—"}
        <br />
        Role/domain: {request.role_domain ?? "—"} · Level: {request.level ?? "—"}
        <br />
        Interview types: {(request.interview_types ?? []).join(", ") || "—"}
        <br />
        Cross-country: {request.cross_country_ok ? "yes" : "no"}
      </p>

      <h2>Engine</h2>
      <p>
        Pool: {poolSize} · Eligible: {eligibleCount}
        <br />
        Source: {source === "ai" ? "AI re-ranking" : source === "fallback" ? "DETERMINISTIC FALLBACK" : "deterministic"}
        <br />
        Tokens used: {usage.total} (prompt {usage.prompt} + completion {usage.completion})
      </p>

      <h2>Top {matches.length} matches</h2>
      {matches.length === 0 ? (
        <p>No eligible matches.</p>
      ) : (
        <ol>
          {matches.map((m) => (
            <li key={m.id} style={{ marginBottom: 12 }}>
              <strong>{m.name ?? "(no name)"}</strong> — {m.domain ?? "?"} / {m.seniority} /{" "}
              {m.country ?? "?"}
              {m.confidence ? ` · confidence: ${m.confidence}` : ""}
              <br />
              {m.rationale ? <>AI: {m.rationale}<br /></> : null}
              <span style={{ color: "#666" }}>
                baseline {m.score}: {m.reasons.length ? m.reasons.join("; ") : "(no positive signals)"}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * run-matching.ts — test harness for the matching engine (Step 1). Standalone
 * CLI (like the importer); NOT part of the web app. Read-only.
 *
 * Run:
 *   node --env-file=.env.local scripts/run-matching.ts              # most recent open request
 *   node --env-file=.env.local scripts/run-matching.ts <request-id> # a specific request
 *
 * Required env (from .env.local via --env-file):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY  (server-side only)
 */

import { findMatches, getServiceClient } from "../lib/matching/index.ts";

async function main() {
  let requestId = process.argv[2];

  // Default: most recently created open request.
  if (!requestId) {
    const supabase = getServiceClient();
    const { data, error } = await supabase
      .from("request")
      .select("id")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) {
      console.error("Failed to find a default request:", error.message);
      process.exit(1);
    }
    if (!data || data.length === 0) {
      console.error("No open requests found. Create one first, or pass a request id.");
      process.exit(1);
    }
    requestId = data[0].id as string;
    console.log(`No request id given — using most recent open request: ${requestId}`);
  }

  const result = await findMatches(requestId, 10);
  const { request, requester, poolSize, eligibleCount, matches } = result;

  console.log("\n=== Request ===");
  console.log(`Requester     : ${requester.full_name ?? "(no name)"} (${requester.country ?? "?"})`);
  console.log(`Topic         : ${request.topic ?? "—"}`);
  console.log(`Role/domain   : ${request.role_domain ?? "—"}`);
  console.log(`Level         : ${request.level ?? "—"}`);
  console.log(`Interview     : ${(request.interview_types ?? []).join(", ") || "—"}`);
  console.log(`Cross-country : ${request.cross_country_ok ? "yes" : "no"}`);

  console.log("\n=== Pool ===");
  console.log(`Total candidates : ${poolSize}`);
  console.log(`Eligible         : ${eligibleCount}`);

  console.log("\n=== Ranked matches (top 10) ===");
  if (matches.length === 0) {
    console.log("(none eligible)");
  } else {
    matches.forEach((m, i) => {
      console.log(
        `${String(i + 1).padStart(2)}. ${m.name ?? "(no name)"} — score ${m.score} ` +
          `[${m.domain ?? "?"} / ${m.seniority} / ${m.country ?? "?"}]`,
      );
      console.log(`     ${m.reasons.length ? m.reasons.join("; ") : "(no positive signals)"}`);
    });
  }
  console.log("\nDone.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

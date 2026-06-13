/**
 * run-onboarding-agent.ts — standalone CLI that runs the Onboarding/Profile
 * agent over learner rows and stores the result. NOT part of the web app.
 *
 * Run (Node 20.6+, which loads the env file for you):
 *   node --env-file=.env.local scripts/run-onboarding-agent.ts            # all not-yet-normalized
 *   node --env-file=.env.local scripts/run-onboarding-agent.ts --limit 3  # only 3 (for testing)
 *   node --env-file=.env.local scripts/run-onboarding-agent.ts --all      # re-process everyone
 *
 * Required env vars (from .env.local via --env-file):
 *   NEXT_PUBLIC_SUPABASE_URL   — Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY  — service_role/secret key (server-side only)
 *   OPENAI_API_KEY             — OpenAI key (server-side only; never committed)
 *
 * Idempotent: by default only processes learners with normalized_at IS NULL.
 */

import { createClient } from "@supabase/supabase-js";
import { normalizeLearner, type LearnerRow } from "../lib/agents/onboarding.ts";

const COLUMNS =
  "id, full_name, primary_language, language_skill, total_experience_years, " +
  "primary_domain, primary_domain_years, secondary_domain, role_domain, target_domain, " +
  "wants_switch, recent_company, recent_title, recent_level, tech_stack, target_companies, " +
  "education, li_headline, li_current_title, li_current_company, li_skills, li_experience, li_education";

function parseArgs(argv: string[]) {
  let limit: number | null = null;
  let all = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--all") all = true;
    else if (a === "--limit") limit = Number.parseInt(argv[++i] ?? "", 10);
    else if (a.startsWith("--limit=")) limit = Number.parseInt(a.slice("--limit=".length), 10);
  }
  if (limit !== null && (!Number.isInteger(limit) || limit <= 0)) {
    console.error("--limit must be a positive integer.");
    process.exit(1);
  }
  return { limit, all };
}

async function main() {
  const { limit, all } = parseArgs(process.argv.slice(2));

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "Missing env. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.\n" +
        "Run with: node --env-file=.env.local scripts/run-onboarding-agent.ts",
    );
    process.exit(1);
  }
  if (!process.env.OPENAI_API_KEY) {
    console.error("Missing OPENAI_API_KEY (add it to .env.local, server-side only).");
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Build the query: by default only rows not yet normalized; --all re-does everyone.
  let query = supabase.from("learner").select(COLUMNS);
  if (!all) query = query.is("normalized_at", null);
  query = query.order("created_at", { ascending: true });
  if (limit !== null) query = query.limit(limit);

  const { data: rows, error } = await query;
  if (error) {
    console.error("Failed to load learners:", error.message);
    process.exit(1);
  }

  const learners = rows ?? [];
  console.log(
    `Loaded ${learners.length} learner(s) to process` +
      `${all ? " (--all)" : " (normalized_at is null)"}` +
      `${limit !== null ? `, limited to ${limit}` : ""}.`,
  );

  let processed = 0;
  let aiSuccess = 0;
  let fellBack = 0;
  let errors = 0;
  let totalTokens = 0;

  // Sequential to stay well under rate limits.
  for (const row of learners) {
    const id = (row as unknown as { id: string }).id;
    try {
      const result = await normalizeLearner(row as unknown as LearnerRow);
      if (result.source === "ai") aiSuccess++;
      else fellBack++;
      if (result.usage) totalTokens += result.usage.total;

      const { error: upErr } = await supabase
        .from("learner")
        .update({
          normalized_profile: result,
          normalized_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (upErr) {
        errors++;
        console.error(`  write failed for ${id}: ${upErr.message}`);
      } else {
        processed++;
        console.log(`  ✓ ${id} [${result.source}] ${result.output.seniority} / ${result.output.normalized_primary_domain}`);
      }
    } catch (err) {
      errors++;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  unexpected error for ${id}: ${msg}`);
    }
  }

  console.log("\n=== Onboarding agent summary ===");
  console.log(`Loaded                 : ${learners.length}`);
  console.log(`Written (processed)    : ${processed}`);
  console.log(`AI success             : ${aiSuccess}`);
  console.log(`Fell back to default   : ${fellBack}`);
  console.log(`Errors (write/unknown) : ${errors}`);
  console.log(`TOTAL tokens (AI calls): ${totalTokens}`);
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

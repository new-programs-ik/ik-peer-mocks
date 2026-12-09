/**
 * run-onboarding-agent.ts — standalone CLI that runs the Onboarding/Profile
 * agent over learner rows and stores the result. NOT part of the web app.
 *
 * Run (Node 20.6+, which loads the env file for you):
 *   node --env-file=.env.local scripts/run-onboarding-agent.ts --limit 100  # next 100 un-normalized
 *   node --env-file=.env.local scripts/run-onboarding-agent.ts --all        # the whole remainder
 *   node --env-file=.env.local scripts/run-onboarding-agent.ts              # same as --all
 *   node --env-file=.env.local scripts/run-onboarding-agent.ts --redo --all # re-normalize EVERYONE (incl. already-done) onto the current taxonomy
 *
 * Required env vars (from .env.local via --env-file):
 *   NEXT_PUBLIC_SUPABASE_URL   — Supabase project URL (STAGE)
 *   SUPABASE_SERVICE_ROLE_KEY  — service_role/secret key (server-side only, STAGE)
 *   OPENAI_API_KEY             — OpenAI key (server-side only; never committed)
 *
 * RESUMABLE / IDEMPOTENT: by default it processes ONLY learners with
 * normalized_at IS NULL, oldest first. So `--limit 100` does the next 100
 * un-normalized learners; running it again does the *next* 100; `--all` does the
 * whole remainder. Already-normalized learners are never re-processed or
 * re-charged. (`--redo` ignores normalized_at and re-processes EVERYONE — incl.
 * rows already normalized under an older taxonomy/prompt — so the whole base ends
 * up on the current canonical taxonomy; pair with --limit/--all.)
 *
 * Each learner's canonical domains (primary/secondary/role) are also written back
 * to the learner columns, so matching, admin, and profile views all read the same
 * canonical values (lib/domains) — not just normalized_profile.
 *
 * RESILIENCE AT SCALE:
 *   - Each learner keeps the agent's validate → retry → deterministic-fallback,
 *     so a messy/unparseable profile falls back (and is stored, final) instead of
 *     crashing the batch.
 *   - Transient errors (rate-limit / network / 5xx) are retried with exponential
 *     backoff; if they keep failing the learner is SKIPPED (left un-normalized)
 *     and reported, so a later re-run retries it — the run is never aborted by one
 *     bad call. Gentle pacing between calls keeps a big batch under rate limits.
 *   - A circuit-breaker stops the run if too many calls fail in a row (e.g. a bad
 *     key or a sustained outage); progress so far is saved and you just re-run.
 *
 * COST REPORTING: at the end it prints input/output/total tokens, an estimated
 * USD cost (gpt-4o-mini pricing constants below), a per-learner average, and how
 * many learners remain un-normalized — so you can run a 100-batch first and
 * project the full run.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normalizeLearner, type LearnerRow } from "../lib/agents/onboarding.ts";
import { MODEL } from "../lib/ai/client.ts";

// --- gpt-4o-mini pricing (USD per 1,000,000 tokens) --------------------------
// VERIFY against current OpenAI pricing and update if it changes. As of this
// writing gpt-4o-mini is $0.150 / 1M input tokens and $0.600 / 1M output tokens.
const USD_PER_1M_INPUT = 0.15;
const USD_PER_1M_OUTPUT = 0.6;

// --- batch resilience tuning -------------------------------------------------
const PACING_MS = 200; // gentle delay between learners to stay under rate limits
const MAX_TRANSIENT_RETRIES = 4; // per-learner retries for transient failures
const BACKOFF_BASE_MS = 1000; // 1s, 2s, 4s, 8s ... (capped, + jitter)
const BACKOFF_CAP_MS = 15000;
const CIRCUIT_BREAK_CONSECUTIVE = 8; // abort if this many calls fail back-to-back

const COLUMNS =
  "id, full_name, primary_language, language_skill, total_experience_years, " +
  "primary_domain, primary_domain_years, secondary_domain, role_domain, target_domain, " +
  "wants_switch, recent_company, recent_title, recent_level, tech_stack, target_companies, " +
  "education, li_headline, li_current_title, li_current_company, li_skills, li_experience, li_education";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv: string[]) {
  let limit: number | null = null;
  let all = false;
  let redo = false; // ignore normalized_at and re-process EVERYONE (re-normalize)
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--all") all = true;
    else if (a === "--redo") redo = true;
    else if (a === "--limit") limit = Number.parseInt(argv[++i] ?? "", 10);
    else if (a.startsWith("--limit=")) limit = Number.parseInt(a.slice("--limit=".length), 10);
  }
  if (limit !== null && (!Number.isInteger(limit) || limit <= 0)) {
    console.error("--limit must be a positive integer.");
    process.exit(1);
  }
  return { limit, all, redo };
}

async function countUnnormalized(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase
    .from("learner")
    .select("*", { count: "exact", head: true })
    .is("normalized_at", null)
    .is("auth_user_id", null);
  if (error) {
    console.warn(`(could not count remaining un-normalized: ${error.message})`);
    return -1;
  }
  return count ?? 0;
}

async function main() {
  const { limit, all, redo } = parseArgs(process.argv.slice(2));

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
  if (MODEL !== "gpt-4o-mini") {
    console.warn(
      `WARNING: MODEL is "${MODEL}", but the cost estimate uses gpt-4o-mini pricing. ` +
        `Update the USD_PER_1M_* constants for accurate costs.`,
    );
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // --all explicitly processes the whole (remaining) set — it overrides --limit.
  const effectiveLimit = all ? null : limit;

  // Build the query: by default only rows not yet normalized (resumable);
  // --redo ignores normalized_at and re-processes everyone (re-normalize onto the
  // current canonical taxonomy).
  // Members (signed-in learners) are skipped: the app writes their summary when
  // they save their profile and keeps their own domain picks (lib/profile-
  // summary.ts), whereas this runner would overwrite their domain columns.
  let query = supabase.from("learner").select(COLUMNS).is("auth_user_id", null);
  if (!redo) query = query.is("normalized_at", null);
  query = query.order("created_at", { ascending: true });
  if (effectiveLimit !== null) query = query.limit(effectiveLimit);

  const { data: rows, error } = await query;
  if (error) {
    console.error("Failed to load learners:", error.message);
    process.exit(1);
  }

  const learners = rows ?? [];
  const remainingBefore = redo ? -1 : await countUnnormalized(supabase);
  console.log(
    `Loaded ${learners.length} learner(s) to process` +
      `${redo ? " (--redo: ALL rows, re-normalizing)" : " (normalized_at is null)"}` +
      `${effectiveLimit !== null ? `, limited to ${effectiveLimit}` : " (all)"}.` +
      `${remainingBefore >= 0 ? ` ${remainingBefore} un-normalized in total before this run.` : ""}`,
  );

  let processed = 0; // rows written this run (ai success + validation fallback)
  let aiSuccess = 0;
  let fellBack = 0; // validation fallback (messy data) — stored, final
  let failed = 0; // transient failures, skipped (left un-normalized)
  let writeErrors = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  const failedIds: string[] = [];

  let consecutiveTransient = 0;
  let aborted = false;

  for (const row of learners) {
    const id = (row as unknown as { id: string }).id;
    let attempt = 0;
    let settled = false;

    while (!settled) {
      const result = await normalizeLearner(row as unknown as LearnerRow);
      if (result.usage) {
        promptTokens += result.usage.prompt;
        completionTokens += result.usage.completion;
      }

      // Transient API failure → back off and retry; skip after the cap.
      if (result.source === "fallback" && result.failure_kind === "transient") {
        attempt++;
        consecutiveTransient++;
        if (consecutiveTransient >= CIRCUIT_BREAK_CONSECUTIVE) {
          console.error(
            `\nCircuit-breaker: ${consecutiveTransient} calls failed in a row — aborting. ` +
              `Progress so far is saved; check your key / rate limits and just re-run to resume.`,
          );
          aborted = true;
          settled = true;
          break;
        }
        if (attempt > MAX_TRANSIENT_RETRIES) {
          failed++;
          failedIds.push(id);
          console.error(`  ✗ ${id} skipped after ${MAX_TRANSIENT_RETRIES} transient retries (left un-normalized).`);
          settled = true;
          break;
        }
        const backoff = Math.min(BACKOFF_BASE_MS * 2 ** (attempt - 1), BACKOFF_CAP_MS);
        const jitter = Math.floor(backoff * 0.25 * Math.random());
        console.warn(`  … ${id} transient error, retry ${attempt}/${MAX_TRANSIENT_RETRIES} in ${backoff + jitter}ms`);
        await sleep(backoff + jitter);
        continue; // retry this learner
      }

      // AI success OR validation fallback (messy data) → store, it's final.
      // Also write the canonical domains back to the columns so matching/admin/
      // profile all read the same canonical values (lib/domains), not raw text.
      consecutiveTransient = 0;
      const out = result.output;
      const { error: upErr } = await supabase
        .from("learner")
        .update({
          normalized_profile: result,
          normalized_at: new Date().toISOString(),
          primary_domain: out.normalized_primary_domain,
          secondary_domain: out.normalized_secondary_domain,
          role_domain: out.normalized_role_domain,
        })
        .eq("id", id);
      if (upErr) {
        writeErrors++;
        console.error(`  write failed for ${id}: ${upErr.message}`);
      } else {
        processed++;
        if (result.source === "ai") aiSuccess++;
        else fellBack++;
        console.log(
          `  ✓ ${id} [${result.source}${result.failure_kind ? `:${result.failure_kind}` : ""}] ` +
            `${result.output.seniority} / ${result.output.normalized_primary_domain}`,
        );
      }
      settled = true;
    }

    if (aborted) break;
    await sleep(PACING_MS); // gentle pacing between learners
  }

  // --- cost + remaining ------------------------------------------------------
  const totalTokens = promptTokens + completionTokens;
  const inputCost = (promptTokens / 1_000_000) * USD_PER_1M_INPUT;
  const outputCost = (completionTokens / 1_000_000) * USD_PER_1M_OUTPUT;
  const totalCost = inputCost + outputCost;
  const perLearnerCost = aiSuccess > 0 ? totalCost / aiSuccess : 0;
  const perLearnerTokens = aiSuccess > 0 ? Math.round(totalTokens / aiSuccess) : 0;
  const remainingAfter = await countUnnormalized(supabase);

  console.log("\n=== Onboarding agent batch summary ===");
  console.log(`Model                    : ${MODEL}`);
  console.log(`Loaded                   : ${learners.length}`);
  console.log(`Written (processed)      : ${processed}`);
  console.log(`  AI success             : ${aiSuccess}`);
  console.log(`  Fell back (messy data) : ${fellBack}`);
  console.log(`Failed/skipped (transient, left un-normalized): ${failed}`);
  if (writeErrors > 0) console.log(`DB write errors          : ${writeErrors}`);
  console.log(`Tokens — input           : ${promptTokens.toLocaleString()}`);
  console.log(`Tokens — output          : ${completionTokens.toLocaleString()}`);
  console.log(`Tokens — total           : ${totalTokens.toLocaleString()}`);
  console.log(
    `Estimated cost           : $${totalCost.toFixed(4)} ` +
      `(in $${inputCost.toFixed(4)} + out $${outputCost.toFixed(4)}; ` +
      `@ $${USD_PER_1M_INPUT}/1M in, $${USD_PER_1M_OUTPUT}/1M out)`,
  );
  console.log(`Per AI-success learner   : ~${perLearnerTokens.toLocaleString()} tokens, ~$${perLearnerCost.toFixed(5)}`);
  if (remainingAfter >= 0) {
    const projection = perLearnerCost > 0 ? `  (~$${(perLearnerCost * remainingAfter).toFixed(2)} to finish at this rate)` : "";
    console.log(`Remaining un-normalized  : ${remainingAfter}${projection}`);
  }
  console.log(
    "Note: token totals count AI-success calls; messy-data fallback retries are logged per-[ai]-call " +
      "above but not summed here (they're a small fraction).",
  );
  if (failedIds.length > 0) {
    const show = failedIds.slice(0, 25);
    console.log(`\nTransient-failed learner ids (retry by re-running): ${show.join(", ")}` +
      `${failedIds.length > show.length ? ` … +${failedIds.length - show.length} more` : ""}`);
  }
  console.log(aborted ? "\nAborted early (see circuit-breaker note). Re-run to resume." : "\nDone.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

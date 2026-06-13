/**
 * fix-country-from-timezone.ts — one-time CLI that corrects each learner's
 * country by deriving it from their (already normalized) timezone. Standalone
 * (like the importer); NOT part of the web app.
 *
 * Run:
 *   node --env-file=.env.local scripts/fix-country-from-timezone.ts
 *
 * Required env (from .env.local via --env-file):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY  (server-side only)
 *
 * Behaviour:
 *   - country is OVERWRITTEN from timezone via the shared geography mapping:
 *       Asia/Kolkata                                        -> "India"
 *       America/Los_Angeles | America/Chicago | New_York    -> "United States"
 *   - Any timezone not one of the four is logged and that row is left unchanged.
 *   - Updates ONLY the country column (timezone, status, normalized_profile,
 *     slots, etc. are untouched). Idempotent; prints a summary.
 */

import { createClient } from "@supabase/supabase-js";
import { countryForTimezone } from "../app/request/timezone.ts";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "Missing env. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.\n" +
        "Run with: node --env-file=.env.local scripts/fix-country-from-timezone.ts",
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: rows, error } = await supabase.from("learner").select("id, timezone, country");
  if (error) {
    console.error("Failed to load learners:", error.message);
    process.exit(1);
  }
  const learners = (rows as { id: string; timezone: string | null; country: string | null }[] | null) ?? [];

  let updated = 0;
  let unchanged = 0;
  let errors = 0;
  const unmappedSeen = new Set<string>();
  const distribution: Record<string, number> = {};

  for (const l of learners) {
    const target = l.timezone ? countryForTimezone(l.timezone) : null;

    if (!target) {
      // Timezone isn't one of the four pilot zones — leave country as-is, log it.
      unmappedSeen.add(l.timezone ?? "(null)");
      const keep = l.country ?? "(unknown)";
      distribution[keep] = (distribution[keep] ?? 0) + 1;
      unchanged++;
      continue;
    }

    distribution[target] = (distribution[target] ?? 0) + 1;

    if (l.country === target) {
      unchanged++;
      continue;
    }

    // Update ONLY the country column.
    const { error: upErr } = await supabase
      .from("learner")
      .update({ country: target })
      .eq("id", l.id);
    if (upErr) {
      errors++;
      console.error(`  update failed for ${l.id}: ${upErr.message}`);
    } else {
      updated++;
    }
  }

  console.log("\n=== Country fix summary ===");
  console.log(`Learners loaded : ${learners.length}`);
  console.log(`Updated         : ${updated}`);
  console.log(`Unchanged       : ${unchanged}`);
  console.log(`Errors          : ${errors}`);
  console.log("Resulting country counts:");
  for (const [country, n] of Object.entries(distribution).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${country.padEnd(16)} : ${n}`);
  }
  if (unmappedSeen.size > 0) {
    console.log(`Timezones not in the four pilot zones (left unchanged): ${[...unmappedSeen].join(", ")}`);
  }
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

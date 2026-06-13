/**
 * normalize-timezones.ts — one-time CLI that moves every existing learner's
 * timezone onto one of the four pilot zones. Standalone (like the importer);
 * NOT part of the web app.
 *
 * Run:
 *   node --env-file=.env.local scripts/normalize-timezones.ts
 *
 * Required env (from .env.local via --env-file):
 *   NEXT_PUBLIC_SUPABASE_URL   — Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY  — service_role/secret key (server-side only)
 *
 * Behaviour:
 *   - Maps each learner's current timezone to the NEAREST of the four pilot
 *     zones (Asia/Kolkata, America/Los_Angeles, America/Chicago, America/New_York).
 *   - Updates ONLY the timezone column — never auth_user_id, status,
 *     normalized_profile, or anything else.
 *   - Idempotent: rows already on a target zone are left unchanged.
 *   - Logs a summary (updated count + final distribution across the four zones).
 */

import { createClient } from "@supabase/supabase-js";
import { PILOT_TIMEZONES } from "../app/request/timezone.ts";

const { india, pacific, central, eastern } = PILOT_TIMEZONES;
const TARGETS = [india, pacific, central, eastern] as string[];

// Map an arbitrary timezone string to the nearest pilot zone.
// Returns { target, unmapped } — unmapped=true means we had to fall back to a
// default (logged), not a confident match.
function toPilotZone(tz: string | null): { target: string; unmapped: boolean } {
  if (!tz) return { target: eastern, unmapped: true };
  const z = tz.trim();
  const lower = z.toLowerCase();

  // Already a pilot zone.
  if (TARGETS.includes(z)) return { target: z, unmapped: false };

  // Friendly leftovers, just in case (importer normally converts these to IANA).
  if (["ist", "india"].includes(lower)) return { target: india, unmapped: false };
  if (["pst", "pdt", "pt", "pacific"].includes(lower)) return { target: pacific, unmapped: false };
  if (["cst", "cdt", "central"].includes(lower)) return { target: central, unmapped: false };
  if (["est", "edt", "et", "eastern"].includes(lower)) return { target: eastern, unmapped: false };

  // Any Asia zone -> India (nearest of the four).
  if (z.startsWith("Asia/")) return { target: india, unmapped: false };

  // US/Canada zones by region.
  const PACIFIC = ["America/Los_Angeles", "America/Vancouver", "America/Tijuana", "US/Pacific"];
  const CENTRAL = ["America/Chicago", "America/Winnipeg", "America/Mexico_City", "US/Central"];
  const EASTERN = ["America/New_York", "America/Toronto", "America/Detroit", "America/Montreal", "US/Eastern"];
  // Mountain and other US zones not clearly Pacific/Central -> default Eastern.
  const MOUNTAIN_OR_OTHER = ["America/Denver", "America/Phoenix", "America/Edmonton", "America/Boise", "US/Mountain"];

  if (PACIFIC.includes(z)) return { target: pacific, unmapped: false };
  if (CENTRAL.includes(z)) return { target: central, unmapped: false };
  if (EASTERN.includes(z)) return { target: eastern, unmapped: false };
  if (MOUNTAIN_OR_OTHER.includes(z)) return { target: eastern, unmapped: false };
  // Any other America/* -> default Eastern (sensible nearest).
  if (z.startsWith("America/")) return { target: eastern, unmapped: false };

  // Truly unmapped (Europe, Africa, Australia, etc.) -> default Eastern, logged.
  return { target: eastern, unmapped: true };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "Missing env. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.\n" +
        "Run with: node --env-file=.env.local scripts/normalize-timezones.ts",
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: rows, error } = await supabase.from("learner").select("id, timezone");
  if (error) {
    console.error("Failed to load learners:", error.message);
    process.exit(1);
  }
  const learners = (rows as { id: string; timezone: string | null }[] | null) ?? [];

  let updated = 0;
  let unchanged = 0;
  let errors = 0;
  const unmappedSeen = new Set<string>();
  const distribution: Record<string, number> = {
    [india]: 0,
    [pacific]: 0,
    [central]: 0,
    [eastern]: 0,
  };

  for (const l of learners) {
    const { target, unmapped } = toPilotZone(l.timezone);
    if (unmapped) unmappedSeen.add(l.timezone ?? "(null)");
    distribution[target] = (distribution[target] ?? 0) + 1;

    if (l.timezone === target) {
      unchanged++;
      continue;
    }

    // Update ONLY the timezone column.
    const { error: upErr } = await supabase
      .from("learner")
      .update({ timezone: target })
      .eq("id", l.id);
    if (upErr) {
      errors++;
      console.error(`  update failed for ${l.id}: ${upErr.message}`);
    } else {
      updated++;
    }
  }

  console.log("\n=== Timezone normalization summary ===");
  console.log(`Learners loaded : ${learners.length}`);
  console.log(`Updated         : ${updated}`);
  console.log(`Already on zone : ${unchanged}`);
  console.log(`Errors          : ${errors}`);
  console.log("Final distribution (target each row maps to):");
  for (const tz of TARGETS) {
    console.log(`  ${tz.padEnd(22)} : ${distribution[tz] ?? 0}`);
  }
  if (unmappedSeen.size > 0) {
    console.log(`Unmapped (defaulted to ${eastern}): ${[...unmappedSeen].join(", ")}`);
  }
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * import-onboarding.ts — STAGING importer for the REAL onboarding-form export.
 *
 * This is a STANDALONE command-line script, NOT part of the web app. It uses the
 * Supabase service-role key (which bypasses Row Level Security), so it must only
 * ever be run locally/server-side — never shipped to the browser, never pointed
 * at production. Build/test against STAGE only.
 *
 * Run it like this (Node 20.6+, which loads the env file for you):
 *
 *   # DRY RUN (default): parse + transform + print a summary + write the
 *   # dropped-rows report. Writes NOTHING to the database.
 *   node --env-file=.env.local scripts/import/import-onboarding.ts
 *
 *   # COMMIT: upsert the kept learners into the STAGING learner table.
 *   node --env-file=.env.local scripts/import/import-onboarding.ts --commit
 *
 *   # optional: a different CSV path
 *   node --env-file=.env.local scripts/import/import-onboarding.ts path/to/file.csv
 *   node --env-file=.env.local scripts/import/import-onboarding.ts path/to/file.csv --commit
 *
 * Required environment variables (read from .env.local via --env-file) — point
 * these at the STAGING Supabase project:
 *   NEXT_PUBLIC_SUPABASE_URL     — the STAGE Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY    — the STAGE project's service_role / secret key
 *
 * What it does:
 *   1. Matches CSV columns by HEADER NAME (trimmed), so columns may move.
 *   2. Dedups by normalized email, keeping the row with the latest 'Submitted At'.
 *   3. Normalizes the messy free-text timezone to our four pilot zones and resolves
 *      country to India / United States (explicit if it maps, else inferred from a
 *      supported timezone). Out-of-scope or unplaceable rows are dropped.
 *   4. Maps the remaining profile fields onto the existing learner schema, keeping
 *      text/ranges as-is where the column type allows (domains stay raw free-text
 *      for the later Onboarding agent; "L5" stays "L5").
 *   5. Keeps a learner only if they have a resolved country+timezone AND enough core
 *      matching data (a primary domain + at least one experience/role/skill signal).
 *   6. NEVER imports the sensitive bucket-(B) fields — salary, US work
 *      authorization, gender, race, veteran status. They are not even read.
 *
 * New learners are created consent-pending, participation_mode 'named', not
 * suspended, status 'unclaimed' (normal cold-start matchability), with their
 * linkedin_url set. Existing rows (matched by email) get their PROFILE fields
 * refreshed but their account state — status, consent, participation_mode,
 * suspended, auth_user_id — is left untouched, so a claimed/consented account is
 * never clobbered. Re-running is safe (idempotent).
 *
 * SCHEMA NOTE (one forced transform): total_experience_years and
 * primary_domain_years are INTEGER columns in the existing schema, but the form
 * answers are ranges ("7-10 years"). We store the range's LOWER BOUND as the
 * integer (7-10 -> 7, 20+ -> 20, None/Internships only -> 0, "Rather not say" ->
 * null). All genuinely-text fields are kept exactly as written.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
// Reuse the shared geo module (single source of truth for the four pilot IANA
// zones + the timezone->country mapping). We only ADD a tolerant free-text
// matcher on top; we never re-define the canonical zone strings here.
import {
  PILOT_TIMEZONES,
  countryForTimezone,
} from "../../app/request/timezone.ts";

// ---------------------------------------------------------------------------
// 1. Header -> meaning. THE ONE PLACE TO EDIT if the export's headers change.
//    Keys are the exact (trimmed) header text; values are internal field names.
//    Headers NOT listed here are ignored — including every sensitive bucket-(B)
//    column (salary / US work auth / gender / race / veteran) and the internal
//    LMS/system columns (resource_*, user_id, hubspot_id, token, etc.).
// ---------------------------------------------------------------------------
const HEADER_TO_FIELD: Record<string, string> = {
  "What is your usual timezone?": "timezone",
  "How much time can you _realistically_ dedicate to interview prep per week?": "weekly_hours",
  "What is the primary coding language you will use for interviews?": "primary_language",
  "On a scale from 1 to 4, how experienced are you with this coding language?": "language_skill",
  "How much engineering experience do you have in total?": "total_experience_years",
  "What is your primary technical or professional domain?": "primary_domain",
  "How much experience do you have in this domain?": "primary_domain_years",
  "Do you have a secondary technical or professional domain?": "secondary_domain",
  "Are you interested in switching to a different technical or professional domain in your next role?": "wants_switch",
  "Which domain are you aiming to switch to?": "target_domain",
  "What formal technical training and/or non-technical education do you have?": "education",
  "Where did you most recently work?": "recent_company",
  "What is the title of your role at this company?": "recent_title",
  "What is the primary technical/professional domain of this role?": "role_domain",
  "What is the level of this role?": "recent_level",
  "What comprises your tech stack?": "tech_stack",
  "Please share a link to your LinkedIn profile": "linkedin_url",
  "What is your current employment status?": "employment_status",
  "Do you grant Interview Kickstart permission to use your profile in promotional materials, subject to applicable laws and regulations?": "promo_consent",
  "student_email": "email",
  "student_cohort": "cohort",
  "student_full_name": "full_name",
  "Your current country of residence?": "country",
  // "Others" free-text follow-ups, merged into the matching domain field below:
  "Please specify your primary technical or professional domain": "primary_domain_other",
  "Please specify your secondary technical or professional domain": "secondary_domain_other",
  "Please specify the domain you aim to switch to": "target_domain_other",
  "Submitted At": "submitted_at",
};

// ---------------------------------------------------------------------------
// 2. Tolerant free-text timezone -> one of the four pilot zones (or null = out
//    of scope). We standardize on exactly four zones; anything else (Mountain,
//    GMT/UTC, Singapore, Japan, ...) is intentionally OUT OF SCOPE for the pilot.
// ---------------------------------------------------------------------------
function normalizeZone(raw: string): string | null {
  const s = raw.toLowerCase().trim();
  if (s === "") return null;
  // India / IST — many spellings, plus GMT+5:30 style offsets.
  if (
    /\bist\b/.test(s) ||
    s.includes("india") ||
    s.includes("kolkata") ||
    s.includes("calcutta") ||
    s.includes("delhi") ||
    s.includes("chennai") ||
    s.includes("5:30") ||
    s.includes("530") ||
    /5\s*30/.test(s)
  ) {
    return PILOT_TIMEZONES.india;
  }
  // Mountain is explicitly OUT of scope — check before the others so it can't be
  // mistaken for anything.
  if (s.includes("mountain") || /\bmst\b/.test(s) || /\bmdt\b/.test(s)) return null;
  if (s.includes("pacific") || /\bpst\b/.test(s) || /\bpdt\b/.test(s) || /\bpt\b/.test(s)) {
    return PILOT_TIMEZONES.pacific;
  }
  if (s.includes("eastern") || /\best\b/.test(s) || /\bedt\b/.test(s) || /\bet\b/.test(s)) {
    return PILOT_TIMEZONES.eastern;
  }
  if (s.includes("central") || /\bcst\b/.test(s) || /\bcdt\b/.test(s)) {
    return PILOT_TIMEZONES.central;
  }
  return null; // GMT/UTC/UK/Singapore/Japan/Argentina/Gulf/... = out of scope
}

// Explicit residence-country answer -> pilot country, "FOREIGN", or "BLANK".
// (Only India + United States are in the pilot.)
function classifyCountry(raw: string): "India" | "United States" | "FOREIGN" | "BLANK" {
  const s = raw.toLowerCase().trim().replace(/\./g, "");
  if (s === "") return "BLANK";
  if (["us", "usa", "u s", "u s a", "united states", "united states of america", "america", "united state"].includes(s)) {
    return "United States";
  }
  if (["india", "bharat", "in", "ind"].includes(s)) return "India";
  return "FOREIGN"; // Canada, UK, Singapore, Germany, ... — not in the pilot
}

// ---------------------------------------------------------------------------
// 3. Small value transforms.
// ---------------------------------------------------------------------------
function textOrNull(v: string): string | null {
  const s = v.trim().replace(/\s+/g, " ");
  return s === "" ? null : s;
}

function toBool(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (["yes", "y", "true", "1"].includes(s)) return true;
  if (["no", "n", "false", "0"].includes(s)) return false;
  return null;
}

// "Java, React, C++" -> ["Java","React","C++"] for a jsonb column (null if empty).
function toList(v: string): string[] | null {
  const items = v
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter((s) => s !== "");
  return items.length === 0 ? null : items;
}

// Leading 1-4 from the coding-language scale answer ("4 - I have worked..." -> 4).
function toScale1to4(v: string): number | null {
  const m = v.trim().match(/^([1-4])\b/);
  return m ? Number.parseInt(m[1], 10) : null;
}

// Categorical experience range -> integer LOWER BOUND (see SCHEMA NOTE above).
// "7-10 years"->7, "20+ years"->20, "None"/"Internships only"->0,
// "Rather not say"/blank/unknown->null.
function rangeLowerBound(v: string): number | null {
  const s = v.trim().toLowerCase();
  if (s === "") return null;
  const digits = s.match(/\d+/);
  if (digits) return Number.parseInt(digits[0], 10);
  if (s.includes("none") || s.includes("internship")) return 0;
  return null; // "rather not say" and anything else with no number
}

// Resolve a domain free-text field, substituting the "Please specify" answer
// when the dropdown value was "Other(s)". Kept as RAW TEXT — the Onboarding
// agent maps it to the taxonomy later.
function resolveDomain(base: string, other: string): string | null {
  const b = base.trim();
  const low = b.toLowerCase();
  if (low === "other" || low === "others") return textOrNull(other) ?? textOrNull(b);
  return textOrNull(b);
}

// ---------------------------------------------------------------------------
// 4. Minimal RFC-4180-ish CSV parser (quoted fields, "" escapes, \r\n).
// ---------------------------------------------------------------------------
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      field = "";
      row = [];
    } else if (c === "\r") {
      // ignore — the \n handles the row break
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// Write a CSV report (always quoted) for the PM to open in a spreadsheet.
function writeCsvReport(path: string, header: string[], rows: string[][]): void {
  const esc = (v: string) => `"${(v ?? "").replace(/"/g, '""')}"`;
  const lines = [header.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))];
  writeFileSync(path, lines.join("\n") + "\n", "utf8");
}

// ---------------------------------------------------------------------------
// 5. Main
// ---------------------------------------------------------------------------
type Dropped = { email: string; reason: string };
type Conflict = {
  email: string;
  stated_country: string;
  timezone_raw: string;
  resolved_timezone: string;
  resolved_country: string;
};

async function main() {
  const args = process.argv.slice(2);
  const commit = args.includes("--commit");
  const csvPath = args.find((a) => !a.startsWith("--")) ?? "scripts/import/onboarding.csv";

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (commit && (!url || !serviceKey)) {
    console.error(
      "Missing env vars for --commit. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (STAGE).\n" +
        "Run with: node --env-file=.env.local scripts/import/import-onboarding.ts --commit",
    );
    process.exit(1);
  }

  // ---- Parse CSV -> headers + data rows -----------------------------------
  const text = readFileSync(csvPath, "utf8");
  const table = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (table.length === 0) {
    console.error(`CSV at ${csvPath} is empty.`);
    process.exit(1);
  }
  const headers = table[0].map((h) => h.trim());
  const dataRows = table.slice(1);
  const fieldForIndex = headers.map((h) => HEADER_TO_FIELD[h] ?? null);

  // Accessor: read a field's raw string for a given row (by header mapping).
  function rowGetter(cells: string[]): (field: string) => string {
    const byField: Record<string, string> = {};
    fieldForIndex.forEach((f, idx) => {
      if (f) byField[f] = cells[idx] ?? "";
    });
    return (field: string) => byField[field] ?? "";
  }

  // ---- Step 1: dedup by normalized email, keep latest 'Submitted At' -------
  const totalRows = dataRows.length;
  let blankEmail = 0;
  const latestByEmail = new Map<string, { ts: number; get: (f: string) => string }>();
  for (const cells of dataRows) {
    const get = rowGetter(cells);
    const email = get("email").trim().toLowerCase();
    if (email === "") {
      blankEmail++;
      continue;
    }
    const tsRaw = get("submitted_at").trim();
    const ts = tsRaw ? new Date(tsRaw).getTime() : 0;
    const tsSafe = Number.isNaN(ts) ? 0 : ts;
    const prev = latestByEmail.get(email);
    if (!prev || tsSafe >= prev.ts) latestByEmail.set(email, { ts: tsSafe, get });
  }
  const uniqueRows = [...latestByEmail.values()];
  const collapsed = totalRows - blankEmail - uniqueRows.length;

  // ---- Steps 2-6: transform, resolve geo, apply inclusion rules -----------
  const dropped: Dropped[] = [];
  const conflicts: Conflict[] = [];
  const records: Record<string, unknown>[] = [];
  const zoneDist: Record<string, number> = {};
  const countryDist: Record<string, number> = {};
  const domainDist: Record<string, number> = {};

  for (const { get } of uniqueRows) {
    const email = get("email").trim().toLowerCase();

    // --- geo resolution ---
    const tzRaw = get("timezone");
    const zone = normalizeZone(tzRaw);
    const countryClass = classifyCountry(get("country"));

    if (countryClass === "FOREIGN") {
      dropped.push({ email, reason: "country_out_of_scope" });
      continue;
    }
    if (zone === null) {
      dropped.push({
        email,
        reason: tzRaw.trim() === "" ? "timezone_missing" : "timezone_out_of_scope",
      });
      continue;
    }
    // Timezone uniquely determines the pilot country (one zone -> one country).
    const country = countryForTimezone(zone)!; // never null for a pilot zone
    if (countryClass !== "BLANK" && countryClass !== country) {
      // Stated country disagrees with the resolved supported timezone. The
      // timezone is the scheduling-critical field, so we trust it and align the
      // country to it — and record the row for the PM to inspect.
      conflicts.push({
        email,
        stated_country: get("country").trim(),
        timezone_raw: tzRaw.trim(),
        resolved_timezone: zone,
        resolved_country: country,
      });
    }

    // --- core matching data (viability) ---
    const primaryDomain = resolveDomain(get("primary_domain"), get("primary_domain_other"));
    const signals = [
      get("total_experience_years"),
      get("primary_domain_years"),
      get("recent_title"),
      get("recent_level"),
      get("role_domain"),
      get("tech_stack"),
    ]
      .map((v) => v.trim())
      .filter((v) => v !== "");
    const lang = get("primary_language").trim();
    if (lang && lang.toLowerCase() !== "not applicable") signals.push(lang);

    if (!primaryDomain || signals.length === 0) {
      dropped.push({ email, reason: "insufficient_profile" });
      continue;
    }

    // --- build the learner record (keep text/ranges as-is where allowed) ---
    records.push({
      email,
      full_name: textOrNull(get("full_name")),
      cohort: textOrNull(get("cohort")),
      country,
      timezone: zone,
      weekly_hours: textOrNull(get("weekly_hours")),
      primary_language: textOrNull(get("primary_language")),
      language_skill: toScale1to4(get("language_skill")),
      total_experience_years: rangeLowerBound(get("total_experience_years")),
      primary_domain: primaryDomain,
      primary_domain_years: rangeLowerBound(get("primary_domain_years")),
      secondary_domain: resolveDomain(get("secondary_domain"), get("secondary_domain_other")),
      wants_switch: toBool(get("wants_switch")),
      target_domain: resolveDomain(get("target_domain"), get("target_domain_other")),
      education: textOrNull(get("education")),
      role_domain: textOrNull(get("role_domain")),
      recent_company: textOrNull(get("recent_company")),
      recent_title: textOrNull(get("recent_title")),
      recent_level: textOrNull(get("recent_level")), // e.g. "L5" — kept as-is
      tech_stack: toList(get("tech_stack")),
      linkedin_url: textOrNull(get("linkedin_url")),
      employment_status: textOrNull(get("employment_status")),
      promo_consent: toBool(get("promo_consent")) ?? false,
    });

    zoneDist[zone] = (zoneDist[zone] ?? 0) + 1;
    countryDist[country] = (countryDist[country] ?? 0) + 1;
    const dk = primaryDomain.toLowerCase();
    domainDist[dk] = (domainDist[dk] ?? 0) + 1;
  }

  // ---- Reports (written in both dry-run and commit; harmless) -------------
  const droppedPath = "scripts/import/onboarding-dropped.csv";
  writeCsvReport(
    droppedPath,
    ["email", "reason"],
    dropped.map((d) => [d.email, d.reason]),
  );
  const conflictsPath = "scripts/import/onboarding-conflicts.csv";
  if (conflicts.length > 0) {
    writeCsvReport(
      conflictsPath,
      ["email", "stated_country", "timezone_raw", "resolved_timezone", "resolved_country"],
      conflicts.map((c) => [
        c.email,
        c.stated_country,
        c.timezone_raw,
        c.resolved_timezone,
        c.resolved_country,
      ]),
    );
  }

  // ---- Summary ------------------------------------------------------------
  const dropCounts: Record<string, number> = {};
  for (const d of dropped) dropCounts[d.reason] = (dropCounts[d.reason] ?? 0) + 1;
  const topDomains = Object.entries(domainDist)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);

  console.log("\n=== Onboarding import — " + (commit ? "COMMIT" : "DRY RUN (no DB writes)") + " ===");
  console.log(`CSV file                 : ${csvPath}`);
  console.log(`Rows in file             : ${totalRows}`);
  console.log(`Blank-email rows skipped : ${blankEmail}`);
  console.log(`Duplicate rows collapsed : ${collapsed} (kept latest 'Submitted At' per email)`);
  console.log(`Unique learners          : ${uniqueRows.length}`);
  console.log(`Dropped (out of scope / too sparse):`);
  for (const [reason, n] of Object.entries(dropCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${reason.padEnd(24)} ${n}`);
  }
  console.log(`Dropped total            : ${dropped.length}`);
  console.log(`FINAL kept for import    : ${records.length}`);
  console.log(`Country/timezone conflicts (kept, country set from timezone): ${conflicts.length}`);
  console.log(`\nBy country : ${JSON.stringify(countryDist)}`);
  console.log(`By timezone: ${JSON.stringify(zoneDist)}`);
  console.log(`Top primary domains (raw text, taxonomy mapping happens later):`);
  for (const [dom, n] of topDomains) console.log(`    ${String(n).padStart(4)}  ${dom}`);
  console.log(`\nReports written:`);
  console.log(`    dropped rows : ${droppedPath}`);
  if (conflicts.length > 0) console.log(`    conflicts    : ${conflictsPath}`);

  if (!commit) {
    console.log(
      "\nDRY RUN complete — nothing was written to the database." +
        "\nReview the summary + the dropped/conflicts report(s), then re-run with --commit.",
    );
    return;
  }

  // ---- COMMIT: insert NEW learners, refresh PROFILE of existing ones -------
  const supabase = createClient(url!, serviceKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Which emails already exist? (so we never clobber a claimed/consented account)
  const emails = records.map((r) => r.email as string);
  const existing = new Set<string>();
  const READ_CHUNK = 200;
  for (let i = 0; i < emails.length; i += READ_CHUNK) {
    const slice = emails.slice(i, i + READ_CHUNK);
    const { data, error } = await supabase.from("learner").select("email").in("email", slice);
    if (error) {
      console.error("Failed to read existing learners:", error.message);
      process.exit(1);
    }
    for (const row of data ?? []) existing.add((row.email as string).toLowerCase());
  }

  const toInsert = records.filter((r) => !existing.has(r.email as string));
  const toUpdate = records.filter((r) => existing.has(r.email as string));

  // New rows: consent-pending, named, not suspended, unclaimed (cold-start).
  let inserted = 0;
  const INS_CHUNK = 500;
  for (let i = 0; i < toInsert.length; i += INS_CHUNK) {
    const batch = toInsert.slice(i, i + INS_CHUNK).map((r) => ({
      ...r,
      status: "unclaimed",
      consent_status: "pending",
      participation_mode: "named",
      suspended: false,
    }));
    const { error } = await supabase.from("learner").insert(batch);
    if (error) {
      console.error("Insert batch failed:", error.message);
      process.exit(1);
    }
    inserted += batch.length;
    console.log(`  inserted ${inserted}/${toInsert.length}`);
  }

  // Existing rows: refresh PROFILE fields only — never touch account state
  // (status, consent_status, participation_mode, suspended, auth_user_id).
  let updated = 0;
  for (const rec of toUpdate) {
    const email = rec.email as string;
    const patch = { ...rec };
    delete patch.email;
    const { error } = await supabase.from("learner").update(patch).eq("email", email);
    if (error) {
      console.error(`Update failed for ${email}:`, error.message);
      process.exit(1);
    }
    updated++;
  }

  console.log(`\nCOMMIT complete. Inserted ${inserted} new, updated ${updated} existing.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * import-learners.ts — one-off CSV importer for the `learner` table.
 *
 * This is a STANDALONE command-line script, NOT part of the web app. It uses the
 * Supabase service-role key (which bypasses Row Level Security), so it must only
 * ever be run locally/server-side — never shipped to the browser.
 *
 * Run it like this (Node 20.6+, which loads the env file for you):
 *
 *   node --env-file=.env.local scripts/import-learners.ts
 *   node --env-file=.env.local scripts/import-learners.ts path/to/other.csv
 *
 * Required environment variables (read from .env.local via --env-file):
 *   NEXT_PUBLIC_SUPABASE_URL     — your Supabase project URL (already in .env.local)
 *   SUPABASE_SERVICE_ROLE_KEY    — the project's service_role / secret key (you add this)
 *
 * Behaviour:
 *   - reads the CSV (default: scripts/seed-data/dummy_learners.csv),
 *   - maps human-readable headers -> learner columns (one place to edit: HEADER_TO_COLUMN),
 *   - applies the brief's import transforms (IANA timezone, domain taxonomy, jsonb lists),
 *   - sets status='unclaimed' on NEW rows; leaves auth_user_id and all li_* fields null,
 *   - is idempotent: matches on email, inserting new learners and updating existing ones
 *     (so re-running never creates duplicates and never clobbers a claimed account),
 *   - prints a summary: read / inserted / updated / skipped (with reasons).
 *
 * It never reads or writes the sensitive bucket-(B) fields — they do not exist — and it
 * never invents data: anything missing in the CSV is stored as null.
 */

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

// ---------------------------------------------------------------------------
// 1. Header -> column mapping. THE ONE PLACE TO EDIT when swapping in a real
//    onboarding sheet: change the left-hand strings to match that sheet's
//    headers. The right-hand strings are the learner table's columns.
// ---------------------------------------------------------------------------
const HEADER_TO_COLUMN: Record<string, string> = {
  "Student email": "email",
  "Full name": "full_name",
  Cohort: "cohort",
  "LinkedIn profile URL": "linkedin_url",
  "Usual timezone": "timezone",
  Country: "country",
  "Primary coding language": "primary_language",
  "Experience with primary language (1-4)": "language_skill",
  "Total engineering experience (years)": "total_experience_years",
  "Most recent company": "recent_company",
  "Title at this company": "recent_title",
  "Level of this role": "recent_level",
  "Primary technical/professional domain": "primary_domain",
  "Experience in primary domain (years)": "primary_domain_years",
  "Secondary domain": "secondary_domain",
  "Primary domain of this role": "role_domain",
  "Interested in switching domains?": "wants_switch",
  "Which domain (target)": "target_domain",
  "Target companies": "target_companies",
  "Tech stack": "tech_stack",
  "Formal training/education": "education",
};

// ---------------------------------------------------------------------------
// 2. Fixed domain taxonomy + aliases. Free-text domains from the form are
//    mapped onto this small, controlled vocabulary so matching is consistent.
// ---------------------------------------------------------------------------
const DOMAIN_TAXONOMY = [
  "backend",
  "frontend",
  "fullstack",
  "data_ml",
  "mobile",
  "devops",
  "product",
  "other",
] as const;

// lowercased free-text -> taxonomy key
const DOMAIN_ALIASES: Record<string, string> = {
  backend: "backend",
  "back-end": "backend",
  "back end": "backend",
  "backend engineering": "backend",
  "server-side": "backend",
  "server side": "backend",
  api: "backend",
  frontend: "frontend",
  "front-end": "frontend",
  "front end": "frontend",
  web: "frontend",
  "web development": "frontend",
  ui: "frontend",
  fullstack: "fullstack",
  "full-stack": "fullstack",
  "full stack": "fullstack",
  "data science": "data_ml",
  "machine learning": "data_ml",
  ml: "data_ml",
  "data/ml": "data_ml",
  "data ml": "data_ml",
  "data engineering": "data_ml",
  data: "data_ml",
  ai: "data_ml",
  "artificial intelligence": "data_ml",
  mlops: "data_ml",
  mobile: "mobile",
  ios: "mobile",
  android: "mobile",
  "mobile engineering": "mobile",
  "react native": "mobile",
  flutter: "mobile",
  devops: "devops",
  sre: "devops",
  "site reliability": "devops",
  infrastructure: "devops",
  infra: "devops",
  "platform engineering": "devops",
  platform: "devops",
  cloud: "devops",
  product: "product",
  "product management": "product",
  pm: "product",
  "product manager": "product",
};

// ---------------------------------------------------------------------------
// 3. Timezone -> IANA mapping. Free-text labels become canonical IANA names;
//    anything that already looks like IANA ("Region/City") passes through.
// ---------------------------------------------------------------------------
const TIMEZONE_ALIASES: Record<string, string> = {
  pst: "America/Los_Angeles",
  pdt: "America/Los_Angeles",
  pt: "America/Los_Angeles",
  pacific: "America/Los_Angeles",
  "pacific time": "America/Los_Angeles",
  mst: "America/Denver",
  mdt: "America/Denver",
  mountain: "America/Denver",
  "mountain time": "America/Denver",
  cst: "America/Chicago",
  cdt: "America/Chicago",
  central: "America/Chicago",
  "central time": "America/Chicago",
  est: "America/New_York",
  edt: "America/New_York",
  et: "America/New_York",
  eastern: "America/New_York",
  "eastern time": "America/New_York",
  ist: "Asia/Kolkata",
  india: "Asia/Kolkata",
  "india standard time": "Asia/Kolkata",
  gmt: "Europe/London",
  utc: "Europe/London",
  bst: "Europe/London",
  london: "Europe/London",
  cet: "Europe/Berlin",
  cest: "Europe/Berlin",
  berlin: "Europe/Berlin",
  sgt: "Asia/Singapore",
  singapore: "Asia/Singapore",
};

// ---------------------------------------------------------------------------
// Small transform helpers
// ---------------------------------------------------------------------------
function textOrNull(v: string): string | null {
  const s = v.trim();
  return s === "" ? null : s;
}

function toInt(v: string): number | null {
  const s = v.trim();
  if (s === "") return null;
  const n = Number.parseInt(s, 10);
  return Number.isNaN(n) ? null : n;
}

function toBool(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (["yes", "y", "true", "1"].includes(s)) return true;
  if (["no", "n", "false", "0"].includes(s)) return false;
  return null;
}

// split a comma-separated cell into a clean array (null if empty) for jsonb
function toList(v: string): string[] | null {
  const items = v
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  return items.length === 0 ? null : items;
}

const unmappedDomains = new Set<string>();
function normalizeDomain(v: string): string | null {
  const s = v.trim().toLowerCase();
  if (s === "") return null;
  if (DOMAIN_ALIASES[s]) return DOMAIN_ALIASES[s];
  unmappedDomains.add(v.trim());
  return "other";
}

const unmappedTimezones = new Set<string>();
function normalizeTimezone(v: string): string | null {
  const raw = v.trim();
  if (raw === "") return null;
  if (raw.includes("/")) return raw; // already looks like an IANA name
  const hit = TIMEZONE_ALIASES[raw.toLowerCase()];
  if (hit) return hit;
  unmappedTimezones.add(raw);
  return raw; // keep original rather than invent one
}

// ---------------------------------------------------------------------------
// Minimal RFC-4180-ish CSV parser (handles quoted fields, commas and ""
// inside quotes, and \r\n). Avoids adding a CSV dependency.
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
      // ignore; the \n handles the row break
    } else {
      field += c;
    }
  }
  // flush trailing field/row if the file doesn't end with a newline
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Build a learner record (the columns we set on INSERT) from one CSV row.
// ---------------------------------------------------------------------------
function buildRecord(get: (col: string) => string): Record<string, unknown> {
  return {
    email: get("email").trim().toLowerCase(),
    full_name: textOrNull(get("full_name")),
    cohort: textOrNull(get("cohort")),
    linkedin_url: textOrNull(get("linkedin_url")),
    timezone: normalizeTimezone(get("timezone")),
    country: textOrNull(get("country")),
    primary_language: textOrNull(get("primary_language")),
    language_skill: toInt(get("language_skill")),
    total_experience_years: toInt(get("total_experience_years")),
    recent_company: textOrNull(get("recent_company")),
    recent_title: textOrNull(get("recent_title")),
    recent_level: textOrNull(get("recent_level")),
    primary_domain: normalizeDomain(get("primary_domain")),
    primary_domain_years: toInt(get("primary_domain_years")),
    secondary_domain: normalizeDomain(get("secondary_domain")),
    role_domain: normalizeDomain(get("role_domain")),
    wants_switch: toBool(get("wants_switch")),
    // target_domain is also normalized to the taxonomy (not explicitly required,
    // but keeps switch-matching consistent with the other domain fields).
    target_domain: normalizeDomain(get("target_domain")),
    target_companies: toList(get("target_companies")),
    tech_stack: toList(get("tech_stack")),
    education: textOrNull(get("education")),
    status: "unclaimed",
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const csvPath = process.argv[2] ?? "scripts/seed-data/dummy_learners.csv";

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "Missing env vars. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.\n" +
        "Run with: node --env-file=.env.local scripts/import-learners.ts",
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Parse CSV -> header row + data rows
  const text = readFileSync(csvPath, "utf8");
  const table = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (table.length === 0) {
    console.error(`CSV at ${csvPath} is empty.`);
    process.exit(1);
  }
  const headers = table[0];
  const dataRows = table.slice(1);

  // Map each header to its target column (unknown headers are ignored).
  const colForIndex = headers.map((h) => HEADER_TO_COLUMN[h.trim()] ?? null);

  let read = 0;
  let skippedNoEmail = 0;
  let skippedDup = 0;
  const seenEmails = new Set<string>();
  const records: Record<string, unknown>[] = [];

  for (const cells of dataRows) {
    read++;
    const byCol: Record<string, string> = {};
    colForIndex.forEach((col, idx) => {
      if (col) byCol[col] = cells[idx] ?? "";
    });
    const get = (col: string) => byCol[col] ?? "";

    const email = get("email").trim().toLowerCase();
    if (email === "") {
      skippedNoEmail++;
      continue;
    }
    if (seenEmails.has(email)) {
      skippedDup++;
      continue;
    }
    seenEmails.add(email);
    records.push(buildRecord(get));
  }

  // Idempotency without a DB unique constraint on email: look up which of these
  // emails already exist, then INSERT new ones and UPDATE existing ones.
  const emails = records.map((r) => r.email as string);
  const existing = new Set<string>();
  const CHUNK = 200;
  for (let i = 0; i < emails.length; i += CHUNK) {
    const slice = emails.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from("learner")
      .select("email")
      .in("email", slice);
    if (error) {
      console.error("Failed to read existing learners:", error.message);
      process.exit(1);
    }
    for (const row of data ?? []) existing.add((row.email as string).toLowerCase());
  }

  const toInsert = records.filter((r) => !existing.has(r.email as string));
  const toUpdate = records.filter((r) => existing.has(r.email as string));

  let inserted = 0;
  if (toInsert.length > 0) {
    const { error } = await supabase.from("learner").insert(toInsert);
    if (error) {
      console.error("Insert failed:", error.message);
      process.exit(1);
    }
    inserted = toInsert.length;
  }

  // On update, don't touch status (preserve a claimed account) or the match key.
  let updated = 0;
  for (const rec of toUpdate) {
    const email = rec.email as string;
    const patch = { ...rec };
    delete patch.email;
    delete patch.status;
    const { error } = await supabase
      .from("learner")
      .update(patch)
      .eq("email", email);
    if (error) {
      console.error(`Update failed for ${email}:`, error.message);
      process.exit(1);
    }
    updated++;
  }

  // Summary
  console.log("\n=== Import summary ===");
  console.log(`CSV file        : ${csvPath}`);
  console.log(`Rows read       : ${read}`);
  console.log(`Inserted (new)  : ${inserted}`);
  console.log(`Updated (exists): ${updated}`);
  console.log(
    `Skipped         : ${skippedNoEmail + skippedDup} ` +
      `(missing email: ${skippedNoEmail}, duplicate email in file: ${skippedDup})`,
  );
  if (unmappedDomains.size > 0) {
    console.log(
      `Note: domains mapped to 'other' (add to DOMAIN_ALIASES if wanted): ${[...unmappedDomains].join(", ")}`,
    );
  }
  if (unmappedTimezones.size > 0) {
    console.log(
      `Note: timezones kept as-is (not in TIMEZONE_ALIASES): ${[...unmappedTimezones].join(", ")}`,
    );
  }
  console.log(`Taxonomy in use : ${DOMAIN_TAXONOMY.join(", ")}`);
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

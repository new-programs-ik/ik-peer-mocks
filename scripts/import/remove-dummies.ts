/**
 * remove-dummies.ts — STAGING cleanup: remove ONLY the original seed/dummy
 * learners, keeping every real (CSV-imported) learner and three protected
 * accounts.
 *
 * This is a STANDALONE command-line script, NOT part of the web app. It uses the
 * Supabase service-role key (bypasses Row Level Security), so it must only ever
 * run locally/server-side against STAGE — never the browser, never production.
 *
 * Run it like this (Node 20.6+, which loads the env file for you):
 *
 *   # DRY RUN (default): print exactly which learners WOULD be removed and the
 *   # safety checks. Writes NOTHING.
 *   node --env-file=.env.local scripts/import/remove-dummies.ts
 *
 *   # COMMIT: actually remove the dummy learners.
 *   node --env-file=.env.local scripts/import/remove-dummies.ts --commit
 *
 * Required environment variables (STAGE; same as the importer):
 *   NEXT_PUBLIC_SUPABASE_URL     — the STAGE Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY    — the STAGE project's service_role / secret key
 *
 * HOW DUMMIES ARE IDENTIFIED (safely — never "everything except the keep-list"):
 *   - We read the original seed file scripts/seed-data/dummy_learners.csv and
 *     build the set of seed emails (normalized lower/trim). A learner is a dummy
 *     ONLY if their email is in that seed set. If the seed file is missing or has
 *     no emails, the script STOPS rather than guessing.
 *   - The three protected accounts are ALWAYS excluded from deletion, even if one
 *     somehow appeared in the seed set.
 *
 * HOW REMOVAL WORKS (approach):
 *   - We REUSE the existing deletion logic's graceful unwind, the SECURITY
 *     DEFINER helper public._leaver_cleanup(p_leaver) (migration 0022), once per
 *     dummy. It cancels the dummy's scheduled sessions (freeing the slot and
 *     REOPENING the other party's request), cancels pending invitations in both
 *     directions, and closes the dummy's own open requests — so the OTHER party
 *     is never left with an orphaned slot/closed request.
 *   - We then HARD-DELETE the dummy rows in dependency-safe order (the
 *     task-sanctioned alternative to the in-place anonymize), so the seed rows
 *     are physically gone rather than left as scrubbed "Former member"
 *     skeletons. FK-referencing rows are removed/cleared first, learner last
 *     (profile + reliability cascade automatically).
 *
 * Idempotent: re-running finds no dummies left and does nothing.
 */

import { readFileSync } from "node:fs";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

const SEED_CSV = "scripts/seed-data/dummy_learners.csv";

// Real accounts to protect no matter what (normalized lower-case).
const PROTECTED_EMAILS = new Set(
  [
    "new-programs@interviewkickstart.com",
    "adil.panwar@interviewkickstart.com",
    "panwaradil@gmail.com",
  ].map((e) => e.toLowerCase()),
);

// --- minimal RFC-4180-ish CSV parser (quoted fields, "" escapes, \r\n) -------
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
      // ignore — \n handles the row break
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

// Read the seed CSV and return the normalized set of seed emails. Throws (STOP)
// if the file is missing/empty or has no recognizable email column.
function readSeedEmails(): Set<string> {
  let text: string;
  try {
    text = readFileSync(SEED_CSV, "utf8");
  } catch {
    throw new Error(
      `Could not find the seed file at ${SEED_CSV}. STOPPING — I will not guess ` +
        `which learners are dummies. Place the original seed CSV there and re-run.`,
    );
  }
  const table = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (table.length < 2) {
    throw new Error(`Seed file ${SEED_CSV} has no data rows. STOPPING.`);
  }
  const headers = table[0].map((h) => h.trim().toLowerCase());
  // The seed importer's header for the key column is "Student email".
  const emailIdx = headers.findIndex((h) => h === "student email" || h === "email");
  if (emailIdx === -1) {
    throw new Error(
      `Seed file ${SEED_CSV} has no "Student email" column. STOPPING (won't guess).`,
    );
  }
  const emails = new Set<string>();
  for (const cells of table.slice(1)) {
    const e = (cells[emailIdx] ?? "").trim().toLowerCase();
    if (e !== "") emails.add(e);
  }
  if (emails.size === 0) {
    throw new Error(`Seed file ${SEED_CSV} contained no emails. STOPPING.`);
  }
  return emails;
}

// Look up the learner rows whose email is in `emails` (chunked .in() queries).
type LearnerRow = {
  id: string;
  email: string;
  full_name: string | null;
  status: string | null;
  auth_user_id: string | null;
  deleted_at: string | null;
};
async function learnersByEmail(
  supabase: SupabaseClient,
  emails: string[],
): Promise<LearnerRow[]> {
  const out: LearnerRow[] = [];
  const CHUNK = 200;
  for (let i = 0; i < emails.length; i += CHUNK) {
    const slice = emails.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from("learner")
      .select("id, email, full_name, status, auth_user_id, deleted_at")
      .in("email", slice);
    if (error) throw new Error(`Failed to read learners: ${error.message}`);
    out.push(...((data ?? []) as LearnerRow[]));
  }
  return out;
}

// Count rows of a table matching dummy ids on any of the given columns (OR).
async function countRefs(
  supabase: SupabaseClient,
  table: string,
  columns: string[],
  ids: string[],
): Promise<number> {
  if (ids.length === 0) return 0;
  const orFilter = columns.map((c) => `${c}.in.(${ids.join(",")})`).join(",");
  const { count, error } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true })
    .or(orFilter);
  if (error) throw new Error(`Failed to count ${table}: ${error.message}`);
  return count ?? 0;
}

async function main() {
  const args = process.argv.slice(2);
  const commit = args.includes("--commit");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "Missing env vars. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (STAGE).\n" +
        "Run with: node --env-file=.env.local scripts/import/remove-dummies.ts",
    );
    process.exit(1);
  }
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // --- 1. Build the seed-email set, then strip the protected accounts --------
  const seedEmails = readSeedEmails(); // throws/STOPs if it can't be found
  let removedProtectedFromSeed = 0;
  for (const p of PROTECTED_EMAILS) {
    if (seedEmails.delete(p)) removedProtectedFromSeed++;
  }
  console.log(`Seed file            : ${SEED_CSV}`);
  console.log(`Seed emails (dummies): ${seedEmails.size}`);
  if (removedProtectedFromSeed > 0) {
    console.log(
      `NOTE: ${removedProtectedFromSeed} protected account(s) were present in the seed file ` +
        `and have been EXCLUDED from deletion.`,
    );
  }

  // --- 2. Find which of those seed emails actually exist in STAGING ----------
  const dummies = await learnersByEmail(supabase, [...seedEmails]);

  // SAFETY: a deletion target must (a) be a seed email and (b) never be protected.
  const unsafe = dummies.filter((d) => PROTECTED_EMAILS.has(d.email.toLowerCase()));
  if (unsafe.length > 0) {
    console.error(
      "ABORT: a protected account ended up in the delete set — this should be impossible:\n" +
        unsafe.map((u) => `  ${u.email}`).join("\n"),
    );
    process.exit(1);
  }
  const dummyIds = dummies.map((d) => d.id);
  const foundEmails = new Set(dummies.map((d) => d.email.toLowerCase()));
  const notInDb = [...seedEmails].filter((e) => !foundEmails.has(e));

  // --- 3. Safety confirmations (protected accounts + totals) -----------------
  const protectedRows = await learnersByEmail(supabase, [...PROTECTED_EMAILS]);
  const { count: totalLearners } = await supabase
    .from("learner")
    .select("*", { count: "exact", head: true });

  console.log(`\n=== Dummy removal — ${commit ? "COMMIT" : "DRY RUN (no writes)"} ===`);
  console.log(`Total learners in DB     : ${totalLearners ?? "?"}`);
  console.log(`Dummies present in DB     : ${dummies.length}`);
  console.log(`Seed emails not in DB     : ${notInDb.length} (already absent / never imported)`);
  console.log(`Will remain after removal : ${(totalLearners ?? 0) - dummies.length}`);

  console.log(`\nProtected accounts (MUST survive):`);
  for (const p of PROTECTED_EMAILS) {
    const row = protectedRows.find((r) => r.email.toLowerCase() === p);
    const inDelete = dummyIds.includes(row?.id ?? "");
    console.log(
      `  ${row ? "present" : "absent "} | excluded-from-delete: ${!inDelete ? "YES" : "NO!!"} | ${p}`,
    );
  }
  // Hard guarantee restated: the delete set is built ONLY from seed emails.
  console.log(
    `\nGuarantee: every target is a seed email; no protected account and no ` +
      `non-seed (real/imported) learner is in the delete set.`,
  );

  console.log(`\nLearners that WOULD be removed (${dummies.length}):`);
  for (const d of dummies) {
    console.log(
      `  ${d.email}  |  ${d.full_name ?? "(no name)"}  |  status=${d.status ?? "?"}` +
        `${d.auth_user_id ? "  |  CLAIMED(auth)" : ""}${d.deleted_at ? "  |  already-deleted_at" : ""}`,
    );
  }

  // --- 4. Impact: dependent rows + any shared with a NON-dummy party ---------
  if (dummyIds.length > 0) {
    const reqN = await countRefs(supabase, "request", ["requester_id"], dummyIds);
    const sesN = await countRefs(
      supabase,
      "session",
      ["requester_learner_id", "partner_learner_id"],
      dummyIds,
    );
    const invN = await countRefs(
      supabase,
      "invitation",
      ["invitee_learner_id", "inviter_learner_id"],
      dummyIds,
    );
    const fbN = await countRefs(
      supabase,
      "feedback",
      ["reviewer_learner_id", "recipient_learner_id"],
      dummyIds,
    );
    console.log(
      `\nDependent rows referencing dummies: requests=${reqN}, sessions=${sesN}, ` +
        `invitations=${invN}, feedback=${fbN}`,
    );

    // Flag any session/invitation a dummy shares with a NON-dummy (real/protected)
    // counterparty — those shared test artifacts will be unwound + removed.
    const dummySet = new Set(dummyIds);
    const { data: sShared } = await supabase
      .from("session")
      .select("id, status, requester_learner_id, partner_learner_id")
      .or(
        `requester_learner_id.in.(${dummyIds.join(",")}),partner_learner_id.in.(${dummyIds.join(",")})`,
      );
    const sharedSessions = (sShared ?? []).filter(
      (s) => !dummySet.has(s.requester_learner_id) || !dummySet.has(s.partner_learner_id),
    );
    const { data: iShared } = await supabase
      .from("invitation")
      .select("id, status, invitee_learner_id, inviter_learner_id")
      .or(
        `invitee_learner_id.in.(${dummyIds.join(",")}),inviter_learner_id.in.(${dummyIds.join(",")})`,
      );
    const sharedInvites = (iShared ?? []).filter(
      (i) => !dummySet.has(i.invitee_learner_id) || (i.inviter_learner_id && !dummySet.has(i.inviter_learner_id)),
    );
    if (sharedSessions.length > 0 || sharedInvites.length > 0) {
      console.log(
        `\n⚠️  Some dummies share test artifacts with a NON-dummy (real/protected) account:`,
      );
      console.log(
        `    shared sessions=${sharedSessions.length}, shared invitations=${sharedInvites.length}`,
      );
      console.log(
        `    These are cancelled/unwound (slots freed, the real party's request reopened) ` +
          `then removed. The real account itself is NOT deleted.`,
      );
    } else {
      console.log(`\nNo dummy shares a session/invitation with a real/protected account.`);
    }
  }

  if (!commit) {
    console.log(
      "\nDRY RUN complete — nothing was written. Review the list above, then re-run with --commit.",
    );
    return;
  }
  if (dummyIds.length === 0) {
    console.log("\nNothing to remove. Done.");
    return;
  }

  // --- 5. COMMIT: reuse _leaver_cleanup per dummy, then dependency-safe delete
  console.log(`\nUnwinding ${dummyIds.length} dummies via _leaver_cleanup (reused) ...`);
  for (const id of dummyIds) {
    const { error } = await supabase.rpc("_leaver_cleanup", { p_leaver: id });
    if (error) {
      console.error(
        `_leaver_cleanup failed for ${id}: ${error.message}\n` +
          `(If this is a permission error, grant execute on public._leaver_cleanup to service_role.)`,
      );
      process.exit(1);
    }
  }

  // Clear nullable learner-references on rows we are NOT deleting, so the final
  // learner delete can't be blocked by a stray audit/no-show pointer.
  const idList = dummyIds;
  async function clearRef(table: string, column: string) {
    const { error } = await supabase.from(table).update({ [column]: null }).in(column, idList);
    if (error) throw new Error(`Failed clearing ${table}.${column}: ${error.message}`);
  }
  await clearRef("session", "cancelled_by_learner_id");
  await clearRef("session", "no_show_learner_id");
  await clearRef("session", "outcome_reported_by_learner_id");
  await clearRef("session", "reschedule_proposed_by_learner_id");
  await clearRef("learner", "suspended_by_learner_id");
  await clearRef("moderation_log", "author_learner_id");
  await clearRef("admin_audit_log", "admin_learner_id");

  // Dependency-safe hard delete (children first). Each returns an exact count.
  async function del(table: string, build: (q: any) => any): Promise<number> {
    const { count, error } = await build(supabase.from(table).delete({ count: "exact" }));
    if (error) throw new Error(`Delete from ${table} failed: ${error.message}`);
    return count ?? 0;
  }

  const fbDel = await del("feedback", (q) =>
    q.or(`reviewer_learner_id.in.(${idList.join(",")}),recipient_learner_id.in.(${idList.join(",")})`),
  );
  const sesDel = await del("session", (q) =>
    q.or(`requester_learner_id.in.(${idList.join(",")}),partner_learner_id.in.(${idList.join(",")})`),
  );
  const invDel = await del("invitation", (q) =>
    q.or(`invitee_learner_id.in.(${idList.join(",")}),inviter_learner_id.in.(${idList.join(",")})`),
  );
  // Deleting the dummy's requests cascades slot, request-owned invitations, and
  // request_suggestions_cache (all ON DELETE CASCADE).
  const reqDel = await del("request", (q) => q.in("requester_id", idList));
  // Finally the learner rows (profile + reliability cascade).
  const lrnDel = await del("learner", (q) => q.in("id", idList));

  // --- 6. Verify + summary --------------------------------------------------
  const remaining = await learnersByEmail(supabase, [...seedEmails]);
  console.log(`\n=== COMMIT complete ===`);
  console.log(`Deleted: learners=${lrnDel}, requests=${reqDel}, sessions=${sesDel}, ` +
    `invitations=${invDel}, feedback=${fbDel}`);
  console.log(`Seed-email learners still present after run: ${remaining.length} (expect 0)`);
  if (remaining.length > 0) {
    console.log("  still present:");
    for (const r of remaining) console.log(`    ${r.email}`);
  }
  // Re-confirm protected accounts survived.
  const protAfter = await learnersByEmail(supabase, [...PROTECTED_EMAILS]);
  console.log(`Protected accounts still present: ${protAfter.length}/${PROTECTED_EMAILS.size}`);
  console.log("Done.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

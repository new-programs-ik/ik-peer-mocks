// Server side (no imports). When a database call fails inside a server action,
// the real message is for us, not for the learner: it can name tables, columns
// and constraints. Log it with where it happened and answer with a bare
// "error"; the screen then shows its own plain sentence (see actionMessage in
// lib/safe-action.ts).
export function failed(
  where: string,
  error: { message?: string } | null | undefined,
): { ok: false; reason: "error" } {
  console.error(`[action] ${where} failed: ${error?.message ?? "no details"}`);
  return { ok: false, reason: "error" };
}

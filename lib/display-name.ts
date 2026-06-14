// Centralized identity-display rule (client- and server-safe; no imports).
//
// A learner in participation_mode 'anonymous' is shown to OTHER users as a
// generic label while browsing/matching (pre-booking). Once a session is BOOKED
// with a partner, the real name is revealed (pass revealed=true) — and the
// calendar invite shows real names normally. A deleted learner's name is already
// scrubbed to "Former member" in the database, so it flows through unchanged.

export const ANON_LABEL = "IK Learner";

export function displayNameFor(opts: {
  realName: string | null;
  participationMode: string | null | undefined;
  revealed: boolean; // true in a booked/partner context
}): string {
  const { realName, participationMode, revealed } = opts;
  if (participationMode === "anonymous" && !revealed) return ANON_LABEL;
  return realName ?? ANON_LABEL;
}

// Centralized identity-display rule (client- and server-safe; no imports).
//
// A learner in participation_mode 'anonymous' is shown to OTHER users as a
// generic label while browsing/matching (pre-booking). Once a session is BOOKED
// with a partner, the real name is revealed (pass revealed=true) — and the
// calendar invite shows real names normally. A deleted learner's name is already
// scrubbed to "Former member" in the database, so it flows through unchanged.

export const ANON_LABEL = "IK Learner";

// Some imported learner rows carry a name that is still scrambled (encrypted)
// from the source export, e.g. "v1:3Iawx8ROYC9UKpLokup1rA== v1:3kx7EmFX…==".
// Treat that as "no name" so it is never shown. The real fix is re-importing
// those names from a clean export; this is only the safety net.
const SCRAMBLED_NAME = /^v\d+:[A-Za-z0-9+/=_\-\s:]+$/;

export function readableName(name: string | null | undefined): string | null {
  const n = (name ?? "").trim();
  if (!n || SCRAMBLED_NAME.test(n)) return null;
  return n;
}

export function displayNameFor(opts: {
  realName: string | null;
  participationMode: string | null | undefined;
  revealed: boolean; // true in a booked/partner context
}): string {
  const { realName, participationMode, revealed } = opts;
  if (participationMode === "anonymous" && !revealed) return ANON_LABEL;
  return readableName(realName) ?? ANON_LABEL;
}

// Client-safe helpers for the two gates every participating action can hit
// (its only import is a plain .ts file, so node-run checks can load it too):
//   * 'consent_required'  -> the person has to agree to the rules first. They
//     are sent to the consent screen and brought back to where they were.
//   * 'account_suspended' -> a normal failed result. `actionMessage` in
//     lib/safe-action.ts supplies SUSPENDED_MESSAGE, and the screen shows it in
//     place (it used to be a browser alert that left the button stuck).
import { SUPPORT_EMAIL } from "./support.ts";

export const SUSPENDED_MESSAGE = `Your account is suspended, so this isn't available. If you think that's a mistake, email ${SUPPORT_EMAIL}.`;

// The consent screen, with the way back. /consent only accepts a path on this
// site for `next` (lib/safe-next.ts), so a tampered value falls back to Home.
export function consentUrl(from: string): string {
  return `/consent?next=${encodeURIComponent(from)}`;
}

// Returns true only when the page is leaving for the consent screen, so the
// caller can stop handling the result.
export function maybeConsentRedirect(reason?: string): boolean {
  if (reason !== "consent_required" || typeof window === "undefined") return false;
  window.location.href = consentUrl(window.location.pathname + window.location.search);
  return true;
}

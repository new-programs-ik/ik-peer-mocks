// Client-safe helper used by every participating action handler. When a server
// action is blocked by the participation gate, this turns the typed reason into a
// friendly outcome and returns true so the caller can stop handling the result:
//   * 'consent_required'  -> send the user to the consent screen.
//   * 'account_suspended' -> show a friendly suspension notice (no redirect).
export const SUSPENDED_MESSAGE =
  "Your account is suspended, so this action isn't available. Please contact your program team.";

export function maybeConsentRedirect(reason?: string): boolean {
  if (reason === "consent_required") {
    window.location.href = "/consent";
    return true;
  }
  if (reason === "account_suspended") {
    if (typeof window !== "undefined") window.alert(SUSPENDED_MESSAGE);
    return true;
  }
  return false;
}

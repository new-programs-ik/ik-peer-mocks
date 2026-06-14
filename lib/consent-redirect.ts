// Client-safe helper: when a participating server action returns
// 'consent_required', send the user to the consent screen. Returns true if it
// redirected (so the caller can stop handling the result).
export function maybeConsentRedirect(reason?: string): boolean {
  if (reason === "consent_required") {
    window.location.href = "/consent";
    return true;
  }
  return false;
}

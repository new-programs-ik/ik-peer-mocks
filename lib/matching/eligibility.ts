import type { Learner, RequestRow } from "./types.ts";

// Since late Nov 2025 the onboarding export carries emails encrypted by Uplevel
// ("v1:..."), and those imported rows were stored as-is. A learner like that who
// has never signed in can't be reached: invite/booking emails would go to the
// scrambled address and never arrive. Signing in fixes it (the account's real
// email comes from Google), so anyone signed in counts as reachable.
const SCRAMBLED_EMAIL = /^v\d+:/i;

export function isReachable(c: Pick<Learner, "email" | "auth_user_id">): boolean {
  if (c.auth_user_id) return true;
  return !SCRAMBLED_EMAIL.test((c.email ?? "").trim());
}

// Hard eligibility rules (intentionally thin). A candidate is excluded if any
// rule fails. We do NOT filter on availability, interview type, or language here
// — those are scoring signals or settled later at the invite step.
export function filterEligible(
  requester: Learner,
  request: RequestRow,
  candidates: Learner[],
): Learner[] {
  return candidates.filter((c) => {
    // 1. Never match the requester with themselves.
    if (c.id === request.requester_id) return false;

    // 1b. Matchability by consent/participation. Cold-start preserved: imported
    //     learners (consent 'pending' + mode 'named') stay matchable. Excluded:
    //     anyone who left (deleted_at), declined consent, or chose 'none'.
    //     Anonymous = matchable (name is hidden downstream, not here).
    if (c.deleted_at) return false;
    if (c.consent_status === "declined") return false;
    if (c.participation_mode !== "named" && c.participation_mode !== "anonymous") return false;

    // 1c. Reachable: not an encrypted-email import that has never signed in.
    if (!isReachable(c)) return false;

    // 1d. Suspended by an admin: offered to no one.
    if (c.suspended === true) return false;

    // 1e. Test accounts are a sandbox: a test account only ever sees other test
    //     accounts, and ordinary learners never see a test account.
    if ((c.is_test_account === true) !== (requester.is_test_account === true)) return false;

    // 2. Cross-country rule: if the request is NOT open to other countries, the
    //    candidate must be in the same country as the requester. (If the
    //    requester's country is unknown, we can't restrict, so we don't.)
    if (!request.cross_country_ok && requester.country) {
      if (c.country !== requester.country) return false;
    }

    return true;
  });
}

# IK Peer Mocks — Read-only Project Audit

**Scope:** correctness, data integrity/concurrency, security/RLS, privacy/anonymity, gaps vs. the
brief, error handling, UX states, and low-risk improvements.
**Method:** direct reading of the SQL migrations (0001–0023), the server actions, `lib/`, the
matching engine, and the UI components, plus three focused sub-audits. Booking/concurrency SQL was
read line-by-line.
**Nothing was changed.** Every item below is a recommendation only.

> Deliberate decisions listed in the audit brief (matching weights, 50/50 confidence blend,
> cold-start matchability, moderation fail-open, best-effort email/calendar in test mode, 90-min
> sessions, no sensitive fields, dummy data / deferred production cutover) were treated as intended
> and are **not** reported as defects. Where one creates a concrete correctness/privacy risk, it is
> flagged explicitly as "by design — risk noted."

---

## Executive summary

The architecture is sound. RLS is consistently own-row/participant-scoped, the atomic booking
functions use the right `FOR UPDATE` locks and capacity/overlap checks, and the consent gate is
present in every participating server action. **No Critical data-integrity or access-control holes
were found.**

The most material findings are **privacy consistency gaps around anonymous mode**: the in-app reads
correctly anonymize an anonymous learner, but **two notification emails and the AI match rationale
can still expose (or allow re-identification of) an anonymous learner before a session is booked.**
These are latent today because email is in test mode, but they activate at the (planned) email
cutover. There is also a **data-compatibility risk**: the newly-required LinkedIn URL validation
rejects the bare `linkedin.com/<vanity>` URLs that appear in the sample data.

Top priorities are listed at the end.

---

## 1. Correctness & consistency

### 1.1 (Low, by design — risk noted) Superseded `confirm_reschedule` body exists in 0018, corrected in 0019
`supabase/migrations/0018_session_start_and_reschedule.sql` lines 327–332 clear
`reschedule_proposed_by_learner_id` / `reschedule_proposed_late` on confirm; `0019` re-defines
`confirm_reschedule` to **keep** those markers so `recompute_reliability` can count late
reschedules. Because migrations run in order, the 0019 version wins — **this is correct as applied.**
No action needed beyond awareness; just noting that reading 0018 alone is misleading.

### 1.2 (Low) Sessions stuck in `needs_reconfirmation` never auto-complete
`complete_due_sessions()` (`0019`) only flips `status='scheduled'` rows whose `end_time` has passed.
A session left in `needs_reconfirmation` (request times were edited, party never re-picked) whose
window passes will **never** become `completed` or `no_show`, so it lingers and never contributes to
history. **Suggested:** a periodic sweep that expires stale `needs_reconfirmation` sessions (e.g. to
`cancelled`) after the request expires.

### 1.3 (Low) Feedback unavailable for up to 15 minutes after a session ends
`submit_feedback` requires `status='completed'`, but auto-completion runs on the 15-min pg_cron.
Between a session's end and the next cron tick, feedback is blocked unless a participant clicks "It
happened" (which completes it immediately). **Suggested:** allow `submit_feedback` when
`end_time < now()` even if the cron hasn't flipped the row yet (it already updates status anyway).

### 1.4 (Low) `report_session_outcome` note moderation drop vs. CLAUDE.md
Matches the documented "optional note dropped on flag" behaviour — **consistent.** No issue;
verified for completeness.

---

## 2. Data integrity & concurrency

The booking/confirm/reschedule/cancel functions were read in full. **The core guarantees hold:**

- **Same-slot double-book:** prevented. `confirm_invitation` / `confirm_handraise` /
  `reconfirm_session` / `confirm_reschedule` all `select … from slot … for update` and re-check
  `status = 'open'` after acquiring the lock (`0018` lines 53–54, 152–153, 206–207, 298–299).
- **Capacity race across different slots of the same request:** prevented. Each booking function
  takes `select … from request … for update` (`0018` lines 52, 151, 205, 297), which serialises
  concurrent confirms on the same request; the post-insert re-count then closes the request. Good.
- **Overlap/no-double-book-a-person:** each checks for an overlapping `scheduled` session for both
  parties before booking (`0018` lines 64–68, 164–168, 217–221, 316–320). Good.

### 2.1 (Low/Medium) Inconsistent lock ordering → possible deadlock between edit and confirm/cancel
`apply_request_slot_changes` locks **request first**, then `UPDATE`s the request's sessions
(acquiring session row locks) (`0018` lines 371, 402–405). The confirm/cancel/reschedule functions
lock **session/invitation first, then request** (e.g. `confirm_reschedule` `0018` lines 288→297;
`cancel_session` locks the session then reopens the request). If an owner edits a request's slots at
the same instant the other party confirms a reschedule/cancels, Postgres can detect a **deadlock and
abort one transaction** with a raw error. No data corruption (one side simply fails), but the user
sees a generic failure. **Suggested:** lock the `request` row first in all of these functions (a
consistent order), or catch `deadlock_detected` and return a friendly "please retry." *Low
probability; flagged because it touches the booking/concurrency area.*

### 2.2 (Low) Reliability late-reschedule counting is "latest only"
`recompute_reliability` counts a late reschedule from the single
`reschedule_proposed_by_learner_id` / `reschedule_proposed_late` pair stored on the session. A
second late proposal overwrites the first, and `reject_reschedule` clears the markers, so repeated
or rejected late proposals under- or over-count by one. Minor reputational accuracy only. **Suggested
(optional):** if precise counting matters, record reschedule events in a small history table or
counter rather than on the session row.

### 2.3 (Unsure — verify) `cancelled_late` / late markers set but reliability is "counts → score"
The reliability model reads persisted counters and recomputes a 0–100 score deterministically, which
is correct. Worth a one-time manual check that `recompute_reliability`'s `late_cancel` /
`late_reschedule` / `late_edit` (request `edited_late_count`) / `late_rescind` sources are all
actually being written by the live function versions (some were added/edited across 0013/0014/0018/
0019). I did not find a discrepancy, but a quick "create one of each event and recompute" pass would
confirm end-to-end.

---

## 3. Security & access control

**No Critical/High access-control issues found.** RLS is enabled on every table; policies are
own-row (learner/profile/reliability/request/slot) or participant-scoped (invitation/session/
feedback), and `scheduled_action` / `moderation_log` have RLS on with **no** policy (service-role
only) — correct. Every `SECURITY DEFINER` mutation resolves the caller via `auth.uid()` and verifies
ownership/participation before acting; every parameterised read (`get_session_detail`,
`get_session_feedback`, `get_my_*`) returns null/empty for non-participants.

### 3.1 (Low, by design) Request-creation consent enforced only by DB trigger, not a server action
`/request/new` inserts client-side; consent is enforced by the `enforce_request_consent` BEFORE
INSERT trigger (`0022`), and the form catches `consent_required` and redirects to `/consent`. This
**is** server-side enforcement (the trigger runs in the DB), so it is **not a gap** — only an
inconsistency with the `requireConsent()` pattern used everywhere else. **Suggested (optional):** for
consistency and a cleaner error, also call `requireConsent` in `app/request/actions.ts` before the
moderation check.

### 3.2 (Medium, by design — risk noted) Unilateral no-show can damage another learner's reliability
`report_session_outcome` (`0019`) lets either participant mark the **other** as a no-show
(`no_show_learner_id = v_other`), with a heavy −35 reliability penalty. The only guard is the
*mutual* dispute path (both report the other → `outcome_disputed`, penalise neither). If A falsely
reports B and B never reports back, **B is penalised on A's say-so alone.** CLAUDE.md documents this
as intended, so this is a design risk rather than a bug. **Suggested:** require both-party
confirmation for a no-show to count, or down-weight an un-corroborated unilateral no-show, or add an
operator review queue (a `flagged`/review surface already exists conceptually for moderation).

---

## 4. Privacy & anonymity

In-app reads are correctly anonymised: `get_open_board`, `get_my_incoming_handraises`, and
`get_my_pending_invitations` all render an anonymous learner as `IK Learner` (`0022`), the matching
engine nulls an anonymous candidate's `name` **and** `linkedinUrl` in `toMatch`
(`lib/matching/index.ts`), and the match card omits the LinkedIn link cleanly when null. Deletion
scrubs identity (`_scrub_identity`: name→"Former member", email→placeholder, LinkedIn/normalized/
li_*/company/title/targets/stack/education nulled, `auth_user_id` unlinked) and intentionally
anonymises-in-place for shared rows rather than breaking FKs. Sensitive fields (salary, work
authorisation, gender, race, veteran status) are **not** present in the schema, the agent prompts, or
the matching input — confirmed.

**But three places can still expose / re-identify an anonymous learner *before* a session is booked:**

### 4.1 (High — latent; would be Critical at email cutover) Pre-booking emails use the real name
- **Invitation email:** `app/invitations/actions.ts` lines 50–52 selects the inviter's `full_name`
  (no `participation_mode` check) and passes it to `notifyInvitationReceived` →
  `lib/email/templates.ts invitationReceived` puts it in the **subject and body**. If the inviter
  (request owner) is in anonymous mode, the invitee's email reveals their real name, even though the
  in-app `get_my_pending_invitations` shows `IK Learner`.
- **Hand-raise email:** `lib/email/notify.ts notifyHandraiseReceived` selects the volunteer's
  `full_name` directly (no mode check) → `handraiseReceived` template subject/body. An anonymous
  volunteer's real name is emailed to the request owner before they confirm.
- Post-booking emails (invitation_accepted, handraise confirmed, cancelled, reschedule, feedback)
  are fine — identity is revealed once booked.
- **Risk:** breaks the anonymity guarantee via email. **Latent now** because `EMAIL_REDIRECT_TO` test
  mode sends everything to one operator inbox, but it activates the moment real email is turned on (a
  known next step). **Suggested:** resolve these display names through the same anonymity rule
  (`displayNameFor` / fetch `participation_mode` and substitute `IK Learner`) before sending.
  *Touches privacy + the email cutover — handle with care.*

### 4.2 (Medium) Anonymous volunteer re-identifiable via `volunteer_summary` on the hand-raise list
`get_my_incoming_handraises` (`0022`) anonymises `volunteer_name` to `IK Learner` **but still
returns** `volunteer_summary` (the AI `profile_summary`), which `app/invitations/handraises-list.tsx`
renders. A profile summary can contain identifying specifics (seniority, employer, niche), letting
the request owner re-identify an anonymous volunteer before confirming. **Suggested:** omit
`volunteer_summary` for anonymous volunteers (or until the hand-raise is confirmed). *Note: the
pending-invitation and board reads do **not** return a summary, so this is the only such leak.*

### 4.3 (Medium) AI match rationale can echo an anonymous candidate's employer
`lib/matching/ai-score.ts` passes `recent_company`, `recent_title`, and `profile_summary` for every
candidate (no anonymity filter) to the matching agent, and the agent's `rationale` (≤200 chars) is
shown on the match card to the requester. For an anonymous candidate, a rationale like "…currently at
<Company>…" re-identifies them. The model is *told* not to use sensitive attributes, but employer
isn't classified as sensitive and the data is in its context. **Suggested (low-risk):** null
`recent_company` / `recent_title` / `profile_summary` for anonymous candidates when building the AI
input (they aren't displayed elsewhere for anonymous learners anyway).

### 4.4 (OK) `get_session_detail` returns the other party's real name unconditionally
This is **correct, not a leak**: sessions only exist post-booking, where identity is intentionally
revealed. Flagged only to record that it was checked.

---

## 5. Gaps vs. the brief

### 5.1 (Medium — data compatibility) Required LinkedIn validation rejects the sample data's URLs
The new onboarding requirement validates LinkedIn via `normalizeLinkedIn` (`app/onboarding/
linkedin.ts`), which only accepts `linkedin.com/in/<handle>` or `/pub/…`. The sample/import data
contains bare profile URLs like `https://www.linkedin.com/rashmiwomenintech` (no `/in/`). When such
an imported learner goes through the (now-mandatory) onboarding, their **prefilled URL is rejected**
and they cannot finish until they supply an `/in/` URL. **Suggested:** decide intentionally — either
loosen the validator to accept any `linkedin.com/<path>` profile, or accept the friction and plan to
normalise imported URLs during the production cutover. Either way, verify against the real import set.
*Touches onboarding/matching data.*

### 5.2 (Low) Quiz agent + reminder scheduler are known-deferred
The brief's Quiz Adaptive agent and the `scheduled_action`-driven reminder cron (invitation/feedback
reminders, did-it-happen at T+15m, etc.) are not implemented; `scheduled_action` exists but is unused.
CLAUDE.md lists the quiz as deferred. Noted as a known gap, not a defect. The current 15-min cron does
only completion + reliability, not reminders.

### 5.3 (Low) Reliability "Helpfulness" (avg partner rating) from the brief isn't surfaced
Section 13 describes two visible scores (Reliability % and Helpfulness avg rating). Reliability is
implemented; an aggregate helpfulness/rating score is collected (feedback ratings) but not computed/
shown. Noted as a partial gap.

---

## 6. Error handling & resilience

Generally solid: AI agents (onboarding/matching/feedback/moderation) validate + retry + fall back and
never throw to the user; email and calendar are best-effort after-commit and never block a booking;
moderation fails open by design and logs. Booking RPCs return typed `reason` codes that the UI maps to
friendly copy.

### 6.1 (Low) Deletion cancels sessions + emails partners but does not cancel their calendar events
`delete_account_anonymize` / `erase_account_full` (`0022`) run `_leaver_cleanup` (cancel scheduled
sessions, free slots, reopen the other party's request) and the settings action emails the affected
partners — but **no calendar cancellation** is wired for those freed sessions (unlike `cancel_session`,
which calls `syncCancelForSession`). The Google Calendar events for the leaver's cancelled sessions
remain on attendees' calendars. Calendar is best-effort, so low severity. **Suggested:** in
`deleteAccountAnonymize` / `eraseAccountFull` actions, best-effort `syncCancelForSession` for each
returned cancelled session id (the ids are already returned for the partner emails).

### 6.2 (Low) A few raw DB errors can surface as `error.message`
Client handlers generally map `reason` codes, but several fall back to `res.message ?? "…"` which,
for an unexpected DB error, prints the raw Postgres message (e.g. `app/sessions/*` handlers, the
reschedule `fail()` path). Acceptable for a pilot; consider a generic fallback string before launch.

---

## 7. Consistency of UX states

Empty/loading/error states are present across the restructured pages (`/home`, `/requests` with a
streamed skeleton, `/browse`, all three `/mocks` tabs, `/sessions/[id]`, `/settings`); `consent_required`
is handled in every gated action component. Two small inconsistencies:

### 7.1 (Low) `board-list.tsx` doesn't `router.refresh()` after a failed raise-hand
Unlike `invitations-list` / `reconfirm-session` / `reschedule` (which refresh on a stale-slot
failure so the user sees updated availability), `app/board/board-list.tsx` only sets an error message.
A user whose proposed slot was just taken won't see the board update without a manual reload.
**Suggested:** call `router.refresh()` in the board raise-hand error path for parity.

### 7.2 (Low — UX polish) Old routes are reachable only via redirect hops
Several links point at the pre-restructure routes, which now 301/redirect:
- `app/consent/page.tsx` → `redirect("/dashboard")` and `app/consent/consent-choices.tsx` →
  `window.location.href = "/dashboard"` (both land on `/home` after a hop).
- "Back to dashboard" links in `app/code-of-conduct/page.tsx` and `app/onboarding/onboarding-form.tsx`.
- **Email templates** (`lib/email/templates.ts`) link to `/invitations`, `/sessions`, `/board` (now
  redirects to `/mocks?tab=…` / `/browse`). The `/sessions/[id]` deep links are correct.
These all *work* (the redirect routes exist), so functionality is fine — it's an extra hop and a
slightly dated URL in emails. **Suggested:** point them directly at `/home`, `/mocks?tab=…`,
`/browse`.

---

## 8. Optional improvements / style (low-risk, non-blocking)

- **Centralise display-name resolution for emails/calendar** through `displayNameFor` + a single
  service-role lookup, so anonymity can never diverge between in-app reads and notifications (fixes
  4.1 structurally).
- **Consistent lock order** (request-first) across all booking functions (addresses 2.1).
- **Generic client error fallback** string instead of raw `error.message` (6.2).
- **Direct links** in emails/back-buttons (7.2).
- `app/dashboard/page.tsx`, `app/board/page.tsx`, `app/invitations/page.tsx`, `app/sessions/page.tsx`
  are now thin redirect stubs — fine to keep for back-compat; could be documented as such.

---

## Prioritised shortlist (what to fix first)

1. **Anonymous identity leak in pre-booking emails (4.1).** *High; privacy + email cutover.* Fix
   before turning on real email. Low code risk (substitute `IK Learner` for anonymous senders).
2. **Anonymous re-identification via hand-raise summary (4.2) and AI rationale (4.3).** *Medium;
   privacy.* Low-risk display/data-filter changes.
3. **Required-LinkedIn validation vs. sample data (5.1).** *Medium; onboarding/data.* Decide loosen
   vs. normalise-on-import before relying on mandatory LinkedIn with real data.
4. **Unilateral no-show reliability damage (3.2).** *Medium; matching/reputation — by design.* Decide
   whether to require corroboration. *Touches reliability — treat carefully.*
5. **Lock-order/deadlock hardening (2.1) and deletion→calendar cancel (6.1).** *Low; concurrency /
   resilience.* *2.1 touches the booking/concurrency area — change with care and test under
   contention.*
6. **UX polish:** board error refresh (7.1) and dead-route/email links (7.2). *Low.*

**Areas flagged as risky (handle with extra care, ideally with the architect):** anything touching
the **booking/concurrency functions** (2.1, lock ordering), **consent/deletion** (4.1 emails, 6.1
calendar), and **matching/reliability** (3.2 no-show, 4.3 rationale filtering). Email-template and
link changes (7.2) and the board refresh (7.1) are safe, isolated edits.

---

*End of report. No source files were modified; this document is the only artifact produced.*

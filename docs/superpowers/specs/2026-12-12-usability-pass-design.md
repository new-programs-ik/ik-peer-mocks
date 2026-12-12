# Usability pass — design

Date: 2026-12-12. Asked for by the PM: check the app against Jakob Nielsen's ten
usability heuristics, fix what breaks them, and add a chosen set of motion effects.

## What the audit found

Three read-only reviews of every learner screen (entry and account; requests and
matching; mocks and shared components), then the most serious findings were
re-checked in the code. In normal use the app follows most heuristics. It breaks
them when something fails, or when a tap can't be taken back.

The pass is split into four batches, each shipped and tested on its own:

1. **Never stuck, never lost** (heuristics 1 and 9, plus consistent confirmations).
2. **No accidental one-way doors** (heuristics 3 and 5, plus three bugs).
3. **One name per thing** (heuristics 2, 4, 6, 7, 8 and 10).
4. **Motion**: the effects the PM keeps from the demo.

This document covers batch 1 in detail. Later batches get their own section
when they start.

## Batch 1 — never stuck, never lost

### Problems (verified in the code)

- 20 of the 22 learner-side client components await a server action with no
  `try/catch`. If the call rejects (no connection, a server error, a deploy that
  replaced the page's code), the handler stops halfway and the button stays on
  "Working…" until the page is reloaded.
- A suspended account takes the same stuck path (the helper shows a browser
  alert and the caller returns without resetting its state).
- There is no `error.tsx`, `not-found.tsx` or `global-error.tsx`.
- 25 places pass a raw database or auth message to the screen.
- Eight confirmations and notices use the browser's own `confirm()` / `alert()`
  boxes; everything else confirms in the page.
- Messages that appear after an action are plain paragraphs: they are not
  announced to screen readers, and form errors can appear off-screen on a phone.

### Shared pieces

| Piece | Where | What it does |
| --- | --- | --- |
| `tryAction(call)` | `lib/safe-action.ts` | Runs a server action; returns its result, or `null` if the call itself failed. Never throws. |
| `actionMessage(res, known, fallback)` | `lib/safe-action.ts` | The one sentence to show for a failed action: connection message when `res` is `null`, the suspension message, a screen's own text for a known reason, else the fallback. Never the server's raw text. |
| `maybeConsentRedirect(reason)` | `lib/consent-redirect.ts` | Only handles "agree to the rules first": sends the person to `/consent?next=<this page>` so they come back. No alert. |
| `failed(where, error)` | `lib/action-error.ts` | Server side: logs the real error, returns `{ ok: false, reason: "error" }` with no message. |
| `InlineMessage` | `components/ui/inline-message.tsx` | Shows an action's result where it happened. Errors are `role="alert"`, the rest `role="status"`. |
| `ConfirmInline` | `components/ui/confirm-inline.tsx` | An in-page "are you sure" block (title, consequence, confirm, way out). Focus moves to it when it opens. |
| `Button variant="danger"` | `components/ui/button.tsx` | For the confirm button of a destructive step. |
| `focusFirstError(form)` | `lib/focus-error.ts` | After a failed submit: scrolls the first problem into view and focuses it. |

### Rules every screen follows after this batch

1. A click handler that calls the server always ends in one of three visible
   states: done, a reason in plain words, or "Couldn't reach the server. Check
   your connection and try again." The control is usable again in the last two.
2. Text shown to a learner is written in the app. Database and auth messages are
   logged on the server and never returned.
3. A step with consequences is confirmed in the page, with the consequence
   spelled out and a clearly labelled way out. No browser pop-ups.
4. A message that appears after an action is announced, and a failed form submit
   brings its first error into view.

### Pages

- `app/error.tsx`: "Something went wrong" with Try again (the framework's
  `retry`) and Go to Home. Shows the error's reference code, never its text.
- `app/not-found.tsx`: "We can't find that page" with links to Home and Help.
- `app/global-error.tsx`: the same message for a failure in the root layout
  (own `<html>`, inline styles, since global styles don't load there).
- My Mocks and the mock page throw to the error page when their data can't be
  read, instead of showing "nothing here" or "not found".

### Not in this batch

Confirmation steps for the one-tap final actions (decline, no-show), sign-out
during profile setup, withdrawing a raised hand, and the request-edit, privacy
switch and expiry bugs are batch 2. Wording and naming are batch 3.

### How it is checked

- Rule checks (run with `node`): `safe-action` (result passthrough, `null` on a
  rejected or throwing call, message choice), `consent-redirect` (return path).
- Type check, lint, all rule checks, production build.
- A temporary local page for the new components and the two new pages.
- Live, after deploy: with the network request blocked, each kind of action
  shows the connection message and the button works again.

---

## Batch 2: no accidental one-way doors (built 2026-12-12)

### What was wrong

- Three one-tap buttons could not be taken back, or hit someone else hard:
  declining an invitation (final: no second invitation, no raised hand on that
  request), declining a reconfirmation (cancels the mock) and reporting a
  no-show (the heaviest reliability penalty, one tap, next to "It happened").
- The profile-setup and rules screens have no sidebar, so there was no way to
  sign out of them. The profile form's Cancel led to Home, which sent a new
  member straight back to the form.
- A raised hand could not be withdrawn. Browse also said "Hand raised" when the
  owner had invited the viewer, or when a mock was already booked.
- A mock stays "scheduled" in the database for up to 15 minutes after it ends.
  In that time its page said "Live now" and still offered "Change of plans?";
  cancelling there would have cost reliability for a mock that took place.
- The request edit form listed every stored free time, including ones that had
  already started, and checked all of them on save. Fixing a typo in the topic
  was refused with "this time has already started"; removing that time to get
  past the message turned the save into a time change, which cancels pending
  invitations and sends booked partners back to reconfirm.
- A request expired 7 days after posting, but free times could be 14 days
  ahead, and an expired request (nothing closes it) kept one of the three
  places although the app said expiry frees one.
- In the database: withdrawing an invitation counted as "late" whenever any
  free time of the request, including one long past, started before "24 hours
  from now"; and a time change sent a mock that was under way back for
  reconfirmation.

### What changed

| Area | Change |
| --- | --- |
| Final steps | `ConfirmInline` before declining an invitation, declining a reconfirmation and reporting a no-show. Each says what happens and has a labelled way out. A failed call shows its message inside the block. |
| Scorecard | One line above the button: it can't be changed after sending. |
| Ways out | `SetupBar` (wordmark, the signed-in email, theme, Sign out) on `/onboarding` and `/consent`. Profile form: no Cancel on first-time setup, Cancel and "Back to Settings" when editing. Signed-in landing page shows the account and "Not you? Sign out". Join page: "Not now". Code of Conduct opens in a new tab from the rules screen; its back link goes to Home. |
| Browse | The page reads the viewer's own invitations on the listed requests (the database only returns rows they are part of) and each card shows where they stand (`lib/board-standing.ts`): hand raised (with the proposed time and Withdraw), invited (link to My Mocks), booked, needs a new time, or booked before and over. "Booked" comes from the viewer's mocks that are still on, not from an accepted invitation (found in the live test: after a cancelled mock the card still said "booked"). Withdraw reuses `rescindInvitation` and warns when the proposed start is less than 24 hours away. |
| Mock page | `mockPhase` (`lib/training-stats.ts`): "Ended" once the end time has passed; no Join button, no "Change of plans?", no "create calendar invite" after that. |
| Request edit | Free times that have already started stay out of the form (`splitByStarted`) and are named in a note. The free times are only checked, and only saved, when the list actually changed (`sameWindows`). |
| Request life | `lib/request-life.ts`: a new request expires 7 days after posting, or when its last free time ends if that is later (`expiryFor`). Free times are offered for today plus 7 days (`DAYS_AHEAD`). When editing, days and times that would end after the expiry are not offered (`dayOptions(…, untilMs)`, `endsAfter`). An expired request can't be edited and is listed under "Closed & past" as Expired. |
| Cap of three | A request holds a place only while it is open and not expired (`holdsPlace`), on My Requests, on the post page and in the database trigger. |

### Database (migration 0035)

Three functions, each otherwise unchanged:

1. `enforce_open_request_limit` counts a request only while `expires_at` is
   still ahead.
2. `rescind_invitation`: an invitation is late when a free time that can still
   be booked has a start within 24 hours; a raised hand is late when the start
   its volunteer proposed is ahead and within 24 hours.
3. `apply_request_slot_changes` only sends mocks that have not started back
   for reconfirmation; a mock under way keeps its window and its status.

The new app works with the old functions (the cap is then stricter than the
screen says, and the two other rules stay as they were), so the order of
deploy and migration does not matter; apply the migration first when possible.

### Not in this batch

A request that expires is still not closed in the database (invitations sent
from it stay pending and can only be declined). Reschedule proposals on Home
and My Mocks, wording and naming are batch 3. Motion is batch 4.

### How it is checked

- Rule checks: `request-life` (expiry, places), `board-standing` (standing per
  request, late withdrawal), `mock-phase`, and additions to `time-picker`
  (7 days, days limited by an expiry, started times, same free times).
- The three database rules were run against the production schema inside a
  transaction that was rolled back.
- Type check, lint, all rule checks, production build.
- A temporary local page: each confirm step (question, failed call, way out),
  the Browse card states, the edit form with a started time and an expiry.

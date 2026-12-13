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

---

## Batch 3: one name per thing, and clearer status (built 2026-12-13)

### What was wrong

- The same thing had several names. Counted in learner-facing text: "session"
  46 times against "mock" 102; "window", "slot" and "availability" against
  "free time"; "hand-raise" against "raised hand"; "requester" for the person
  who posted a request; "feedback" and "scorecard" for the same form; "your
  peer" and "your partner" for the person in a booked mock; UK "practise" in
  three places against US "practice" everywhere else.
- A partner's proposed new time for a booked mock was shown only on that
  mock's own page. Nothing on Home, My Mocks or the badge said an answer was
  waiting.
- My Mocks always opened on Invitations, even when that tab was empty and the
  thing needing attention was on another tab. The mock page's back link always
  led to Upcoming, also from a finished or cancelled mock.
- The big number on a suggestion card had no label, and neither had the
  reliability pill. Nothing in the app said who to contact for help.
- After saving the profile, Home gave no sign that it had been saved.

### The words (learner-facing text; routes and code names are unchanged)

| Thing | Name | Retired |
| --- | --- | --- |
| The booked 90-minute meeting | mock (long form: mock interview) | session |
| A stretch of time offered on a request | free time | window, time window, slot, availability |
| Volunteering for someone's request | raise a hand / raised hand | hand-raise |
| The person who posted a request | their name, or "the person who posted it" | requester |
| The person in a booked or finished mock | partner | peer (peer stays for other learners in general) |
| The form filled in after a mock, and what it produces | scorecard | feedback (stays as an ordinary word for the written notes) |
| Asking someone to a request | invitation (noun), invite (verb) | invite as a noun |
| Moving a booked mock | propose a new time / new time | reschedule (kept once in Help as a search word) |
| Spelling | practice (US) | practise |

"Calendar invite" and "invite classmates" are different things and keep their
names. "Rep" stays as the training metaphor in a few headings; the sentence
under each says "mock".

### What changed

| Area | Change |
| --- | --- |
| Words | The table above, applied to the app, the emails, the calendar event text, Help and the Code of Conduct (wording only). `scripts/checks/wording.check.mts` scans learner-facing text for the retired words. |
| New time proposed | `lib/mock-proposals.ts` reads the viewer's own mocks with a pending proposal. My Mocks shows it on the mock's row ("… proposed a new time", or "You proposed … waiting"), Home lists "New times to answer", and the My Mocks badge counts the ones waiting for the viewer. |
| My Mocks | `lib/mocks-tabs.ts`: with no tab in the link, it opens on the first tab where something is waiting (invitations, then things to answer on Upcoming, then scorecards owed), else where the mocks are. The mock page's back link goes to the tab that mock is on. |
| Suggestions | The score is labelled "Match" and "/100"; the reliability pill says "Reliability". |
| Help | Short "how this works" links (new tab) where a rule decides something: reliability, suggestions, free times, the limit of three. FAQ items can be linked to. |
| Support | `lib/support.ts` holds the contact address. It is on Help ("Still stuck?"), the error page and the suspended-account notice. |
| Profile | Home confirms "Your profile has been saved." |

### Not in this batch

No rule, route, database or email-sending change. Motion is batch 4.

### How it is checked

- Rule checks: `wording` (retired words), `mocks-tabs` (default tab, back
  link), `mock-proposals` (who has to answer).
- Type check, lint, all rule checks, production build.
- A temporary local page for the new rows, labels and links.

---

## Batch 4: motion (built 2026-12-13)

All thirteen effects from the clickable demo were kept. Each one answers a
question (is it loading, did my tap register, did it work, what changed) or
marks one of a few special moments. Rules for all of them:

- No new library: CSS, the Web Animations API and the browser's own view
  transitions only.
- With "reduce motion" switched on in the device settings every effect is off
  (the global rule now also removes animation and transition delays, which it
  used to miss), and each scripted effect checks the setting itself
  (`prefersReducedMotion` / `canAnimate` in `lib/motion.ts`).
- An effect never carries meaning on its own: the text or state it accompanies
  is there without it, and nothing waits for an animation to finish.
- Where a browser lacks a feature the effect is simply absent.
- No data or rule changes; the server is not involved.

| # | Effect | Where | How |
| --- | --- | --- | --- |
| 1 | Shimmer while loading | every loading outline (`components/ui/skeleton.tsx`, the suggestions and My Requests outlines) | a moving gradient (`.sk`) in place of the pulse |
| 2 | Press and spring | buttons sink while pressed; time chips and interview-type chips spring when chosen | CSS `:active`; `pop()` on the tapped chip |
| 3 | Rolling numbers | Home scoreboard and hero number, match scores, the request card's three counts | `CountUp` is an odometer: each digit is a strip of 0-9 that slides; the real value stays in the page as text |
| 4 | Flip-board countdown | the countdown on the next mock (Home and the mock page) | digits are split tiles; a changed digit flips (`components/ui/flap.tsx`) |
| 5 | Booked moment | when an invitation is accepted or a raised hand is confirmed | a tick that draws itself and one confetti burst (`components/motion/booked-moment.tsx`) |
| 6 | Shake on a mistake | the first problem of a failed form submit; the sign-in email field | `focusFirstError` shakes what it focuses, once it is on screen |
| 7 | Smooth open and close | Help answers; the suggestions list; the "Change of plans" forms and in-page confirm steps | `SmoothDetails` (plain `details` that slide); `Collapse` (CSS grid rows) for the list; `Reveal` where something is added to the page |
| 8 | Lists that glide | suggestion cards when "Show next 5" sorts new ones in | `useGlide`: note each card's place just before the change, then ease from the old place to the new |
| 9 | Row grows into the page | a mock's row in My Mocks into that mock's page, and back | `GrowLink` notes the row's box; the page's loading outline starts at that box and eases to its own (`components/motion/grow.tsx`) |
| 10 | Theme switch reveal | the sun/moon button | the browser's view transition, clipped to a circle growing from the button |
| 11 | Peers connecting | behind the sign-in page's navy panel only | a small canvas of drifting dots that link when close (`components/motion/peers-canvas.tsx`) |
| 12 | Spotlight on the hero | the blue block | a soft light follows the mouse on a laptop, still on a phone (`.hero-spot`, `Spotlight`) |
| 13 | Sheen on the pilot badge | the "IK pilot partner" badge | one glint when the card appears (`.sheen`) |

Decisions that differ from the demo:

- **Spotlight.** The demo lightened the blue under the pointer. White text on
  the blue block passes the contrast standard only narrowly, so any lightening
  fails it. In the app the lit area is the block's normal blue and the rest is
  slightly deeper; the effect reads the same and text contrast is never lower
  than before (it goes up, to about 6:1 away from the light).
- **Booked moment for a raised hand.** The owner's "Confirm" on a raised hand
  used to make the card vanish. It now shows the same "Booked" card as
  accepting an invitation, so the moment has somewhere to happen.
- **Confetti** is drawn over the whole window (in the demo it was cut off at
  the card's edge).
- **Row grows into the page.** A page here shows its loading outline the
  instant a link is tapped, and its real content a moment later. The growing
  and shrinking therefore land on the outline (the blue block of the mock
  page; the first row of My Mocks), not on the finished page.
- **"Change of plans" and confirm steps** slide open; closing them is instant
  (they are removed from the page, and the buttons they replaced come back).
  Help answers and the suggestions list slide both ways.

### How it is checked

- Rule check `motion`: the pure parts (digit strips, the circle's radius, the
  grow transform, the remembered box and its expiry, how far a card glides).
- Type check, lint, all rule checks, production build.
- A temporary local page with every effect, exercised in the browser: each
  animation's start and end values read back from the page, screenshots taken
  part-way through, and every scripted effect confirmed off with "reduce
  motion" on.

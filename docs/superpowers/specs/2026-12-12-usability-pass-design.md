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

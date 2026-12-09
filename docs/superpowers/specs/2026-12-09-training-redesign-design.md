# Training redesign — design (approved 2026-12-09)

Goal: replace the "warm-professional teal" look, which reads as amateur and boring, with an exciting,
grown-up "Training" identity: mock interviews as training reps. The direction blends IK's brand (blue,
navy, `{ik}` braces) with its own personality, in the spirit of Strava / Nike Run Club. Look only: no
change to matching, booking, consent or data rules.

## 1. Visual language

- **Colour:** IK blue `#1A6FD1` (a deeper version of IK's `#49A9F8`, so white text passes AA) for the
  hero "next mock" block and primary buttons. A dark navy sidebar in both themes. Everything else is
  neutral: near-black and white with cool greys. Teal and orange are retired.
- **Type:** Bricolage Grotesque (display: page titles, hero headings, big numbers) and Inter Tight
  (UI/body), via `next/font/google`. The `{ik}` braces appear only in the logo wordmark.
- **Shape:** 6px corners (was 16px), hairline dividers instead of shadowed floating cards, and 2px
  top-rules over stats (a scoreboard feel). Lists are rows, not card stacks.
- **No** emoji badges, gradients, glow or peppy filler copy. Personality comes from type, numbers and
  layout.

## 2. Themes

- Light and dark are both first-class. The default follows the device (`prefers-color-scheme`).
- A sun/moon switch in the sidebar (and in the mobile top bar) sets `light` / `dark` explicitly. It is
  stored in a cookie, so the server renders the right theme with no flash.
- **Light:** canvas white, text `#0B0F14`, sidebar `#0B1A2B`.
- **Dark:** canvas `#0B1220`, surface `#111A2B`, text `#E8EEF6`, sidebar `#060C17`.
- The hero block stays `#1A6FD1` in both themes. Links and primary text are `#1A6FD1` (light) and
  `#4DA8F7` (dark).
- Mechanism: tokens are defined for `:root` (light), plus `[data-theme="dark"]` and
  `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])`. The token names stay the same,
  so the ~46 files already on tokens re-skin automatically. Tailwind's `dark:` variant is remapped to
  the same rule, so the remaining raw `dark:` classes follow the switch.

## 3. Screens

**Batch 1** — what the demo runs on:
- **Shell:** navy sidebar with the `{ik} peer mocks` wordmark and the theme switch. Mobile top bar and
  bottom tabs in the same style.
- **Home:**
  - Blue hero: next mock with a live countdown and Join (or the next action when nothing is booked; or
    "Post your first request" for new members).
  - Stats row: mocks done, average rating received, weeks in a row.
  - Last-7-weeks bars.
  - "Needs you" rows, then upcoming rows.
- **My Mocks:** row lists. **Session page:** blue header with countdown and Join, then details.
- **Sign-in landing:** a bold statement page in the new style.

**Batch 2:**
- My Requests and Browse rows with big-number signals; suggestion cards with the match score as a big
  number.
- Request, profile and consent forms and Settings. The 7 files with hard-coded colours move onto tokens.
- Admin: tokens and fonts only (no layout change).

## 4. Data (read-only, no migrations)

- Countdown: the next scheduled session's `start_time`.
- Mocks done, this month, recent rating and reliability: already in `lib/home-data.ts`.
- Weeks in a row: consecutive ISO weeks (ending this week or last week) with ≥1 completed session.
- 7-week bars: completed sessions per week, from the learner's own completed sessions (existing RPC).
- Show real numbers only. Hide a stat until there is a signal; new members see the first-rep hero.

## 5. Motion

- Numbers count up on mount; the countdown ticks each minute; there is a short "Booked" moment on
  confirm.
- Everything is disabled under `prefers-reduced-motion`.

## 6. Fixes bundled

- The hand-raise card shows the proposed 90-minute slot, not the whole window.
- "How did this go?" hides its buttons once answered.
- Feedback confirmation no longer claims an email was sent.
- The date-picker accent and the admin dashboard phone-width fix are already made.

## 7. Verification

- Before each batch: `tsc` and `next build`.
- After the user pushes, check the live app in light, dark and phone width with both test accounts.
- No business-logic, schema or env changes.

# Training redesign — Batch 1 implementation plan

> Executed inline in the same session (the user asked to build immediately). Spec:
> `docs/superpowers/specs/2026-12-09-training-redesign-design.md`.

**Goal:** Ship the Training look (light and dark) for the shell, Home, My Mocks, the session page and
sign-in, plus the bundled fixes.

**Architecture:** Re-skin via the existing token layer in `app/globals.css`. Token names are kept, so
every component already on tokens follows. Add a cookie-backed `data-theme` on `<html>` for an explicit
light/dark choice; with no cookie, the device setting applies. New display primitives live in
`components/ui/` and are used by the page rebuilds.

**Tech:** Next.js 16 (app router, server components), Tailwind v4 (`@theme inline`,
`@custom-variant`), `next/font/google`.

## Global constraints

- No change to business logic, RPCs, schema or env. Show real data only.
- Hero blue `#1A6FD1` (AA with white). Primary text/links: `#1A6FD1` light, `#4DA8F7` dark.
- Fonts: Bricolage Grotesque (display), Inter Tight (UI). The `{ik}` braces appear in the wordmark only.
- Radius 6px for controls and cards; hairlines over shadows; 2px top-rules on stats.
- All motion is disabled under `prefers-reduced-motion`.

## File map

| File | Change |
|---|---|
| `app/globals.css` | New token values (light, dark, explicit theme), display font token, `dark:` variant remap, count-up and booked keyframes |
| `app/layout.tsx` | New fonts; read the `theme` cookie and set `data-theme` on `<html>`; pass `theme` to the shell |
| `lib/theme.ts` (new) | `Theme` type, cookie name, `parseTheme()` |
| `components/nav/theme-toggle.tsx` (new) | Client sun/moon switch: sets the cookie and `data-theme` |
| `components/nav/app-shell.tsx` | Navy sidebar, `{ik}` wordmark, theme toggle, restyled mobile bars |
| `components/nav/icons.tsx` | Add `SunIcon`, `MoonIcon` |
| `components/ui/button.tsx`, `card.tsx`, `tag.tsx`, `badge.tsx`, `page.tsx` | 6px radius, flatter cards, display-font titles |
| `components/ui/stat.tsx` (new) | `Stat` (2px rule + big number + label, optional count-up) |
| `components/ui/count-up.tsx` (new) | Client count-up number (respects reduced motion) |
| `components/ui/countdown.tsx` (new) | Client live countdown to an ISO time |
| `components/ui/hero.tsx` (new) | `HeroBlock` (blue block with eyebrow, title, sub, actions, right slot) |
| `components/ui/week-bars.tsx` (new) | `WeekBars` (last-N-weeks activity bars) |
| `lib/home-data.ts` | Add `avgRating`, `ratingCount`, `weekStreak`, `weeklyCounts[7]` (pure helpers in `lib/training-stats.ts`) |
| `lib/training-stats.ts` (new) | `weekKey`, `weeklyCounts`, `weekStreak`, `average` (pure, unit-checked) |
| `app/home/page.tsx` | Rebuild: hero (next mock or next action), stats, week bars, Needs you, Upcoming, first-run hero |
| `app/mocks/page.tsx` | Row lists, display header |
| `app/sessions/[id]/page.tsx` | Blue header with countdown and Join; honest feedback note |
| `app/sessions/outcome-reporter.tsx` | Collapse once an outcome is recorded ("Report a different outcome") |
| `app/invitations/handraises-list.tsx` | Proposed time = start + 90 min (`sessionEndIso`) |
| `app/page.tsx`, `app/sign-in-button.tsx` | Statement landing in the new style |

## Tasks

1. **Foundations:** tokens, fonts, theme cookie and toggle, `dark:` remap. Check with `tsc` and by
   loading `/` in light and dark.
2. **Shell and primitives:** app shell, Button/Card/Tag/Badge/Page, plus the new Stat, CountUp,
   Countdown, Hero and WeekBars.
3. **Stats data:** `lib/training-stats.ts` with a node check script (weeks, streak, average), wired into
   `getHomeData`.
4. **Home rebuild.**
5. **My Mocks, session page, hand-raise time and outcome-reporter fixes.**
6. **Landing / sign-in.**
7. **Verify:** `tsc`, `eslint` on touched files, `next build`; visual pass on the live preview after
   push (light, dark, 375px); booking-path spot check with both accounts.

# Friendlier time pickers — build plan

**Goal:** replace every time dropdown with tap-to-pick buttons, on the four
booking screens and the two request forms.

**Approach:** pure time rules in `app/request/availability.ts` (tested with a
node check), one shared button, two components that use the rules, then swap
the components into the screens. No database change.

**Spec:** `docs/superpowers/specs/2026-12-12-time-picker-design.md`

## Global constraints

- A mock is 90 minutes (`SESSION_MINUTES`); a free time is at least 90 minutes
  (`MIN_MINUTES`); 1 to 5 free times (`MIN_WINDOWS`, `MAX_WINDOWS`); up to 14
  days ahead (`DAYS_AHEAD`).
- Offered starts are 30 minutes apart; a block shows 8 before "More times".
- Times are stored in UTC and shown in the viewer's time zone.
- No new libraries. The calendar library (`react-day-picker`) is no longer
  used by the form.
- Labels must be identical on server and browser (build time labels by hand or
  normalise the narrow no-break space some runtimes put before AM/PM).

## Task 1 — time rules (`app/request/availability.ts`)

Test first: `scripts/checks/time-picker.check.mts`.

Produces:

- `START_STEP_MINUTES = 30`, `MAX_VISIBLE_STARTS = 8`
- `type StartChoice = { value: string; time: string; day: string }`
- `startChoices(windowStartIso, windowEndIso, tz, nowMs?) : StartChoice[]`
  (replaces `validStarts`)
- `type DayPart = { key: string; label: string; startH: number; endH: number }`,
  `DAY_PARTS`, `CUSTOM_START_HOURS`, `CUSTOM_LENGTHS`
- `makeWindow(date, startHour, lengthMinutes) : Window`
- `endsNextDay(w)`, `timeRangeLabel(w)`, `windowLabel(w)`, `hourLabel(h)`
- `type DayOption = { ymd: string; label: string }`,
  `dayOptions(tz, nowMs?) : DayOption[]`
- `startsBefore(date, startHour, tz, ms) : boolean`
- `windowsToSlots`: an end at or before the start is the next day; the
  "End time must be after start time" error goes away.

## Task 2 — shared button (`app/request/time-chip.tsx`)

`TimeChip({ on, disabled, onClick, children, ariaLabel? })`: the same look as
the interview-type chips, with `aria-pressed`.

## Task 3 — booking picker (`app/request/session-time-picker.tsx`)

`SessionTimePicker({ slots, tz, slotId, start, onPick, summaryLabel? })` where
`slots: { id; start_time; end_time }[]` and
`onPick(slotId: string, startIso: string)`.

Swap it into `app/board/board-list.tsx`, `app/invitations/invitations-list.tsx`,
`app/sessions/reconfirm-session.tsx`, `app/sessions/reschedule.tsx`; delete
`app/request/start-picker.tsx`.

## Task 4 — free-times picker (`app/request/availability-picker.tsx`)

`AvailabilityWindows({ windows, onChange, errors, tz, maxWindows })` rebuilt as
day buttons → part-of-day buttons → "Other time" (start hour + length), with the
chosen free times listed below.

Forms: `app/request/new/request-form.tsx` starts with no free times and requires
at least one; `app/request/[id]/edit/edit-form.tsx` keeps its prefilled ones.
Both pass `tz`; both reject a start in the past on submit.

## Task 5 — wording and notes

Help page FAQ ("rules for time windows"), `CLAUDE.md`, and strip the trailing
slash from `APP_URL` so email buttons stop carrying a double slash.

## Verification

1. `node scripts/checks/time-picker.check.mts` (red before Task 1, green after).
2. `npx tsc --noEmit -p .`, `npx eslint app lib components scripts/checks`,
   all `scripts/checks/*.mts`, production build.
3. Temporary `app/dev-timepicker` page in the local preview: phone and desktop
   widths, light and dark; deleted afterwards.
4. After the push: post a request, raise a hand and confirm with the two test
   accounts.

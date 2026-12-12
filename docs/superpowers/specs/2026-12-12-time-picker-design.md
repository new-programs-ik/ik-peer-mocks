# Friendlier time pickers — design

Date: 2026-12-12. Approved by the PM from a clickable mock.

## Problem

Choosing a time means picking from long lists.

- **Booking a mock** (Browse, invitation, reconfirm, reschedule): pick a window
  with a radio button, then open a dropdown of every 15-minute start. A 4-hour
  window has 11 entries; a 12-hour one has 43. Each entry repeats the date.
- **Posting or editing a request**: every free time is a calendar plus four
  dropdowns (start hour 00–23, start minute, end hour 00–23, end minute) on a
  24-hour clock. A free time cannot run past midnight.

## Design

### Booking: tap a start time

Each free window is shown as a small block: the day and the free range as a
heading, and the possible starts as buttons underneath. One tap picks both the
window and the start. Below the blocks a line confirms the exact 90 minutes.

- Starts are every **30 minutes**, counted from the window's own start (so a
  window that begins at 6:15 offers 6:15, 6:45, …). Only starts that leave room
  for 90 minutes and are still in the future are offered.
- A block shows at most **8** starts, then a "More times" button.
- If a window crosses midnight in the viewer's time zone, the starts after
  midnight carry the weekday ("Wed 12:00 AM").
- A window with no start left says so instead of showing an empty row.

One shared component, `SessionTimePicker`, replaces the radio list plus
dropdown on all four screens.

### Posting a request: day, then part of the day

1. **Which day?** Buttons for today and the next 14 days ("Today", "Sun 13",
   …) in the learner's profile time zone. The first 8 show; "Later days" reveals
   the rest.
2. **When that day?** Four presets, one tap each:
   Morning 8:00 AM – 12:00 PM, Afternoon 12:00 – 5:00 PM, Evening 5:00 – 9:00
   PM, Night 9:00 PM – 12:00 AM. A preset that has already started today is
   disabled.
3. **Other time** opens two more rows: a start hour (6 AM to 10 PM) and
   "Free for" (1.5, 2, 3 or 4 hours). Picking both adds the free time.

Chosen free times are listed underneath as "Mon, Dec 14 · 5:00 – 9:00 PM" with
a remove button. Times use the 12-hour clock.

### Rules

Unchanged: 1 to 5 free times per request, each at least 90 minutes, within the
next 14 days; a mock is 90 minutes; one free time becomes one booking. Requests
already posted keep their times.

Changed on purpose: **a free time may run past midnight** (for example 10 PM –
1 AM). In the stored form an end at or before the start means "the next day".
This lets India evenings line up with US mornings. The database already
accepts such windows; only the form could not express them.

## Out of scope

Recurring availability, drag-to-select on a timeline, and changing the 90-minute
length.

## Testing

Pure rules live in `app/request/availability.ts` and are covered by
`scripts/checks/time-picker.check.mts` (half-hour starts, past starts dropped,
off-grid windows, midnight crossing, presets, labels, day list per time zone,
slot conversion and its round trip). The two components are checked visually on
phone and desktop widths, then on the live site with the two test accounts.

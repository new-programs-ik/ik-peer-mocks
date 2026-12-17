# Walkthroughs: helping a new person learn the app

Asked for on 2026-12-17 ("walkthroughs or demos or tutorials on every page to
help a person learn this and get started"). Approved from a clickable demo with
made-up people; its words are the starting text for every tour below.

## The problem

- A new person's pages are mostly empty, so nothing on them shows how they work.
- Home's three starter steps vanish as soon as someone posts a request. Home
  then says "Line up your next mock: post a request", as if nothing had
  happened. The guide ends before the first mock is even booked.
- Help explains everything, on a page people only open once they are stuck.

## What we build: three parts

1. **A short tour on each page.** 2 to 5 small cards that point at the real
   thing on the page. Skippable at every step, replayable from "Show me around"
   (menu on a laptop, compass in the top bar on a phone).
2. **Small moving pictures.** Where a new person's page has nothing to point at,
   the card shows what will happen there instead.
3. **A "Your first mock" checklist on Home.** Five steps that tick themselves
   from what the person has really done, until their first scorecard is written.

Not doing: recorded videos (out of date with every change to the app), a fixed
help box on every page (takes room for good, and people stop seeing it), a tour
library, usage tracking.

## Rules for every tour

- **Starting.** Home's tour opens by itself, once, and only while the "Your
  first mock" list is on the page: someone past their first mock is not welcomed
  like a newcomer on a second device. Every other page offers its tour in a small
  corner card that blocks nothing ("New to Browse? / Show me / Not now"), once.
  Opening or declining both count as seen.
- **One page, two tours.** A mock's page holds a booked mock, a finished one or
  a cancelled one. It has two tours: "Your first scorecard?" once the mock is
  over, else "Your first booked mock?". Each applies only while its own thing
  is on the page (`needs`), so a cancelled mock offers neither, and "Show me
  around" there says there is nothing to show.
- **Leaving.** "Skip tour" on every card, Escape, or going to another page (it
  does not wait there for the way back). It also ends when the page itself moves
  the person elsewhere, such as to a mistake in the form, and when the thing a
  card points at goes away because the person used it (a hand raised from the
  "Raise hand" card, a list hidden). The first time a tour
  or an offer is closed, a small note shows where to find it again.
- **Pointing.** A step names one or more `data-tour` marks; the first one found
  is highlighted. None found: the step is shown with its picture, or left out
  if it has none. The highlighted thing stays usable (type in the field, tap
  the chip) and the tour stays open meanwhile.
- **Remembering.** In the browser's own storage, per person, per device. No
  database change. On a second device the tours are offered again.
- **Access.** The card is a dialog: focus moves to it, Tab stays in it, arrow
  keys go back and forth, Escape closes it and focus returns. Motion is off
  under "reduce motion". A picture plays once (under 5 seconds) and can be
  replayed.
- **Words.** The app's word list; at most about 30 words a card.
- **Staying true.** A check fails if a tour points at a mark that no page has,
  so a changed page cannot silently break its tour.

## The checklist

| Step | Ticked when |
| --- | --- |
| Set up your profile | always (Home is only reachable after it) |
| Choose how you take part | the rules are agreed to |
| Find a partner | a live request, a raised hand waiting, an invitation waiting, or anything further along |
| Book a time | a mock is booked, or one is finished |
| Do the mock and swap scorecards | a finished mock has this person's scorecard |

Only what is true now counts, so a step can un-tick (a request expired, a mock
was cancelled): the list always names the real next step. The current step shows
one sentence and its button, and both follow the situation (answer an
invitation, invite people, pick a new time, join, write the scorecard). When
every free time on the person's open requests has passed, nobody can book them:
the list says so, and its button opens that request to add new times.

- It replaces Home's three starter steps and, while it is shown, the "choose how
  to take part" bar, the two quick-action tiles and a "Needs you" list that
  would only repeat it.
- "Hide" puts it away on this device (a cookie, so the page never flashes it).
- After the first scorecard it says "That's your first mock done" until closed.

## Batches

1. The tour, "Show me around", the checklist, Home and Post a request.
2. My Requests, Browse, My Mocks, the mock page (before and after the mock),
   Settings, Profile; the remaining pictures. The profile form has no menu, so
   its own top bar carries "Show me around".
3. The pictures beside Help's five steps: two new ones (filling in a profile,
   posting a request) and three of the tours' own. Each waits, paused, until it
   is on the screen, then plays once.

"Show me around" appears only on pages that have a tour. No tour: sign-in, the
rules screen (a personal choice we should not steer), the cohort join page,
Help, the Code of Conduct, editing a request.

Added on 2026-12-17 at the user's request (words approved in chat): **the admin
area**, with a tour offered once on each of its eight pages (dashboard,
learners, a learner, cohorts, a cohort, disputes, moderation, admins). The
admin header carries "Show me around". Like every other page but Home, none of
them opens by itself.

## Where it lives

- `lib/tours.ts`: every tour's words and marks, which page has which tour, what
  to do when a mark is missing, where the card goes, what has been seen. Pure.
- `components/tour/`: the host (in the app frame, outside the page, so a page's
  own animation can't move it), the card, the pictures, and the "Show me around"
  button (it asks the host for the tour with an event, so it works from the menu
  and from the profile form's top bar alike).
- `lib/first-mock.ts`: the checklist's rules. Pure.
- `app/home/first-mock-list.tsx`: the checklist.
- `lib/home-data.ts`: two more reads of the person's own rows (live requests
  with their free times, answers they are waiting for).

## How it is checked

- `scripts/checks/tours.check.mts`: the words (length, retired words), every
  mark exists in the app, missing marks, card placement on many screen sizes,
  what counts as seen.
- `scripts/checks/first-mock.check.mts`: every situation from brand new to first
  scorecard, including expired requests and cancelled mocks.
- Type check, lint, all rule checks, build; a local page with the real pieces;
  then the live site with the two test accounts.

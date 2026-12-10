# Cohorts + invite links — design

Date: 2026-12-11. Status: approved in chat (both parts), awaiting spec review.

## Why

IK wants to pilot the app with small groups (first: alumni) and grow each group
through people who already know each other. We can't verify "is this an IK
learner?" from typed-in data (LinkedIn/email fields can be faked, and the
onboarding export's emails are encrypted), so **being invited is the trust
signal**. Cohorts also let a group practise together, while still falling back
to the wider pool so nobody is stuck without a partner.

## Decisions (from the brainstorm)

1. **Shareable join link per cohort.** Admins create cohorts; each has one link.
2. **Anyone can still sign in** without a link (no blocking); they just have no
   cohort.
3. **Suggestion order:** role match first; within that: own cohort → other
   members (other cohorts or no cohort, i.e. anyone who has signed in) →
   imported list (never signed in). Same order again for people outside the role.
4. **One cohort per person.** Opening another cohort's link asks to move.
5. **Members can invite classmates** (copy their personal link, or send up to 10
   emails a day). Admins can turn a link off or replace it.

## User flows

### Admin creates a cohort
Admin → **Cohorts** tab → "Create cohort" (name, e.g. "Alumni pilot · Jan 2027").
The app generates a random 8-character join code → link `APP_URL/join/<CODE>`.
Admin can copy it, **turn it off / on**, or **make a new link** (old code stops
working immediately).

### Someone opens `/join/<CODE>` (optionally `?by=<learner id>`)
- **Code unknown or link off:** friendly page — "This join link isn't active.
  Ask whoever shared it for a new one." — with the normal sign-in (they can still
  join as a regular member, no cohort).
- **Signed out:** welcome page "You're invited to *<cohort name>*" + the usual
  Google / email sign-in. The page stores the join intent (code + `by`) in a
  short-lived cookie (`join_intent`, 1 hour; not sensitive — just the code and
  the inviter id). After sign-in the user
  lands on Home as today; Home sees the cookie, joins the cohort, clears the
  cookie, then routes as usual (onboarding / consent / Home). If the magic link
  is opened on another device the cookie isn't there — opening the join link
  again on that device (now signed in) joins directly.
- **Signed in, no cohort:** one click on "Join *<cohort>*" → Home shows a
  one-time "Welcome to *<cohort>*" notice. (After the signed-out sign-in path
  the join happens automatically, no extra click.)
- **Signed in, already in this cohort:** "You're already in *<cohort>*" → Home.
- **Signed in, in another cohort:** "Move from *<old>* to *<new>*?" with Move /
  Stay buttons.
- **Imported alumni** who sign in with the email IK has on file keep their
  existing profile (existing resolve-or-create behaviour), then join.
- Suspended or removed accounts can't join.

### Member invites classmates
Shown only to members who are in a cohort: on **Home** (under the greeting, next
to the cohort name) and in a **Your cohort** card in **Settings**, an **Invite
classmates** panel with:
- **Copy link** — `APP_URL/join/<CODE>?by=<their learner id>`.
- **Email invites** — up to 10 addresses per day per member (comma/line
  separated; invalid and duplicate addresses skipped and reported). Each gets a
  fixed email (no member-written text, so no moderation needed):
  subject "<Name> invited you to practise mock interviews"; body: one line on IK
  Peer Mocks, a "Join <cohort>" button with the member's personal link, and "If
  you weren't expecting this, you can ignore it." Sent via the existing Gmail
  sender (test-mode aware), after the response (`after()`).
- If the cohort's link is off, the panel says so and hides both actions.
`invited_by` is recorded only if the `by` learner is a member of that same
cohort; otherwise it's ignored.

## Suggestions and Browse

Definitions (per candidate, relative to the requester):
- **Role match:** candidate's canonical primary OR role domain equals the
  request's canonical role. If the request has no role, everyone counts as a
  role match (ordering then falls back to groups only).
- **Group:** 0 = same cohort as the requester (requester must have a cohort);
  1 = has signed in (any other cohort or none); 2 = never signed in (imported).
- **Rank group** = (role match ? 0 : 3) + group → 0…5.

Ordering:
1. Pinned **IK pilot partners** first (unchanged: role-matched, up to 3 per batch).
2. Then everyone else by **rank group ascending**, then score descending.
   - The AI shortlist (12) is taken in that order; the AI still re-ranks/explains
     within it; the final list is re-sorted by (rank group, final score).
   - `SuggestionsPanel` sorts: pilot partners first, then rank group, then final
     score (cached lists without a rank group sort as 0).
   - "Show next 5" batches follow the same order (they exclude already-shown).
3. Scoring weights, eligibility, partner checks and blocks are unchanged.

Card labels: **"Your cohort"** (group 0) and **"Hasn't joined yet"** (group 2,
with a tooltip "They'll get an email invite and may not reply").

**Browse:** open requests whose owner is in the viewer's cohort come first, then
the rest in today's order (app-side sort of the existing feed; the database
board function is unchanged).

## Admin

- **Cohorts tab** (`/admin/cohorts`): table of cohorts — name, link status,
  members, mocks completed (sessions with status completed where either
  participant is a member), created date — and a "Create cohort" form.
- **Cohort page** (`/admin/cohorts/[id]`): the link (copy / turn off-on / make a
  new link), and members — name, invited by, joined date, mocks done — each
  linking to the learner page; plus the count of emailed invites sent.
- **Learner page:** cohort + "invited by"; a dropdown to move the learner to
  another cohort or remove them from their cohort.
- **Directory:** cohort filter; cohort shown as a column/badge.
- **Audit log** actions: `create_cohort`, `set_cohort_link` (off/on/new),
  `move_learner_cohort`.

## Data model (migration 0031; 0030 is a separate security fix)

Naming: the new table is `peer_cohort` and the learner columns are
`peer_cohort_id` / `peer_cohort_joined_at`, because learners already have an
unrelated text column `cohort` from the onboarding import.


- `peer_cohort` — `id uuid pk`, `name text not null`, `join_code text unique not
  null`, `link_active boolean not null default true`, `created_at`,
  `created_by_learner_id uuid` (→ learner, set null on delete). RLS on; policy:
  a member can read their own cohort row. Admin reads/writes via service role.
- `learner` + `peer_cohort_id uuid` (→ peer_cohort, set null on delete),
  `peer_cohort_joined_at timestamptz`, `invited_by_learner_id uuid` (→ learner, set null on delete);
  index on `peer_cohort_id`.
- `peer_cohort_invite` — `id`, `peer_cohort_id`, `inviter_learner_id`, `email text`
  (lower-cased), `created_at`. RLS on, no policies (service role only). Used for
  the 10-a-day limit and the admin count.
- `join_cohort(p_code text, p_by uuid, p_move boolean) returns jsonb`
  (SECURITY DEFINER): resolves the caller; rejects suspended/removed; code must
  exist and be active; already in this cohort → `already_member`; in another
  cohort and not `p_move` → `needs_move` + current cohort name; else sets
  `peer_cohort_id`, `peer_cohort_joined_at`, and `invited_by_learner_id` (only if `p_by`
  is in the same cohort and isn't the caller). Returns `ok` + cohort name.
- Join codes: 8 characters from an unambiguous alphabet (no 0/O/1/I), generated
  server-side; regenerated on "make a new link".

## Code touch-points

- New: `app/join/[code]/page.tsx` (+ a small client component for the Move /
  Stay choice), `lib/cohorts.ts` (join-intent cookie helpers, link building,
  code generation), invite panel component, invite server action, email
  template `cohortInvite`, admin cohort pages + actions.
- `/join` added to the shell-less pages (`nav-config`).
- `app/home/page.tsx`: consume `join_intent` after `ensureLearner`; show cohort
  name + Invite classmates; one-time welcome notice.
- `app/settings/page.tsx`: Your cohort card.
- `lib/matching/index.ts` (+ types): load `peer_cohort_id`; compute role match /
  group / rank group; shortlist + final ordering; `EnrichedMatch` gets
  `rankGroup`, `sameCohort`, `joined`. `app/matches/match-card.tsx`: labels.
  `app/requests/suggestions-panel.tsx`: sort.
- `app/browse/page.tsx`: cohort-first sort.
- Help page: two FAQ items (cohorts; inviting classmates).

## Rollout

1. Apply migration 0030 to production (additive; old code ignores it).
2. Push the app.
3. Clear `request_suggestions_cache` once so lists rebuild in the new order
   (they're derived data and rebuild automatically).

## Testing

- Unit-style checks (node): rank-group computation and ordering on sample data;
  join-code generator alphabet/length.
- Live with the two test accounts only: create "Test cohort"; join b2c and Adil
  via its link (signed-out and signed-in paths); move prompt with a second test
  cohort; post a backend request → b2c labelled "Your cohort" and ordered
  correctly; send one emailed invite to a test address only; turn the link off →
  friendly message; admin pages show members, inviter, counts.

## Out of scope

Verifying enrolment; deleting the scrambled-email learners (separate decision);
link expiry dates or caps; multiple cohorts per person; cohort-only (walled)
matching; per-cohort settings or leaderboards.

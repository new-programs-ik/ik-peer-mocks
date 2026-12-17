# IK Peer Mocks — how to work with me (Claude Code)

**Read `docs/IK_Peer_Mocks_Build_Brief.md` first — it is the single source of truth**
for the product design, the five AI agents, the data model, and all constraints.
This file is the *how we work together* layer on top of it.

## Who I'm working with
- The person driving this build is a **product manager, not a software engineer.**
- After every step, explain in plain language **what you did, why, and exactly what
  to verify.** Avoid jargon; when a technical term is unavoidable, define it briefly.

## How to work
- **Small, reviewable steps.** Do only what the current step asks; never build ahead.
- **Reliability and fewer moving parts over cleverness.** Keep things standard and
  minimal — no extra libraries, folders, abstractions, or "nice-to-haves" a step
  doesn't need.
- **When anything is ambiguous, ask before assuming.** Flag risks; be honest about
  trade-offs.

## Hard guardrails (never violate)
- **Never use AI for an operation that needs a hard guarantee** (auth, email,
  calendar, slot locking, reminders, scoring). AI is for judgment only.
- **Sensitive fields are forbidden:** salary, US work authorization, gender, race,
  veteran status. Never import, store, pass to any agent, or show to peers.
- **Data:** build and test against stage / dummy data only — never real learner data.
- **Validate every AI output** against its schema; reject + retry; fall back to a
  deterministic default if retries fail. Never trust unvalidated AI output.
- **Secrets:** server-only keys stay server-side; never commit `.env*` files; keep
  Row Level Security on by default (each learner sees only their own data).
- **Time:** store everything in UTC; convert only at display.

## Current state
- **Phase 0 complete.** Scaffold + landing page deployed and live on Vercel; Google
  sign-in + a protected dashboard are working (Supabase Auth via `@supabase/ssr`,
  session refresh in `proxy.ts` — Next 16's renamed middleware).
- **Phase 1 in progress.**
  - Database schema **applied** to stage (Section-14 model + RLS, migration
    `supabase/migrations/0001_core_schema.sql`).
  - Migration `0002_learner_email_unique.sql` adds `UNIQUE(email)` on learner
    (natural identifier for claim-on-sign-in + duplicate backstop).
  - Dummy data **imported** to stage via `scripts/import-learners.ts` (CLI;
    service-role key from env; header→column map; IANA timezone + domain-taxonomy
    transforms; idempotent upsert-by-email). Source: `scripts/seed-data/
    dummy_learners.csv` (~60 fake, diverse learners).
  - **Claim-on-sign-in: working and verified** (claim returns 1 row; dashboard
    shows the claimed profile; RLS confirmed — a user sees only their own row).
    `/dashboard` calls SECURITY DEFINER `claim_learner_row()` (migration
    `0004_claim_function.sql`) via `supabase.rpc(...)` under the user's session
    (NO service-role key in the app); it resolves the caller's email from the JWT
    (top-level OR user_metadata — Google OAuth nests it) and links the matching
    unclaimed learner row to auth.uid(). `/auth/callback` is plain exchange.
    The RLS claim policy from `0003_claim_policy.sql` remains in place.
  - **Debug scaffolding removed:** dashboard DEBUG panel + RLS diagnostic line
    gone; migration `0005_drop_claim_debug.sql` drops the temporary
    `claim_debug_identity()` helper (keeps `claim_learner_row()`).
  - **Onboarding form** (`/onboarding`): a learner reviews/edits their pre-filled
    profile and confirms. Save UPDATEs their own row under the session client
    (own-row UPDATE policy; no service-role key) and sets `status='active'` — an
    engagement marker, NOT a matchability gate (every learner is always a match
    candidate). Dashboard links to it ("Review & confirm" / "Update your profile"
    when active) and shows a success banner after saving.
  - **Self-registration** (migration `0006_self_register.sql`): SECURITY DEFINER
    `ensure_my_learner_row()` get-or-creates the caller's own row (claim unclaimed
    email-match, else create tied to auth.uid(); never touches another user's
    row). When a signed-in user has no row, `/onboarding` calls it via rpc and
    shows the form in "create" mode (email locked, name pre-filled from Google);
    the dashboard's no-row branch is now a "Create your profile" CTA (no dead-end).
    Self-registered learners are matchable immediately — no approval gate.
  - **Dropdowns:** country (full list) + timezone (`Intl.supportedValuesOf`) +
    primary_language (common + Other) are now selects (domains already were);
    unknown stored values are preserved. Dropdown contrast bug fixed (explicit
    bg/text on select + options). `language_skill` stays a 1–4 selector.
  - **AI harness + first agent (Onboarding/Profile).** Reusable `lib/ai/`
    (`client.ts` = OpenAI client from `OPENAI_API_KEY`, `MODEL="gpt-4o-mini"`;
    `structured.ts` = `callStructured` → JSON mode, zod-validate, retry once, log
    token usage). Versioned prompt `prompts/onboarding-agent.v1.ts`. Agent
    `lib/agents/onboarding.ts` (`normalizeLearner`) → AI result or deterministic
    fallback (never throws), tagged with source/model/prompt_version/usage.
    Output: seniority, profile_summary, normalized primary/secondary/role domains
    (taxonomy), specialties[]. Stored in learner.normalized_profile/normalized_at
    (migration `0007_normalized_profile.sql`). Run via
    `scripts/run-onboarding-agent.ts` (service-role key; `--limit N`, `--all`;
    default = rows where normalized_at IS NULL; idempotent). **Standalone script
    only — NOT wired into the app; OPENAI_API_KEY is local-only, NOT on Vercel.**
    Note: `tsconfig` now has `allowImportingTsExtensions` so node-run scripts can
    import shared `.ts` lib modules with explicit `.ts` extensions.
- **Phase 2 started — create-a-request flow.**
  - Migration `0008_request_rls.sql` adds own-row RLS to request & slot
    (insert/select/update scoped to the caller's learner id; no "read others"
    policy yet — board/matching come later).
  - `/request/new` (protected; redirects to `/onboarding` if no learner row):
    topic, optional **description** (practice focus; migration
    `0009_request_description.sql` adds `request.description`), role_domain
    (taxonomy), target_company, level, interview_types (multi-select jsonb),
    cross_country_ok, and 3–5 custom availability windows entered in the learner's
    timezone, each **≥60 min**, with a 90-minute session framing note shown. Each
    window = a **calendar date picker** (react-day-picker, today..+14 days) +
    **hh/mm dropdowns** (00–23 / 00–59) for start and end. Timezone label shown
    friendly (e.g. "EST", via `app/request/timezone.ts`) alongside the IANA name.
    Windows convert to **UTC** in the browser (Intl offset, DST-aware) and store
    as `slot` rows (status 'open'); request status 'open', expires_at = now()+7d.
    Inserts run under the user's session (own-row RLS; no service-role key);
    orphan request deleted if slot insert fails.
  - `scripts/normalize-timezones.ts` (standalone CLI, service-role key): one-time
    move of existing learners onto the four pilot zones (`PILOT_TIMEZONES` in
    `app/request/timezone.ts`: Asia/Kolkata, America/Los_Angeles, America/Chicago,
    America/New_York). Updates ONLY the timezone column; idempotent. Run manually.
  - **Session limit + edit/delete** (migration `0010_request_limit_and_edit.sql`):
    `request.max_sessions` (1–3, default 1; CHECK; enforcement deferred to
    booking) selectable on the form. RLS adds request DELETE (own) and slot
    UPDATE/DELETE (own, only `status='open'` AND `start_time > now()+24h`).
    `/request/[id]/edit` lets the owner edit details + open/>24h slots while the
    request is `open` and has no booked slot; locked/imminent slots shown
    read-only. Slot edits implemented as replace (insert new + delete old
    editable). `/requests` shows Edit/Delete (delete blocked if any slot booked;
    request delete cascades to slots). Availability picker extracted to
    `app/request/availability.ts` + `availability-picker.tsx` (shared by create +
    edit). Booking/limit enforcement still deferred.
  - `/requests` lists the learner's own requests with windows shown back in their
    local timezone + expiry countdown. Dashboard links to both.
  - **Matching engine — Step 1 (deterministic, no AI/UI).** `lib/matching/`:
    `eligibility.ts` (hard filter — excludes self; respects `cross_country_ok` by
    requiring same country when false), `score.ts` (soft ranking with tunable
    `WEIGHTS`), `types.ts` (reads onboarding seniority/specialties from BOTH nested
    `normalized_profile.output` and flat shapes; year-based seniority fallback),
    `index.ts` `findMatches(requestId, limit=10)` (service-role client; whole
    learner pool minus requester → filter → score → top N; returns pool/eligible
    counts). Test via `scripts/run-matching.ts` (service-role key; optional
    request-id arg, else most recent open request). Server/script-only — never
    imported into client code. Availability/interview-type not yet factors.
  - **Re-tuned weights:** domain is strongest — primary-domain match and
    role-domain match scored **independently** (secondary domain = 0); tech/skills
    overlap is strong (below domain/role, above company/language); seniority is an
    **asymmetric** soft preference (equal best, more-senior ~nearly equal,
    more-junior penalized the further below); target company lowered to ~8,
    language ~10. `app/request/timezone.ts` gains `countryForTimezone()`.
  - `scripts/fix-country-from-timezone.ts` (standalone CLI, service-role key):
    one-time correction of stale `country` values (e.g. "UK") by deriving country
    from the normalized timezone (Asia/Kolkata→India; the three US zones→United
    States; others logged + left unchanged). Updates ONLY the country column;
    idempotent. Run manually.
  - **Matching engine — Step 2 (AI scoring, Agent 2).** Versioned prompt
    `prompts/matching-agent.v1.ts` + `lib/matching/ai-score.ts` (`aiRankCandidates`)
    reuse the `lib/ai` harness (callStructured, JSON mode, zod-validate, retry once,
    token logging; MODEL=gpt-4o-mini). It re-ranks the deterministic top-N
    (`AI_SHORTLIST_SIZE`=12) into a **top-5** with `confidence` (high/medium/low) +
    `rationale` (≤200 chars), grounded only in the shortlist. Output wrapped as
    `{matches:[...]}` (JSON-object mode); every returned `candidate_id` is validated
    against the shortlist (unknown id → whole result invalid → throw).
    `findMatches(requestId, {useAi, limit})` runs deterministic filter+score, then
    (if useAi) AI re-ranks; on any AI failure it FALLS BACK to the deterministic
    top-5. Returns `source` ("deterministic"|"ai"|"fallback") + token `usage`;
    each match enriched with display fields + AI confidence/rationale + the
    underlying deterministic score/reasons. Test: `scripts/run-matching.ts --ai`.
    Server/script-only; never imported into client code.
  - **Matching — Step 3a (LIVE in the app, plain page).** `app/matches/get-matches.ts`
    (SERVER-ONLY) resolves the request (explicit `?request=` id or the user's most
    recent open request), enforces ownership (loads via the USER session client —
    own-row RLS — AND asserts `requester_id == caller's learner id`), then runs
    `findMatches(rid, {useAi:true, limit:5})` (service-role engine). `/matches`
    (protected; redirects to `/onboarding` if no learner row) renders the top-5 as
    **plain unstyled text** (rank, name, domain, seniority, country, AI confidence
    + rationale, baseline reasons) plus source (AI vs FALLBACK) + token usage; plain
    empty/error states. **Vercel needs two server-side env vars (NOT NEXT_PUBLIC):
    `OPENAI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.**
  - **Matching — Step 3b (design foundations + polished /matches).** Design tokens
    in `app/globals.css` (calm teal brand + slate neutrals + semantic
    success/warning/danger + confidence high/med/low; light+dark via CSS vars
    mapped in `@theme inline`; WCAG AA; body now uses Geist not Arial). Reusable
    presentational components in `components/ui/`: `Button` (primary/secondary/
    subtle + sizes + disabled, plus `buttonClasses` for link styling), `Card`,
    `Badge` (confidence, color + dot), `Avatar` (deterministic initials), `Tag`,
    `cn` helper. `/matches` rebuilt: page shell streams a Suspense **skeleton**
    while matching runs, then `matches-list.tsx` renders header sub-line + match
    **Cards** (avatar, name, role·seniority·country, confidence Badge, AI
    rationale, reason Tags, rank, disabled **Invite** = visual-only "coming soon");
    designed empty/not-found/error states; responsive single-column. Same
    ownership-checked `getMatchesForOwner` data flow as 3a (logic unchanged).
    Dashboard entry point restyled. Tokens/components are the app-wide template.
  - **Matching — combined score + confidence brackets.** AI now returns a
    `relevance_score` 0–100 (not a word) via `prompts/matching-agent.v2.ts` (v1
    kept). `score.ts` adds `MAX_DETERMINISTIC_SCORE` (=198, derived from WEIGHTS)
    + `normalizeScore()` (raw→0–100). `confidence.ts` (named constants
    COMBINE_WEIGHT_AI/DETERMINISTIC=0.5, HIGH=80/MEDIUM=60/FAIR=40):
    `combineScores(normDet, aiRel)` = round(0.5·normDet + 0.5·aiRel), or normDet
    alone when aiRel is null; `confidenceFor(final)` → High≥80 / Medium 60–79 /
    Fair 40–59 / Low<40. `findMatches` returns rawScore, normalizedDeterministic,
    aiRelevance (null on fallback/deterministic), finalScore, confidence (4
    levels), rationale; AI path sorts by finalScore desc. Badge supports four
    levels (green/blue/amber/gray, AA) + cards show "Label · score". `--ai` script
    prints AI/det/final/label breakdown + MAX_DETERMINISTIC_SCORE.
  - **Open-request cap (3) + per-request matches.** Migration
    `0011_open_request_cap.sql`: BEFORE INSERT trigger `enforce_open_request_limit`
    raises `open_request_limit_reached` if a learner already has 3 `status='open'`
    requests (only open counts; SECURITY DEFINER). `/request/new` checks the count
    first and shows a friendly Card (link to `/requests`) instead of the form at
    the limit, and catches the DB error on submit. `/matches` rebuilt as a
    per-request browser: server lists the learner's OPEN requests (own-row) as
    selectable tabs; `MatchesBrowser` (client) loads each request's matches **on
    demand** via a `loadMatches` server action (ownership-checked `getMatchesForOwner`),
    auto-loading the first and caching per request (one AI call at a time), with a
    skeleton while loading and the polished match cards (extracted to
    `match-card.tsx`). Designed empty state when no open requests.
  - **Invite + confirm + booking (in-app, NO email yet; email is 4b).** Migration
    `0012_invite_booking.sql` reconciles invitation (→ invitee_learner_id,
    +inviter_learner_id/rescinded_late/created_at/responded_at, status
    default+CHECK) and session (→ requester_learner_id/partner_learner_id,
    +slot_id/start_time/end_time/created_at, status CHECK scheduled|cancelled|
    completed|needs_reconfirmation — the last is forward-prep for 4c) by renaming,
    not duplicating. Invitee-visibility RLS (invitation select by party; request/
    slot select when caller has a pending invite; session select by party).
    SECURITY DEFINER fns: `create_invitation` (blocks self / already-invited /
    **previously_declined → decline is final** / full), `confirm_invitation`
    (ATOMIC: locks invitation+request+slot FOR UPDATE, rejects past slots, enforces
    capacity + no overlapping session, books slot+session, accepts invite, and
    when max_sessions reached closes request + remaining open slots + cancels other
    pendings), `decline_invitation`, `rescind_invitation` (requester withdraws a
    pending invite; records `rescinded_late` if any open slot is ≤24h away —
    reliability effect deferred to Step 6), plus read fns
    `get_my_pending_invitations` / `get_my_sessions` (surface the other party's
    name, which RLS can't). Actions in `app/invitations/actions.ts`. `/matches`
    Invite + **Withdraw** (confirm w/ 24h note). `/invitations` (pick open slot in
    local time, Confirm/Decline) with **graceful stale handling** (slot taken /
    full / past / no-longer-active → friendly message + refresh). `/sessions` lists
    scheduled sessions. Dashboard links + pending-invite count. Each slot = one
    person. (Request edit/delete still per 0009/0010; change-and-reconfirm is 4c.)
  - **Cancel a confirmed session.** Migration `0013_cancel_session.sql` renames
    session.cancelled_by → cancelled_by_learner_id and adds cancel_reason +
    cancelled_late (cancelled_at already existed). SECURITY DEFINER
    `cancel_session(session_id, reason)` (atomic, row-locked): requires a non-empty
    reason; either participant of a `scheduled` session may cancel; marks it
    `cancelled` (records who + reason + cancelled_at + `cancelled_late` if start
    ≤24h away — reliability deferred to Step 6); frees the booked slot back to
    `open`; reopens the request if it's `closed` and still before expires_at. Read
    fn `get_my_cancelled_sessions`. Action `app/sessions/actions.ts cancelSession`.
    `/sessions`: each scheduled card has a Cancel action (inline confirm: required
    reason + 24h warning) and a secondary "Recently cancelled" section showing the
    other person, original time, who cancelled, and the reason (in-app notice;
    email in 4b).
  - **Transactional email (Step 4b).** Reusable server-only `lib/email/` sends via
    the Gmail API (Mail project's OAuth refresh token; raw REST via fetch, no SDK).
    `sendEmail({to,subject,html,text})` refreshes an access token, builds a MIME
    multipart/alternative message, and **never throws** (catches + logs, returns
    {ok:false}). Test-mode: if `EMAIL_REDIRECT_TO` is set, every email goes there
    with "[TEST MODE] Intended recipient: …" prepended. Env vars (server-side, NOT
    NEXT_PUBLIC): `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`,
    `GMAIL_SENDER`, `APP_URL`, optional `EMAIL_REDIRECT_TO`. Three templates
    (`lib/email/templates.ts`): invitation_received (→ invitee), invitation_accepted
    (→ requester), session_cancelled (→ other participant). `lib/email/notify.ts`
    assembles each (recipient email/name/timezone looked up via the **service-role
    admin client** `lib/supabase/admin.ts`, since RLS hides other learners' emails)
    and is wired into the actions **after** the RPC commits, as non-blocking
    best-effort (a send failure never rolls back or surfaces). Auto-cancel of other
    pendings when a request fills is intentionally NOT emailed. Request-updated/
    reconfirm email is 4c.
  - **Change-and-reconfirm (Step 4c).** Migration `0014_change_and_reconfirm.sql`
    replaces the interim edit guardrail. Adds `invitation.needs_reconfirm`,
    `session.reconfirm_required_at`, `request.edited_late_count`. SECURITY DEFINER
    fns: `update_request_details` (detail-only — topic/role/target/level/types/
    description; NO revoke; returns affected for a NOTIFY email),
    `apply_request_slot_changes(request, slots[])` (TIME change — validates 3–5
    slots ≥60min/future; REVOKES: pending invites→cancelled(needs_reconfirm),
    scheduled sessions→`needs_reconfirmation` (slot_id nulled); closes old slots +
    inserts new open ones; reopens a closed request; records `edited_late` if
    within 24h; returns affected for a RECONFIRM email), `reconfirm_session`
    (atomic re-pick: capacity + no-overlap + future-slot checks, books + closes
    request when full), `decline_reconfirmation` (final), and read
    `get_my_reconfirm_sessions`. Server actions in `app/request/[id]/edit/actions.ts`
    + reconfirm/decline in `app/sessions/actions.ts`. Email `request_updated`
    template (notify vs reconfirm) via lib/email, non-blocking/test-mode aware.
    `/request/[id]/edit` rebuilt: editable while `open`, detects detail-only vs
    time change (confirm warning on time change → revoke), persists details
    directly on the time path to avoid a double email. `/sessions` shows an
    "Action needed: reconfirm" section (pick new slot / decline). Reliability of
    late edits recorded only (scored in Step 6).
  - **Edit-block fix + suggestions folded into Your Requests + suggestion cache.**
    (1) Fixed: `request-actions.tsx` no longer hides Edit when a slot is booked —
    Edit is available whenever `status='open'` (even with a confirmed session);
    the 4c flow governs the save (time change → revoke+reconfirm; detail → notify).
    Delete stays gated on bookings. (Note: a request that hit capacity is
    `closed`, so not editable until a cancel reopens it.) (2) Removed the
    standalone `/matches` page + `matches-browser`; suggestions now live per
    request on `/requests` via `SuggestionsPanel` ("View suggestions" expander →
    on-demand `loadMatches`, ownership-checked, polished cards with Invite/Withdraw,
    open requests only). Dashboard/sessions links repointed to `/requests`.
    (3) Migration `0015_suggestions_cache.sql` adds `request_suggestions_cache`
    (request_id PK/FK cascade, results jsonb `{source,matches}`, model,
    prompt_version, computed_at; owner-read RLS; service-role writes). `get-matches`
    serves the cache when `computed_at` <24h old, else recomputes
    (`findMatches` useAi) + upserts. Edits invalidate (delete) the cache row in
    both 4c action paths; a "Refresh suggestions" button forces one fresh AI run;
    an "as of {computed_at}" timestamp is shown. Stale lists are safe to act on
    (live create_invitation still rejects already_invited/request_full/
    previously_declined).
  - **Open Requests board + raise-a-hand (reverse invitation).** Migration
    `0016_open_board_handraise.sql` adds `invitation.proposed_slot_id` +
    `origin` ('requester_invite'|'volunteer_handraise', CHECK). SECURITY DEFINER
    fns: `raise_hand(request, slot)` (volunteer proposes one of a request's open
    slots → reverse invitation inviter=volunteer/invitee=owner; eligibility =
    open + not own + cross_country + future slot + capacity; blocks already_pending
    / previously_declined where the **volunteer** was the invitee),
    `confirm_handraise(invitation)` (OWNER confirms — atomic: locks proposed slot,
    capacity + no-overlap for both parties, books session, closes/cancels when
    full), `decline_handraise(invitation)` (owner-decline — **NOT final**; the
    volunteer may raise again). `get_open_board()` = ownership-safe feed (eligible
    open requests from others + open future slots + requester name + already_pending/
    previously_declined flags; no sensitive fields; no RLS widening).
    `get_my_incoming_handraises()` surfaces volunteers on the owner's requests;
    `get_my_pending_invitations()` now filtered to `origin='requester_invite'`.
    `/board` (browse + Raise hand, viewer-local slot times, overlap pre-check vs
    the viewer's scheduled sessions). `/invitations` shows incoming hand-raises
    ("Raised a hand on your request") with Confirm/Decline separate from "You were
    invited". Emails (test-mode aware): handraise→owner, confirm→volunteer
    (reuses invitation_accepted), decline→volunteer. Dashboard links to `/board`;
    pending-invite count already includes hand-raises (invitee=owner). Overlap
    lock = existing no-overlap checks, extended to the board path.
  - **Google Calendar + session detail page.** Reusable server-only `lib/calendar/`
    (`client.ts` = createEvent[+Meet link]/updateEvent/cancelEvent via the Mail
    project's OAuth — reuses `GMAIL_CLIENT_ID/SECRET/REFRESH_TOKEN`; the refresh
    token must have Calendar scope. Never throws. `CALENDAR_TEST_MODE`:
    `redirect` (attendees → `EMAIL_REDIRECT_TO`) | `skip` (log only) | unset
    (real). `sync.ts` = best-effort after-commit helpers (syncCreateForSession,
    syncCancelForSession, syncCancelEventsForRequest) using the admin client.
    Migration `0017_calendar.sql` renames session.gcal_event_id →
    calendar_event_id (meet_link reused), adds `get_session_detail` (participants-
    only enriched read) and meet_link to `get_my_sessions`. Wired after commit
    (never blocks): confirm_invitation + confirm_handraise → create event + store
    id/meet_link; cancel_session → cancel event; reconfirm_session → create fresh
    event; apply_request_slot_changes (revoke) → cancel old events. `/sessions/[id]`
    (participants-only) shows status, the other person + summary, local time (+ the
    other's tz), topic/details, the **Join Meet** link (or "calendar invite
    pending" + retry), and status actions (cancel / reconfirm+decline / cancelled
    info). `/sessions` rows link to detail + show Join inline. Env (server-side):
    reuse GMAIL_* + optional `CALENDAR_TEST_MODE` (+ `EMAIL_REDIRECT_TO` for
    redirect).
  - **90-min session start-picking + reschedule.** Migration
    `0018_session_start_and_reschedule.sql`: a request slot is an availability
    **window** (now must be ≥90 min); a session is a fixed **90 minutes** carved
    from it. `confirm_invitation`/`raise_hand`/`reconfirm_session` now take a
    chosen `p_start` (dropped old 2-arg sigs) and `confirm_handraise` uses the
    stored `invitation.proposed_start`; all validate start≥window-start,
    start+90≤window-end, future, slot open, + capacity/no-overlap. One window =
    one booking. Added session `reschedule_*` fields + `propose_reschedule`
    (a participant proposes a new 90-min start from the request's open windows or
    the current one; records `reschedule_proposed_late` if within 24h; session
    stays put), `confirm_reschedule` (the OTHER participant confirms — atomic:
    frees old window unless same, books new, moves session, clears proposal),
    `reject_reschedule`. `apply_request_slot_changes` now enforces ≥90-min
    windows; `get_session_detail` returns reschedule + current_slot. UI: a
    **StartPicker** (15-min steps, viewer-local, only valid 90-min starts) added
    to /invitations confirm, /board raise-hand, and reconfirm; create/edit forms
    require ≥90-min windows (`MIN_MINUTES`=90). `/sessions/[id]` adds Propose new
    time / Confirm / Reject / Withdraw (24h warning). Calendar event description
    enriched (participants, topic, role/level/types, focus notes, session link;
    Meet link native); reschedule confirm → `updateEvent` + email both ways.
    CALENDAR_TEST_MODE unchanged.
  - **Session completion + reliability scoring (Batch B1).** Migration
    `0019_completion_reliability.sql`. (Part 0) one-time cleanup extends any open
    window <90 min to start+90; all create/edit paths already require ≥90.
    (Part A) session gains `completed_at`, `no_show_learner_id`,
    `outcome_reported_by_learner_id`, `outcome_note`, `outcome_disputed`
    (default false); status CHECK adds `'no_show'`. reliability gains `score`
    (nullable int), `tier` text, and persisted counters `completed_count`,
    `late_cancel_count`, `late_rescind_count`, `late_edit_count`,
    `late_reschedule_count`, `last_computed_at`.
    (Part B — automatic, no AI) `complete_due_sessions()` flips `scheduled`
    sessions whose `end_time` has passed to `completed` (+completed_at);
    `recompute_reliability_all()` loops learners; `run_reliability_maintenance()`
    wraps both and is scheduled by **pg_cron every 15 min**
    (`cron.schedule('reliability-maintenance', '*/15 * * * *', …)`; unschedule-first
    so re-running the migration is safe). (Part C) `recompute_reliability(learner)`
    reads the persisted counts and computes a 0–100 score from a base of 100 with
    named-constant penalties (no_show heaviest=35, late_cancel=20,
    late_reschedule=8, late_edit/late_rescind=6) and a small completion cushion
    (+2 each, cap +20); **no history → score NULL, tier 'New'** (newcomers stay
    neutral, never buried); tiers Excellent≥85 / Good≥65 / Mixed≥40 / Low<40.
    The only existing-function change: `confirm_reschedule` now KEEPS
    `reschedule_proposed_late` + `reschedule_proposed_by_learner_id` as history
    (so a late proposal still counts). (Part D) `report_session_outcome(session,
    outcome, note)` — participant override for a **past** session:
    `happened`→completed, `no_show`→marks the OTHER participant a no-show (but if
    BOTH report the other → `outcome_disputed=true`, completed, **penalize
    neither**), `other`→completed + note; recomputes both learners after.
    `get_session_detail` extended with completed_at/outcome_disputed/outcome_note/
    no_show_is_me/no_show_is_other/outcome_reported. Server action
    `reportSessionOutcome` (`app/sessions/actions.ts`) + client
    `app/sessions/outcome-reporter.tsx` ("It happened" / "didn't show" / "didn't
    happen — other + note"); `/sessions/[id]` shows a **"How did this go?"** prompt
    for past sessions and the resulting state (no-show / disputed / completed).
    (Part E) reliability is a **modest** matching factor: `WEIGHTS.RELIABILITY=8`
    (≤ language; only Excellent/Good/Mixed/Low score, 'New' contributes 0 so
    newcomers are neutral); `lib/matching` loads each pool learner's
    reliability (score/tier/completed) from the `reliability` table and match
    cards show a subtle reliability pill. No env/key changes; reliability is fully
    deterministic (NO AI). Feedback agent is B2 (not built).
  - **Feedback Polish agent (Agent 3, Batch B2).** Migration `0020_feedback.sql`
    reconciles the feedback table (0001's giver_id/receiver_id/rubric_scores/
    raw_text) into the structured shape: renames giver→`reviewer_learner_id`,
    receiver→`recipient_learner_id`, submitted_at→`created_at`; drops
    rubric_scores+raw_text; adds `rating` (1–5 CHECK), `raw_strengths`/
    `raw_improvements`/`raw_advice`/`raw_overall`, `polished_text`,
    `polish_status` (CHECK null|'ai'|'fallback'), `ai_model`, `ai_prompt_version`;
    UNIQUE(session_id, reviewer_learner_id) (one per reviewer per session);
    keeps `flagged` as forward-prep for Moderation (Agent 4). RLS: SELECT allowed
    to the reviewer OR recipient (inserts via SECURITY DEFINER; the polish UPDATE
    runs under the service-role admin client, so no write policy). After a
    **completed** session each participant leaves a 1–5 rating + four written
    fields FOR THE OTHER. SECURITY DEFINER `submit_feedback` SAVES the raw
    feedback FIRST (validates participant + status='completed' + no existing
    feedback; recipient = the other participant; returns feedback_id + topic +
    interview_types) — polishing happens AFTER in the app so a slow/failed AI call
    can't block or lose feedback. Agent 3: versioned prompt
    `prompts/feedback-agent.v1.ts` (FeedbackOutputSchema `{polished_text}`, role =
    interview coach, few-shot example, hard rule "polish ONLY what was written —
    never invent") + `lib/agents/feedback.ts` `polishFeedback(raw, context)`
    (reuses lib/ai callStructured/MODEL; on any failure returns
    polished_text=null/status='fallback' so the raw is shown). Server action
    `submitFeedback` (`app/sessions/actions.ts`): submit_feedback → polish →
    admin-client UPDATE (polished_text/polish_status/ai_model/ai_prompt_version) →
    `notifyFeedbackReceived` (lib/email `feedback_received` template, polished if
    available else assembled raw; test-mode aware, non-blocking). Reads:
    `get_session_feedback` (can_leave/i_left_feedback + the feedback addressed to
    the caller w/ reviewer name + raw fields SEPARATE from polished_text) and
    `get_my_completed_sessions` (history + "awaiting your feedback"). UI:
    `/sessions/[id]` shows a **FeedbackForm** (1–5 rating + four guided fields)
    for a completed session not yet reviewed, the **ReceivedFeedbackCard**
    (rating + Polished + "As written" both shown; the raw block is an isolated
    `RawFeedback` component so future moderation can gate it; subtle note when
    polish unavailable), and an "already reviewed" note. `/sessions` gains a
    "Completed sessions" section with an **Awaiting your feedback** pill. No
    reviewer-approval step; no moderation yet (Agent 4 next). No env/key changes
    (reuses OPENAI_API_KEY + GMAIL_*/SUPABASE_SERVICE_ROLE_KEY).
  - **Moderation agent (Agent 4) — all free-text surfaces.** Migration
    `0021_moderation_log.sql` adds `moderation_log` (surface, related_id,
    author_learner_id, input_excerpt [≤500 chars], result CHECK
    clean|flagged|failed_open, categories jsonb, model, prompt_version,
    created_at; RLS ON with NO select policy → admin/service-role only; read via
    SQL editor). Versioned prompt `prompts/moderation-agent.v1.ts`
    (ModerationOutputSchema `{allowed, categories[], reason}`; role = content-
    safety classifier; flags harassment/hate/threats/sexual/contact-info-or-off-
    platform/spam; **normal blunt interview feedback is explicitly allowed**) +
    `lib/agents/moderation.ts` `moderateText(text, ctx)` (reuses lib/ai
    callStructured/MODEL; **FAILS OPEN** on any AI error — allows the text through
    but logs result='failed_open'; skips the AI call for empty text; writes a
    `moderation_log` row via the service-role admin client on every non-empty
    check). Screens text BEFORE it is saved/revealed:
    (1) **request.description** — server action `moderateRequestDescription`
    (`app/request/actions.ts`) called by the create form + the edit form (both
    detail and time paths); blocked → don't save, show the rephrase message,
    preserve all other input. (2) **feedback** written fields — `submitFeedback`
    moderates the four combined fields BEFORE submit_feedback + Agent 3 polish;
    blocked → not saved, form asks to rephrase. (3) **cancel_session reason** —
    a reason is REQUIRED, so a flagged reason is BLOCKED (rephrase before
    cancelling). (4) **report_session_outcome note** — OPTIONAL, so a flagged
    note is DROPPED (stored empty) and the outcome STILL applies; UI shows a soft
    "note removed" notice. (Reschedule has no free-text note, so nothing to
    moderate there.) Shared user copy in `lib/moderation-message.ts`
    (BLOCKED_MESSAGE / NOTE_REMOVED_MESSAGE). Blocked results surface a clear,
    non-accusatory inline message via design-system components. No env/key
    changes (reuses OPENAI_API_KEY + SUPABASE_SERVICE_ROLE_KEY). **All five
    agents now exist.**
  - **Consent + code of conduct + privacy modes + delete-my-data.** Migration
    `0022_consent_privacy.sql` adds learner `consent_status`
    (pending|agreed|declined, default pending), `consent_version`, `consent_at`,
    `participation_mode` (named|anonymous|none, default named), `anonymized`,
    `deleted_at`, `launch_notice_seen`. **Cold-start preserved:** matchable =
    `deleted_at IS NULL AND participation_mode IN ('named','anonymous') AND
    consent_status <> 'declined'` — so imported pending+named learners stay
    matchable until they decline/anonymize/leave; anonymous = matchable, name
    hidden. SECURITY DEFINER fns: `record_consent(mode, version)` (sets
    agreed+mode+version+at, clears prior decline/anonymize so a learner can
    rejoin), `dismiss_launch_notice()`, `delete_account_anonymize()` and
    `erase_account_full()` (both run `_leaver_cleanup` = cancel scheduled sessions
    [free slot + reopen the other party's request] + cancel pending invites both
    directions + close own open requests, returning cancelled session ids for
    partner emails; then `_scrub_identity` = blank name→'Former member',
    email→placeholder, clear profile/LinkedIn/normalized fields, unlink
    auth_user_id; erase additionally deletes profile+reliability rows and scrubs
    own requests — the learner row itself can't be hard-deleted since others'
    sessions/feedback reference it, so shared data is anonymized in place). A
    BEFORE INSERT trigger `enforce_request_consent` blocks posting a request
    without consent (raises `consent_required`). The pre-booking read feeds
    (`get_open_board`, `get_my_incoming_handraises`, `get_my_pending_invitations`)
    now show anonymous learners as 'IK Learner' and the board excludes
    left/declined requesters. **Consent version constant** `CONSENT_VERSION='v1'`
    in `lib/consent.ts`. Server-side gate `requireConsent(supabase)` (consent
    'agreed' + participating mode) added to ALL participating server actions
    (invitations create/confirm/decline/rescind + handraise confirm/decline,
    board raise_hand, sessions cancel/reconfirm/decline-reconfirm/outcome/feedback/
    propose-confirm-reject reschedule, request edit detail+slot) returning
    `consent_required`; clients redirect via `lib/consent-redirect.ts`
    `maybeConsentRedirect`. Anonymity centralized in `lib/display-name.ts`
    `displayNameFor` (revealed=false pre-booking → 'IK Learner'; booked
    sessions/calendar show real name); used in `lib/matching` (loads
    consent_status/participation_mode/deleted_at, eligibility excludes
    non-matchable, match name anonymized). Pages: `/code-of-conduct` (detailed
    plain-language policy; wording subject to IK review), `/consent` (first-login
    gate — dismissible launch notice + 3 choices: agree+named / anonymous
    [requires CoC checkbox] / leave→deletion options), `/settings` (Privacy &
    participation: mode toggle named↔anonymous + Code-of-Conduct link + the two
    deletion options). Dashboard shows a consent banner when pending + a Settings
    link. Exits sign the user out client-side after the RPC. NO env/key changes
    (reuses GMAIL_*/SUPABASE_SERVICE_ROLE_KEY). Scope note: committed sessions
    notify the partner on departure; uncommitted pending invites are just
    cancelled (existing stale-handling covers the counterparty). Reschedule has no
    free-text note. Quiz agent remains the only deferred Phase-1 item.
- **UI overhaul — Move 1 (navigation backbone + IA + page restructure; NO logic
  changes).** Persistent app shell (`components/nav/app-shell.tsx`, rendered once
  in the root `app/layout.tsx` so it never remounts on client nav): DESKTOP =
  fixed left sidebar (wordmark, the 5 destinations w/ active highlight, user
  avatar/name + sign-out at the bottom); MOBILE = top bar (wordmark + sign-out) +
  fixed bottom tab bar (icons+labels, ≤5, active highlight, safe-area padding).
  The shell is hidden on `/`, `/auth/*`, `/consent`, `/onboarding` (focused
  flows) via `showShell()` in `components/nav/nav-config.tsx`. **5 destinations:**
  Home (`/home` — placeholder for Move 2; does the first-load bootstrap: claim
  row, redirect to onboarding if none, consent banner), My Requests (`/requests`),
  Browse (`/browse`), My Mocks (`/mocks`), Settings (`/settings`). Consistent SVG
  icon set (`components/nav/icons.tsx`, no emoji). **Attention badge** on My Mocks
  = pending invitations + incoming hand-raises + sessions needing reconfirm +
  feedback owed, via read-only `lib/nav-counts.ts getNavCounts` (reuses existing
  RPC reads; fetched in the root layout, refreshed by the router.refresh() that
  actions already call). Client-side `Link` nav throughout (no hub-bouncing; back
  works; deep-linkable). **Consolidation:** `/invitations` + `/sessions` →
  **My Mocks** with URL-driven tabs (`?tab=invitations|upcoming|past`):
  Invitations = incoming invites + raised hands; Upcoming = scheduled + reconfirm;
  Past = completed (with feedback-owed pills) + cancelled. All existing actions
  and the `/sessions/[id]` detail page are unchanged (detail back-link now →
  `/mocks?tab=upcoming`). Old routes redirect: `/dashboard`→`/home`,
  `/board`→`/browse`, `/invitations`→`/mocks?tab=invitations`,
  `/sessions`→`/mocks?tab=upcoming`. **Shared scaffolding** in
  `components/ui/page.tsx` (PageContainer, PageHeader, TabRow, EmptyState) used by
  the restructured pages for consistent width/header/tabs/empty states. **Settings
  restructured:** Profile (links to /onboarding to edit), Privacy & participation
  (the named↔anonymous toggle stays visible), and a secondary collapsed **Danger
  zone** (`app/settings/danger-zone.tsx`) hiding the deletion options; deletion now
  requires **double confirmation** (pick an option → type DELETE) in
  `delete-account.tsx` (logic/functions unchanged). Browse reuses the existing
  `BoardList`; My Requests reuses RequestActions/SuggestionsPanel. No DB/business
  logic, matching/booking/consent, or env changes.
- **UI overhaul — Move 2 (Home launchpad + visual polish + motion; NO logic
  changes).** Design direction = "warm-professional with momentum." (A) Refined
  tokens in `app/globals.css`: warm stone neutrals + warm paper canvas, confident
  teal primary (kept, +`--primary-soft`), new warm `--accent`/`--accent-soft`/
  `--accent-strong` for momentum/celebration, soft elevation scale (`shadow-card`/
  `shadow-card-hover`/`shadow-pop` from `--elev-*`), and motion keyframes
  (`animate-page`/`animate-rise`/`animate-pop`/`.stagger`) — all disabled under
  `prefers-reduced-motion`. AA contrast preserved. Components upgraded: `Card`
  (rounded-2xl + soft shadow + optional `interactive` hover-lift), `Button`
  (press-scale, primary elevation, new `accent` variant), `PageContainer`
  (page-mount rise). (B) **New Home launchpad** (`app/home/page.tsx` +
  `lib/home-data.ts getHomeData` — one consolidated read-only fetch reusing
  existing RPCs/own-row tables): a **next-action hero** chosen by priority
  (join-soon session ≤30min → invitation/raised-hand → reconfirm → feedback owed →
  "find a partner"), **Needs your attention** compact list, **Upcoming mocks**
  (join when near), **Your progress** from REAL data only (completed total +
  this-month + recent rating received + reliability tier; hidden until there's a
  signal; encouraging copy, no shame), and a **discovery nudge** (open-request
  count → Browse). Brand-new users get a welcoming **getting-started** state
  (welcome + 3 steps) instead of an empty dashboard. Anonymous-mode names already
  resolved at the data source (RPCs / booked reveal). (C) App-wide polish inherits
  via the shared components; match/suggestion cards now lift + stagger-in; My
  Requests items moved onto tokens. (D) Motion: page-mount transitions + list
  stagger + a booking **celebration** (animated check + "Booked! 🎉") on
  invitation confirm; reduced-motion respected. No DB/business logic,
  matching/booking/consent, or env changes; progress uses only real data.
- **UI — My Requests redesign (cards + page; UI + cheap counts only, NO logic
  changes).** Each request is now a balanced **3-zone card** (`app/requests/
  request-card.tsx`): (1) header — topic title, role·level·company sub-line,
  interview-type Tags, an Open/Closed/Expired status chip + "expires in Xd";
  (2) details — availability windows compactly in the owner's LOCAL time (first 3
  + "+N more"); (3) **signal strip** — deterministic "{N} potential matches",
  accent-emphasized "{M} want to practice" (pending hand-raises), and a
  "{filled} of {max} booked" mini progress bar (zeros de-emphasized/hidden);
  (4) actions — primary **View suggestions** (the cached AI-ranked
  `SuggestionsPanel`, unchanged) + secondary Edit + quiet Delete (`RequestActions`,
  open-only). **Signals are cheap + AI-free on list load:** `lib/matching/
  counts.ts countEligibleForRequests` loads the requester+pool ONCE (service-role)
  and runs the deterministic `filterEligible` per request (no scoring, no AI);
  `lib/request-signals.ts getRequestSignals` adds raised-hands / pending-invites /
  booked via aggregate reads under the caller's RLS. The AI top-5 still computes
  only on "View suggestions" (cached). Page (`app/requests/page.tsx`): PageHeader
  with a **capped "Post a request"** CTA (disabled + explanation at 3 open),
  active-first ordering with a separate "Closed & past" section, a welcoming empty
  state, and the cards **streamed under Suspense** with a `RequestsSkeleton` while
  signals load. No DB/matching/booking/consent or env changes.
- **UI — availability windows as chips (presentation only).** Shared read-only
  component `app/request/availability-chips.tsx` `AvailabilityChips` renders each
  window as a distinct wrapping pill (day-emphasized line + secondary time range,
  exact minutes, viewer-local tz) instead of a run-together dotted text line. Used
  in the My Requests card's "Your availability" (replacing the
  `start–end · start–end` line). Interactive slot PICKERS (invitations / board /
  reconfirm / edit availability-picker) keep their existing selection controls.
  Times/timezones/data unchanged.
- **UI — time pickers snap to 15-minute increments (input/validation only).** In
  `app/request/availability.ts`: `MINUTES` is now `["00","15","30","45"]` (was
  00–59), so the create/edit availability start & end minute dropdowns only offer
  quarter-hours (hours 00–23 unchanged). `validStarts` (the 90-min session
  StartPicker on invitations/board/reconfirm/reschedule) snaps the first start up
  to a 15-min boundary and still only offers starts where start+90min fits the
  window (future-only). `windowsToSlots` adds a quarter-hour **backstop** (rejects
  any non-00/15/30/45 minute with a friendly message) on top of the existing
  ≥90-min / end-after-start / future rules. No data migration — affects NEW input
  only; legacy off-quarter stored windows are untouched (and prompt a re-pick if
  edited). No DB/matching/booking/consent or env changes.
- **Suggestions — LAZY per-tier reveal + LinkedIn (no scoring change).**
  Supersedes the interim "pre-compute top-15" approach. The manual **"Refresh
  suggestions" button is removed** (cache still auto-invalidates on request edit
  and recomputes when >24h stale). Tiers are computed **on demand** to save AI
  tokens: opening a request's suggestions computes only the **top 5**; **"Show
  next 5"** computes the next tier (ranks 6–10, then 11–15) on click with a brief
  loading state ("Finding more…"). `findMatches` gained an **`excludeIds`** option
  (filters the pool) so each tier returns the genuinely next-ranked 5 over the
  SAME pool with the SAME scoring (non-repeating; not a re-roll). `get-matches.ts
  getSuggestionTiers(requestId, wantTiers)` computes only the missing tiers, capped
  at **`MAX_TIERS=3`** (≤15). **Per-tier cache:** `request_suggestions_cache.results
  = { tiers: [{source,matches}, …] }`; the row's `computed_at` is the GENERATION
  (tier-0) time used for 24h staleness + the "as of" label and is NOT bumped when a
  later tier is appended. So re-opening within the window shows already-computed
  tiers (incl. previously revealed ones) WITHOUT recomputing/re-charging; editing
  the request deletes the row → resets to "top 5 only"; >24h recomputes a fresh
  generation. Edge cases: a partial/empty tier (pool exhausted) hides the button
  with "No more matches to show"; <5 total shows what exists with no button.
  `SuggestionsPanel` flattens revealed tiers into one scrolling list; Invite works
  from any tier. Each card still shows a small **LinkedIn** link when
  `learner.linkedin_url` is present, **HIDDEN for anonymous-mode learners**
  pre-booking (null in `toMatch`, consistent with `displayNameFor`); `linkedin_url`
  is in the pool select + `Learner`/`EnrichedMatch`/`UiMatch`. No
  scoring/booking/consent/DB/env changes.
- **Fix — Google sign-in for users not yet in the DB (resolve-or-create).**
  Migration `0023_signin_resolve_or_create.sql` rewrites `claim_learner_row()` +
  `ensure_my_learner_row()` (signatures unchanged). Root cause of the
  "We couldn't set up your profile" screen: the email was resolved ONLY from JWT
  claims (often NULL for Google) → the function returned no row, and matching was
  case-sensitive while imported emails are lowercased. Now a shared
  `_caller_email()` resolves the email **authoritatively from `auth.users`**
  (fallback to JWT claims) and normalizes it (lower+trim); matching is
  **case-insensitive** on a trimmed email. Behavior: already-linked → return
  existing (idempotent); else case-insensitively match an unclaimed imported row
  → claim it; else **CREATE** a fresh row (status 'unclaimed', consent 'pending',
  participation_mode 'named', normal matchability defaults, name from the Google
  identity) — "email not found" is the create-and-onboard path, NOT an error.
  Race-safe via the existing `UNIQUE(auth_user_id)` (+`UNIQUE(email)`): a
  concurrent create trips `unique_violation`, caught + the now-existing row is
  re-read/claimed (no new uniqueness guard needed). `/onboarding` now logs the
  real cause and reserves the friendly screen for GENUINE failures (DB
  unreachable / email owned by another account); a normal new user never reaches
  it. No app RPC-call changes; no matching/consent/onboarding-step changes; no
  env changes. (Apply migration 0023 to stage.)
- **First-sign-in race fix + onboarding country/timezone + required LinkedIn.**
  (1) **No more error-screen flash:** sign-in bootstrap now resolve-or-creates the
  learner row and AWAITS it BEFORE routing. `lib/account-setup.ts ensureLearner`
  calls `ensure_my_learner_row` (retries once) + reads status; **Home**
  (`app/home/page.tsx`) runs it first — on genuine failure renders a friendly,
  self-retrying **`SetupPending`** card (`app/home/setup-pending.tsx`,
  "Setting up your profile…", never the scary error), else routes:
  `needsOnboarding(status)` (status≠'active') → `/onboarding`, else Home. Because
  the row is created at Home before the redirect, `/onboarding` renders the form
  directly (no flash, no manual refresh). `/onboarding` keeps an idempotent ensure
  safety-net for direct visits and now shows `SetupPending` (not the error) on the
  rare genuine failure (+ logs the cause); mode (create vs review) derives from
  `status`. (2) **Country + timezone constrained** via the shared geo module
  (`app/request/timezone.ts`: `PILOT_COUNTRIES` [India, United States],
  `US_TIMEZONES` [PST/CST/EST], `INDIA_TIMEZONE`, `timezonesForCountry`,
  `isTimezoneConsistent`): the onboarding/profile form shows a 2-option country
  select; India auto-sets IST (fixed, no other option), US shows a PST/CST/EST
  dropdown (friendly labels, stores IANA); switching country snaps/clears the
  timezone so a US profile never keeps a stale IST. (3) **LinkedIn URL required**:
  a validated field (`app/onboarding/linkedin.ts normalizeLinkedIn` — must be a
  linkedin.com/in|pub/<handle> URL; normalized to https), prefilled for imported
  learners, stored on `learner.linkedin_url` (the field suggestion cards use).
  **Authoritative validation server-side:** the form now saves via the
  `saveProfile` server action (`app/onboarding/actions.ts`) which re-checks
  country∈pilots, timezone-consistency, LinkedIn, and required fields before the
  own-row update (status→'active'). No DB schema change (linkedin_url/status
  already exist) — **no new migration**; no matching/consent/booking changes; no
  env changes. Anonymity rule for LinkedIn on cards unchanged (display logic).
- **Magic-link (passwordless email) sign-in alongside Google.** Any email can now
  join. `app/sign-in-button.tsx` offers **Continue with Google** OR an email field
  + **Send me a sign-in link** (`supabase.auth.signInWithOtp`, email normalized
  trim+lowercase, `emailRedirectTo` → `/auth/callback`), with a **"Check your
  inbox"** state (resend / use a different email) and friendly invalid-email
  validation. `app/auth/callback/route.ts` now handles BOTH `?code=` (Google +
  same-device PKCE magic link → `exchangeCodeForSession`) AND `?token_hash=&type=`
  (cross-device magic link → `verifyOtp`), then redirects to `/home` — which runs
  the **existing** `ensureLearner` resolve-or-create-and-route (no duplication;
  both methods share one setup/routing path). **One account per email:** the
  resolve-or-create keys on the normalized `auth.users.email` (case-insensitive),
  and `learner.email` is UNIQUE — so the same email via either provider reaches
  the SAME learner row and never creates a duplicate (the unique constraint blocks
  a second row even in a conflict; no silent duplicate). Relies on Supabase
  **automatic identity linking** (one auth user per confirmed email) so Google +
  magic link share one `auth.uid()`. Landing page shows a friendly `?error=auth`
  notice on a bad/expired link. **Magic-link emails are sent by Supabase Auth**
  (separate from `lib/email`'s Gmail transactional path; the built-in sender is
  rate-limited — custom SMTP recommended for production). App transactional email
  + calendar invites (`lib/email` / `lib/calendar`) are UNAFFECTED, still deliver
  to any inbox, and `EMAIL_REDIRECT_TO` / `CALENDAR_TEST_MODE` test routing is
  unchanged. NO matching/booking/consent changes; NO new migration; NO app
  env/key changes (Supabase dashboard config required: enable Email provider, add
  redirect URLs, keep identity linking on).
- **Admin panel — Step 1 (read-only monitoring + admin management; NO
  intervention).** Migration `0024_admin.sql`: adds `learner.is_admin` (bool,
  default false; partial index) — chosen over a separate table since everything
  keys off learner and the resolve-or-create flow yields one row per email. Seeds
  the **protected first admin**: flags (or creates a pending placeholder for)
  `new-programs@interviewkickstart.com` so they're admin on sign-in (idempotent).
  Adds `admin_audit_log` (admin_learner_id, action, target_type/id, detail jsonb,
  created_at; RLS on, NO policy → service-role only) + helpers `is_admin(uuid)` /
  `is_admin_current()`. **Server-side gate** `lib/admin/guard.ts`: `getAdminContext`
  reads the caller's OWN learner row (own-row RLS) and checks `is_admin`;
  `requireAdmin()` **404s** any non-admin/signed-out caller (used in the admin
  **layout**, so it covers every `/admin/*` route), `requireAdminAction()` guards
  the server actions. `/admin` is added to nav `BARE_PREFIXES` so the learner shell
  never renders it and it's absent from learner nav. **Admin reads** use the
  service-role admin client (`lib/admin/data.ts`) but ONLY behind the gate —
  regular-user RLS is NOT broadened; admins see **real identities even for
  anonymous learners** (deliberate, logged exception; `displayNameFor` for
  non-admins is unchanged). Pages (own chrome via `app/admin/layout.tsx` +
  `admin-nav.tsx`): `/admin` dashboard (learner/request/session/invite/feedback
  counts, reliability-tier distribution, disputes, recent sessions/requests/
  sign-ups), `/admin/learners` searchable directory, `/admin/learners/[id]`
  read-only detail (profile/reliability/requests/sessions/feedback), `/admin/
  moderation` (moderation_log; notes AI token usage is console-logged not yet in
  DB). **Admin management** `/admin/admins` (+ `actions.ts grantAdmin`/`revokeAdmin`,
  service-role behind gate): grant by email (creates a pending placeholder if no
  row), revoke — guardrails enforced server-side: the protected email can't be
  revoked, and the **last admin** can't be revoked. Every identity view (dashboard/
  directory/learner-detail/moderation/admins) and every grant/revoke writes an
  `admin_audit_log` row via `lib/admin/audit.ts`. **Intervention (cancel/suspend/
  resolve/edit) is deferred to Step 2.** No matching/booking/consent changes; no
  app env/key changes (reuses SUPABASE_SERVICE_ROLE_KEY). (Apply migration 0024.)
- **Admin panel — Step 2 (intervention powers).** Migration
  `0025_admin_intervention.sql` adds `learner.suspended`/`suspended_at`/
  `suspended_reason`/`suspended_by_learner_id` (soft, reversible) + a BEFORE
  INSERT `trg_request_not_suspended` trigger (raises `account_suspended`). SECURITY
  DEFINER admin functions, each gated on `is_admin(auth.uid())` AND guarded
  server-side (the protected `new-programs@interviewkickstart.com` can't be
  suspended/removed; no self-target; never remove the **last admin**):
  **`admin_cancel_session`** (same atomic cancel as `cancel_session` — frees slot,
  reopens request, admin-attributed reason; notifies BOTH via
  `notifyAdminSessionCancelled`), **`suspend_user`** (cancels their scheduled
  sessions [free slot + reopen the other's request] + cancels pending invites both
  directions, sets suspended; does NOT close their requests so unsuspend restores
  them), **`unsuspend_user`**, **`admin_remove_user_anonymize`** /
  **`admin_remove_user_erase`** (REUSE the existing `_leaver_cleanup` +
  `_scrub_identity` helpers — same deletion path as the self-service
  anonymize/erase — plus `is_admin=false`), **`resolve_dispute`** (assign no-show
  to a participant or confirm no-fault; clears `outcome_disputed`; reuses
  `recompute_reliability` for both). **Suspended gate**: `lib/consent.ts
  requireConsent` now also returns `account_suspended` (so every participating
  server action that already gates consent blocks suspended users); clients show a
  friendly notice via `lib/consent-redirect.ts` (`SUSPENDED_MESSAGE`); the create
  form catches the trigger's `account_suspended`. Server actions
  (`app/admin/actions.ts`: `adminCancelSession`/`suspendUser`/`unsuspendUser`/
  `removeUserAnonymize`/`removeUserErase`/`resolveDispute`) call the RPCs under the
  admin's session, do best-effort calendar-cancel + email after commit, and write
  an `admin_audit_log` row (with reason). UI (all behind the Step-1 gate, each with
  required reason + confirmation, destructive removes need a type-`REMOVE` step):
  learner detail → suspend/unsuspend + the two remove options + per-scheduled-
  session admin cancel; new `/admin/disputes` (+ nav tab) lists `outcome_disputed`
  sessions with the resolver; suspended/removed badges in the directory + detail.
  No matching/booking/consent-internal/deletion-internal changes — only admin-
  authorised CALLS of the existing safe functions. No app env/key changes (reuses
  SUPABASE_SERVICE_ROLE_KEY + GMAIL_*/calendar). (Apply migration 0025.)
- **Admin entry point + badge in the shell (UI-only, admins only).** The root
  `app/layout.tsx` now selects `is_admin` on the caller's own row (same
  server-side check as Step 1; reuses the existing own-row read — no extra query,
  no flicker) and passes `isAdmin` to `AppShell`. When true, the shell shows an
  **Admin** nav item (`AdminIcon`) → `/admin`: on desktop below the 5 destinations
  (separated, active-highlight on `/admin`), on mobile in the **top-bar profile
  area** (not the bottom tabs). A small, subtle **Admin** badge sits by the
  user's name in the sidebar user area, beside the mobile Admin link, and next to
  the title on `/settings` (which also reads `is_admin`). All of it renders ONLY
  when the server-side admin check passes — non-admins see none of it. Pure
  convenience: `/admin` routes/actions/fetches stay server-side gated exactly as
  Step 1 (a non-admin visiting `/admin` still gets a 404). No logic/migration/env
  changes.
- **Phase-1 onboarding-CSV importer (staging).** Standalone CLI
  `scripts/import/import-onboarding.ts` (run by hand; NOT wired into the app)
  populates the STAGE `learner` table from the real onboarding export at
  `scripts/import/onboarding.csv` (~4,021 rows, 50 cols, messy). Matches columns
  by HEADER NAME (one editable `HEADER_TO_FIELD` map); reuses the shared geo
  module (`app/request/timezone.ts` — `PILOT_TIMEZONES` + `countryForTimezone`).
  Transforms: (1) dedups by normalized email, keeping the latest `Submitted At`;
  (2) normalizes the many messy timezone spellings → the four pilot zones
  (tolerant IST/India matcher incl. GMT+5:30 variants; Pacific/Eastern/Central;
  Mountain + every other zone = out of scope); (3) resolves country → India / US
  (explicit if it maps, else inferred from a supported timezone; the resolved
  zone uniquely fixes the country; non-pilot country dropped; unplaceable
  dropped); (4) maps the rest onto the existing learner schema keeping text/ranges
  as-is where the column allows (domains stay RAW free-text for the later
  Onboarding agent; "L5" kept). **Schema-forced exception:** the integer columns
  `total_experience_years`/`primary_domain_years` get the range LOWER BOUND
  ("7-10 years"→7, "20+"→20, None/Internships→0, "Rather not say"→null);
  `language_skill` = leading 1–4. **Inclusion rule:** keep only a learner with a
  resolved country+timezone AND a primary domain + ≥1 experience/role/skill
  signal; else dropped. **NEVER imports** the sensitive bucket-(B) columns
  (salary, US work auth, gender, race, veteran) or the internal LMS/system
  columns — they aren't even read. New learners are created `status='unclaimed'`,
  `consent_status='pending'`, `participation_mode='named'`, `suspended=false`,
  normal cold-start matchability, `linkedin_url` set; existing rows (by email)
  get only PROFILE fields refreshed — account state (status/consent/mode/
  suspended/auth_user_id) is never clobbered. **Dry-run by default** (parse +
  transform + print summary [total; dups collapsed; dropped-by-reason; final
  count; country/timezone/top-domain distribution] + write a dropped-rows report
  `onboarding-dropped.csv` and, when any, a `onboarding-conflicts.csv` of rows
  whose stated country disagreed with the resolved timezone — kept, country set
  from timezone); **`--commit`** upserts by email in batches (idempotent). Env
  (STAGE, server-side only): `NEXT_PUBLIC_SUPABASE_URL` +
  `SUPABASE_SERVICE_ROLE_KEY`. Onboarding agent + production import are later;
  no app/matching/consent/schema/env changes.
- **Staging dummy cleanup.** Standalone CLI `scripts/import/remove-dummies.ts`
  (run by hand; STAGE only) removes ONLY the original ~60 seed/dummy learners
  while keeping all CSV-imported real learners. Dummies are identified SAFELY
  from the seed email set read from `scripts/seed-data/dummy_learners.csv` (a
  learner is a dummy only if their email is in that set) — never
  "everything-except-a-keep-list"; if the seed file can't be found it STOPS
  instead of guessing. Three real accounts are always excluded even if present in
  the seed set: `new-programs@interviewkickstart.com`,
  `adil.panwar@interviewkickstart.com`, `panwaradil@gmail.com`. Removal REUSES
  the existing deletion logic's graceful unwind — the SECURITY DEFINER helper
  `public._leaver_cleanup(p_leaver)` (0022) per dummy (frees slots, reopens the
  other party's request, cancels invites) — then HARD-DELETES the dummy rows in
  dependency-safe order (feedback → session → invitation → request[cascades
  slot/request-invites/suggestions] → learner[cascades profile/reliability];
  nullable audit/no-show pointers cleared first) so seed rows are physically
  gone, not left as anonymized skeletons. Dry-run by default (lists exactly which
  learners would go + per-table dependent counts + flags any session/invitation a
  dummy shares with a real/protected account + confirms the protected three and
  all non-seed learners are NOT in the delete set); `--commit` executes;
  idempotent. Env (STAGE, server-side): `NEXT_PUBLIC_SUPABASE_URL` +
  `SUPABASE_SERVICE_ROLE_KEY`. After `--commit`, staging holds the real imported
  learners + the three real accounts only. No app/matching/consent/schema/env
  changes.
- **Onboarding-agent batch runner (extended; staging normalization).** Extended
  `scripts/run-onboarding-agent.ts` (REUSES `lib/agents/onboarding` + the
  prompt; no rebuild) to normalize the imported real learners' raw CSV profiles
  into the clean fields matching uses, in **resumable batches**. Default + `--limit N`
  process only `normalized_at IS NULL` learners oldest-first, so `--limit 100`
  does the next 100 and re-running does the *next* 100; **`--all`** does the whole
  un-normalized remainder; **`--redo`** ignores `normalized_at` and re-processes
  EVERYONE (used to re-normalize the whole base onto a new taxonomy/prompt).
  Idempotent — normalized learners are never re-processed or
  re-charged. **Resilience at scale:** each learner keeps the agent's
  validate→retry→deterministic-fallback (a messy profile falls back and is stored,
  final, so it can't crash the batch); a small **additive** extension to
  `lib/agents/onboarding.ts` (`NormalizeResult.failure_kind` + `classifyFailure`;
  the lib is script-only, NOT used by the app) lets the runner tell a *messy-data*
  fallback (store, final) from a *transient* API failure (429/5xx/network) — which
  it **retries with exponential backoff + jitter** and, if still failing, **skips
  (leaves un-normalized) and reports** so a later re-run retries it. Gentle pacing
  between calls + a **circuit-breaker** (aborts after N consecutive failures,
  saving progress) keep a big run under rate limits and stop a doomed run.
  **Cost reporting:** clearly-labelled gpt-4o-mini pricing constants
  (`USD_PER_1M_INPUT`/`OUTPUT`); the final summary prints input/output/total
  tokens, estimated USD, a per-AI-success-learner token+cost average, the
  remaining un-normalized count, and a finish-cost projection — so a 100-learner
  test batch projects the full ~3,415 run. Reads STAGE
  `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` + `OPENAI_API_KEY`
  (server-side only). Standalone; staging only; no app/matching/consent/schema/env
  changes (OPENAI_API_KEY stays local, not on Vercel).
- **Canonical primary-domain taxonomy (system-wide).** Introduced a single
  source of truth `lib/domains` exporting the canonical list (18 real domains +
  `other`) as stable machine values + human labels, plus helpers `isValidDomain`,
  `domainLabel`, `domainDisplay` (label for any canonical OR legacy raw value),
  `toCanonicalDomain` (deterministic keyword map of raw text/titles/old taxonomy →
  canonical, null if nothing fits; identity on an already-canonical value) and
  `canonicalOrOther`. **No other hardcoded domain list remains anywhere** (the
  onboarding form, both request forms, the dummy importer, the prompt, and the
  old `prompts/onboarding-agent.v1` 8-value taxonomy are all superseded). **No
  migration needed** — `learner.primary_domain/secondary_domain/role_domain/
  target_domain` and `request.role_domain` are already `text`; we just store
  canonical machine values. **Onboarding agent → canonical:** new prompt
  `prompts/onboarding-agent.v2.ts` (built FROM lib/domains; `OnboardingOutputSchema`
  domains are `z.enum(DOMAIN_VALUES)` — validated, never free text; "Other" only
  when nothing fits; includes mapping guidance for common real values like
  TPM/PM→technical_program_project_management, BI/Data Analyst→data_analysis_
  business_analysis, ML/AI→ml_engineering, SRE→site_reliability_engineering,
  Security→cyber_security, QA/Test→test_qa_engineering, Embedded→embedded, SWE→
  backend/full-stack by context). `lib/agents/onboarding.ts` imports v2; its
  deterministic fallback now maps via `canonicalOrOther`/`toCanonicalDomain`. The
  **runner** (`run-onboarding-agent.ts`) writes the canonical primary/secondary/
  role domains BACK to the learner columns (not just `normalized_profile`) and its
  **`--redo`** flag re-normalizes ALL learners (incl. the ~100 already done under
  the old scheme) onto the new vocabulary; resumable/cost-reporting behavior kept.
  **Matching** (`lib/matching`): new `candidatePrimaryDomain`/`candidateRoleDomain`
  read the canonical value (normalized_profile first, else `toCanonicalDomain` of
  the raw column) and `score.ts` compares CANONICAL values on both sides
  (request.role_domain run through `toCanonicalDomain` too) — so the same domain
  always matches even for not-yet-normalized/legacy rows; **weighting unchanged**
  (domain stays the highest-weighted signal), only the compared values are now
  consistent. The AI matching input sends canonical **labels**; match `domain` is
  the canonical value, labelled in the card. **Request form (create + edit)** and
  the **onboarding/profile form** are now canonical-label dropdowns storing machine
  values (stored values resolved to canonical on load; `saveProfile` coerces/
  validates to canonical server-side). **Profile/admin/board/invitations/sessions/
  matches displays** render `domainDisplay(...)` (canonical label, legacy values
  resolved on read). Existing learners/requests with old/dummy domain values still
  resolve via read-time `toCanonicalDomain` until the re-normalization run rewrites
  their columns. No consent/booking/schema/env changes.
- **Required-field markers (app-wide, UI-only).** Required form fields now show a
  red asterisk on the label + a subtle "* indicates required" note near the top of
  multi-field forms, via shared design-system components `components/ui/field.tsx`
  (`RequiredMark`, `RequiredNote`, `FieldLabel`) — defined once, reused everywhere
  (no per-form hand-rolled asterisks). **Accessibility (not color-only):** required
  inputs carry `aria-required` (and `required` where applicable); the asterisk is
  `aria-hidden` so screen readers learn required status from the input, not the
  glyph. Markers reflect ACTUAL validation — audited per form; optional fields are
  left unmarked. **Marked:** Onboarding (full name, country, timezone, LinkedIn,
  primary language, primary domain — its local Field/Text/SelectField gained a
  `required` prop); Request create + edit (topic, interview types, availability —
  NOT role/domain, level, target company, description, sessions, which are
  optional); Feedback (rating only — the four written fields are optional); Cancel
  session (reason — added a real label); Delete account (type-DELETE confirm);
  Sign-in email (sr-only label, so `required`/`aria-required` only, no visible
  asterisk); Admin grant-admin email, dispute reason, suspend/remove reason +
  type-REMOVE. **Discrepancies found (validation unchanged, marked per real
  status):** the request forms' role/domain + level are optional (not required as
  one might assume); feedback written fields are optional (only the rating blocks);
  the report-outcome note is optional (dropped if flagged) so it is NOT marked.
  **Deliberately not asterisked (selection/choice flows with no labeled required
  text field; button-gating already enforces):** reschedule + reconfirm (pick a
  slot/start), the consent screen's conditional Code-of-Conduct checkbox, the
  privacy participation toggle, and per-window availability sub-pickers (the
  Availability group label carries the asterisk instead). Single-field inline
  confirmations show the asterisk without the redundant top note. No logic, data,
  validation, schema, or env changes.
- **Availability windows: minimum 1 (was 3), up to 5.** `MIN_WINDOWS` in
  `app/request/availability.ts` is now **1** (max stays 5). A request is valid
  with a single window; the create form starts with ONE empty window (was three);
  the shared `AvailabilityWindows` picker (already prop-driven by
  `minWindows`/`maxWindows`) shows "+ Add another window" until 5 and allows
  removing down to 1 (never 0). Both forms' helper labels now read "Availability —
  add at least one window (up to 5)…" and availability stays a REQUIRED field
  (asterisk kept; ≥1 enforced). Server-side: the edit path's SECURITY DEFINER
  `apply_request_slot_changes` count check changed 3→1 via migration
  `0026_min_one_window.sql` (re-creates the 0018 function verbatim except
  `v_n < 1 or v_n > 5`); the create path inserts slots client-side under RLS and
  is gated by the form. **Per-window rules unchanged** (≥90 min, end>start,
  future, 15-min increments). **Independent of `max_sessions`** (1–3): window
  count (1–5) and session cap are separate; "one window = one booking" unchanged.
  Existing 3-window requests are unaffected. (Apply migration 0026 to stage.)
- **Production schema cutover script.** `scripts/cutover/production_schema_all.sql`
  concatenates ALL 26 migrations (0001..0026) in strict numerical order — SQL
  verbatim, only traceable `-- ===== NNNN_name.sql =====` headers added — for
  one-shot application to the fresh PRODUCTION Supabase project via the dashboard
  SQL editor. Verified each migration body appears verbatim and in order.
  **Prereqs:** run in a Supabase project (tables FK `auth.users`); enable
  **pg_cron** first (REQUIRED — 0019 calls `cron.schedule`/`unschedule`; the
  unschedule is wrapped in `do/exception` so it's safe on an empty DB); keep
  **pg_net** enabled per the brief though no migration references it;
  `gen_random_uuid()` is core (no extension). Run the whole file once (editor wraps
  it in a transaction → all-or-nothing). **Data:** the ONLY apply-time write is
  0024's idempotent REAL bootstrap admin (`new-programs@interviewkickstart.com`);
  NO dummy seed/removal is included (production gets real data via the importer
  later). In-function DELETEs (0022/0025) + one-time data-fix UPDATEs are no-ops on
  an empty DB. Superseded functions (e.g. `apply_request_slot_changes`
  0014→0018→0026) end on their latest definition — same end state as staging.
  It's a one-shot cutover (creates tables/columns), not re-runnable on an
  already-applied DB. No app/env changes; nothing was run.
- **Admin dashboard scale fix (1,000-row cap).** The admin views silently capped
  at PostgREST's default 1,000-row fetch, so the dashboard showed ~1,000 learners
  for a ~3,415-row DB. Fixed in `lib/admin/data.ts` (admin-only; no data/migration/
  matching/booking/consent/env changes). **Dashboard headline counts** now come
  from TRUE `count: 'exact', head: true` queries instead of `rows.length` of a
  capped fetch: learner total + participation breakdown (anonymous/none counted,
  named = total − those), request open/closed/expired (open-status split by
  `expires_at`), and the reliability-tier distribution (per-tier counts; New =
  total − the four scored tiers). `countWhere` now selects `*` (works on
  `reliability`, which has no `id` column). Session/invitation/feedback counts
  already used real counts (unchanged). **Learner directory** (`listLearners` +
  `/admin/learners`) is now PAGINATED (`DIRECTORY_PAGE_SIZE`=50, `.range()` per
  page) with a true filtered `count: 'exact'` total and URL-driven Prev/Next
  (`?q=&page=`); search (name/email ilike) runs server-side across the FULL set
  (and feeds the count), so any learner is reachable — not just the first 1,000.
  Per-page reliability tier + completed-session counts are scoped to the page's
  learner ids (no full-table fetch). Recent-activity (12), moderation log (100),
  and disputed-sessions lists are intentional recent/rare views, left as-is. Admin
  gate, audit logging, and Step 1/2 functionality unchanged.
- **Repo hygiene pass (safe/additive only).** Added a proper `README.md`
  (overview, stack, architecture pointer to the brief, prerequisites, the required
  env vars by NAME with the local/staging/production split + `.env.production.local`
  convention, run/deploy/migrations, staging-vs-production, admin panel + protected
  first admin, and a SAFETY section) and `scripts/README.md` documenting every
  operational script (importer, onboarding-agent runner, dummy removal, legacy
  one-time fixes, matching harness, cutover SQL) with the dry-run/`--commit`
  convention and which env file to use. Hardened `.gitignore`: `.env*` with a
  `!.env.example` negation, `scripts/import/*.csv` + `scripts/seed-data/*.csv`,
  more OS files, and local credential patterns (`*.key`/`*.p12`/`*.pfx`/
  `*-credentials.json`); added a values-free `.env.example`. **Secret/PII scan
  (working tree + full git history): CLEAN** — no env file, real onboarding CSV,
  report, or key value was ever committed (history only contains the WORD
  "service_role" in docs/comments + the env-var name); local `.env.local`/
  `.env.production.local`/onboarding CSV/reports exist on disk but are correctly
  ignored. Only tracked data file is the fabricated `scripts/seed-data/
  dummy_learners.csv` (not sensitive; left tracked, reported as optional clutter).
  No source files moved/renamed/deleted; nothing untracked (no sensitive tracked
  files existed); app behavior unchanged.
- **Fix — request silently lost to the consent gate.** Symptom: a learner who
  hadn't consented yet filled in `/request/new`, clicked Post, and the request
  never appeared — the DB trigger `enforce_request_consent` raised
  `consent_required`, the form quietly pushed them to `/consent` (no "not saved"
  message, typed input lost), and after agreeing they landed on `/dashboard`, not
  back on the form. Fix: (1) `/request/new` now runs the existing
  `requireConsent()` BEFORE rendering the form and redirects un-consented learners
  to `/consent?next=/request/new`; (2) `/consent` accepts a `?next=` return path —
  **same-site paths only** (`safeNext`, strict regex; anything else → `/dashboard`)
  — used both when already consented and after choosing (`ConsentChoices` `next`
  prop); (3) the form's submit-time `consent_required` fallback also returns to the
  form. Other `maybeConsentRedirect` callers still go to `/consent` → dashboard
  (button actions, no typed input lost). No DB/migration/env changes.
- **Fix — time edit left a ghost window + locked Delete.** A time change
  (`apply_request_slot_changes`) marks the old windows `closed` and inserts new
  `open` ones. The My Requests card showed ALL slots (so the replaced window still
  appeared) and treated any non-`open` slot as booked (so Delete became "Delete
  locked" with nothing booked). Fix: `request-card.tsx` shows only `open`/`booked`
  windows (same rule as the edit page) and locks Delete only for a `booked` slot;
  `request-actions.tsx`'s pre-delete re-check blocks only on a `booked` slot OR any
  `session` row on the request (session.request_id has no ON DELETE action, so the
  DB refuses the delete anyway — this replaces a raw FK error with a plain message,
  incl. the needs_reconfirmation case the old over-broad lock used to hide). No
  DB/migration/env changes.
- **Fix — speed + full learner pool for matching.** Root cause of the 2–4s
  pages / ~11–15s post, delete and suggestions: Vercel ran the server code in
  `iad1` (Washington DC, the default) while the Supabase DB is in
  `ap-northeast-1` (Tokyo), so every DB round trip crossed the Pacific and pages
  make many in sequence. New `vercel.json` pins functions to `hnd1` (Tokyo).
  Matching also downloaded the whole learner table on every My Requests load and
  every suggestions tier, and PostgREST's 1,000-row cap meant it only ever saw
  the first 1,000 of ~3,400 learners. New `lib/matching/pool.ts` applies the
  hard eligibility rules IN SQL (mirror of `filterEligible`, which still runs
  after it — keep both in sync) and reads all pages; `counts.ts` now uses exact
  SQL counts (at most two: cross-country yes/no) instead of downloading rows;
  `findMatches` uses the paged eligible pool (`poolSize` = that pre-filtered
  pool) and looks up reliability in 200-id batches (no giant URL). "Potential
  matches" numbers and suggestions now reflect the full learner base.
- **Fix — test-pass polish.** Levels show as labels (`staff_plus` → "Staff+")
  everywhere via shared `app/request/levels.ts` (both forms reuse it; unknown →
  hidden). My Requests confirms an edit ("Your changes have been saved." on
  `?updated=1`). Home no longer says welcome twice on first run (header
  "Welcome, Name"; card heading "Get started in three steps"). Suggestions stay
  sorted by score across "Show next 5" batches (each batch is a separate AI pass,
  so a later card could outscore #1). Matching prompt `matching-agent.v3` (= v2 +
  rule: rationale must not contradict itself, e.g. "junior … 7 years"; plain-word
  seniority). Scrambled imported names (`v1:…==`, still encrypted in the source
  export) are treated as no name by `readableName()` in `lib/display-name.ts`
  → "IK Learner" in suggestions, and onboarding offers the Google name instead.
  Real fix for those names is a clean re-export + re-import (data task). No
  DB/migration/env changes.
- **Fix — don't suggest learners who can't be reached; scrambled-name check.**
  Since late Nov 2025 the onboarding export's email + name are encrypted by
  Uplevel (`v1:…`); 2,435 of the 3,420 imported learners (admin directory search,
  2026-12-08) were stored that way, and the importer lowercased them (so they
  can't be decrypted from our copy either). Such a learner can't claim their row
  on sign-in (claim is by email) and invite/booking emails go to the scrambled
  address. New rule 1c in `filterEligible` (`isReachable`, eligibility.ts) +
  its SQL mirror in `pool.ts`: a candidate must be signed in (`auth_user_id`
  set) OR have an email that isn't `v1:…`. Applies to suggestions and the
  "potential matches" count. Rows are kept (not deleted), and become matchable
  again as soon as real emails are re-imported. Also fixed `readableName()`
  in `lib/display-name.ts`: its regex had lost its backslashes in bc44abd
  (`/^vd+:…/`), so scrambled names still showed. No DB/migration/env changes.
- **Automatic AI profile summary for members + duplicate imported profiles
  hidden.** Learners who joined through the app never got the Onboarding agent's
  summary (the batch script only ran on the import), so partners saw no summary
  for them, and an import-era summary could override domains a member later
  changed. (1) New `lib/profile-summary.ts` `refreshProfileSummary(id)` runs the
  SAME agent (`lib/agents/onboarding`) for one learner and stores
  `normalized_profile` (+`basis:"member"`) / `normalized_at` via the service-role
  client; the member's OWN canonical domain picks are copied into the stored
  output (`withOwnDomains`) — the AI supplies seniority, summary, specialties
  only. Never throws; AI failure stores the agent's rule-based stand-in (tagged
  `failure_kind:"transient"` when the AI was unreachable). Triggered with Next's
  `after()` (runs after the response; never slows or fails the save) from
  `saveProfile` (first join + every later edit), and from Home as a catch-up when
  `summaryNeedsRefresh` (none yet / import-era summary / transient stand-in) —
  `ensureLearner` now also returns the stored summary. (2) Matching:
  `candidatePrimaryDomain`/`candidateRoleDomain` now prefer a column that already
  holds a canonical value (the member's pick, or the batch's written-back value —
  identical to the summary for imported rows) before the summary. (3) The batch
  runner now skips members (`auth_user_id` set) so `--redo` can't overwrite
  their domain picks. (4) New `lib/duplicate-profiles.ts`
  `retireDuplicateProfiles(keepId, linkedinUrl)`, also in `saveProfile`'s
  `after()`: unclaimed, non-admin, still-participating learners whose LinkedIn
  URL is the same profile (`linkedInKey` in `app/onboarding/linkedin.ts` —
  ignores protocol/www/country host/case/trailing slash/query/locale suffix;
  /pub/ keeps its full path) get `participation_mode='none'` (out of matching;
  data kept; reversible — `record_consent` resets it if the copy's real owner
  ever signs in and agrees), their pending invitations are cancelled (as account
  removal does), and an `admin_audit_log` row (`retire_duplicate_profile`,
  `admin_learner_id` null) records it. Nothing from the copy is shown to the
  member. `logAdmin` accepts a null admin for such automatic actions. Needs
  `OPENAI_API_KEY` + `SUPABASE_SERVICE_ROLE_KEY` on Vercel (already there for
  matching). No DB/migration changes.
- **UI — "Training" redesign, Batch 1 (look + Home/My Mocks/session/sign-in;
  NO logic changes).** Spec `docs/superpowers/specs/2026-12-09-training-redesign-design.md`,
  plan `docs/superpowers/plans/2026-12-09-training-redesign-batch1.md`. Replaces the
  warm teal look: IK blue `#1A6FD1` hero block + primary (dark theme primary
  `#4DA8F7`), navy sidebar `#0B1A2B` (both themes), neutral ink/greys; fonts via
  `next/font` — Bricolage Grotesque (`font-display`, `.num` tabular scoreboard
  numbers) + Inter Tight (UI); 6px radius, hairlines instead of shadows, 2px
  top-rules on stats; `{ik}` braces only in the wordmark. **Themes:** light +
  dark tokens in `app/globals.css` (`:root` / `:root[data-theme="dark"]`); Tailwind
  `dark:` remapped to `[data-theme=dark]`; `lib/theme.ts` boot script in `<head>`
  applies the saved `theme` cookie or the device setting before paint; sun/moon
  `components/nav/theme-toggle.tsx` in the sidebar, mobile top bar and landing.
  New primitives `components/ui/`: `HeroBlock` (+`heroLinkClass`), `Countdown`
  (15s shared clock via useSyncExternalStore, seeded with server time),
  `CountUp`, `Stat`, `WeekBars`, `DateBlock`; Button gains `inverse` (white on
  the blue block). Pure stats in `lib/training-stats.ts` (Monday weeks in the
  learner's tz, `weeklyCounts`, `weekStreak`, `average`, `countdownParts`,
  `serverClock`); `getHomeData` adds `serverNow`, `nextSession`, `avgRating`,
  `ratingCount`, `weekStreak`, `weeklyCounts` (all from existing reads). Home:
  blue hero = next booked mock with live countdown + Join (else the next action,
  or a first-run "Rep one" hero), scoreboard (mocks done / avg rating / weeks in
  a row — shown only once there's data) + 7-week bars, "Needs you" and "Also
  coming up" rows. My Mocks lists are rows with date blocks; session page gets
  the blue hero with countdown + Join. Landing = navy statement panel + sign-in.
  **Fixes bundled:** hand-raise card shows the proposed 90-min slot
  (`sessionEndIso`) not the whole window; "How did this go?" collapses to "Report
  a different outcome" once an outcome is recorded; feedback note no longer
  claims an email was sent; date-picker accent uses the theme blue; admin
  dashboard activity cards `min-w-0` (no phone overflow). No DB/env changes.
- **UI — "Training" redesign, Batch 2 (rest of the app; NO logic changes).**
  Request create/edit, onboarding and their pages moved off hard-coded
  gray/neutral/black/white/red classes onto tokens (fields `bg-surface` +
  `border-border-strong` + primary focus ring; errors `text-danger`; the old
  black pill submit is now the blue primary). Availability calendar popover is
  in-flow on phones (`relative … sm:absolute`) so its last row can't hide under
  the bottom tab bar. All page titles on `font-display`. My Requests card:
  display title, square status chip, signal strip as three scoreboard mini-stats
  (potential matches / want to practice / booked n/max). Suggestion cards: big
  rank "01", match score as a big blue number over the confidence badge. Shape
  sweep across app/ + components/: rounded-lg/xl/2xl → rounded-md, pills
  (rounded-full + px-) → rounded-sm, resting card shadows dropped (avatars, dots,
  progress tracks, toggles stay round). Admin chrome: navy header with the
  wordmark, Admin chip (the stale "Read-only monitoring" pill removed — admins
  can intervene since Step 2), theme toggle, scrollbar-less tab row; dashboard
  numbers on `.num`. Hero small text `--hero-muted` lifted to `#f1f7fe` (4.6:1 on
  the blue). Booking celebration copy "Booked. Rep locked in." (no emoji).
  Received-feedback stars in primary. Fixed the old `prefer-const` lint error in
  `app/onboarding/page.tsx`. No DB/env changes.
- **Interview types by role (request forms; no DB change).** Spec
  `docs/superpowers/specs/2026-12-10-interview-types-by-role-design.md`. The 6
  SWE-only types became a master list of 25 in `app/request/interview-types.ts`
  with `TYPES_BY_DOMAIN` (each canonical role → 3–5 types; Behavioral & leadership
  + Other always added) and `typesForDomain` (blank/unknown/other → all). New
  `InterviewTypePicker` chip component (selected types stay visible when the role
  changes; "Show all types") used by create + edit forms. Old codes kept with
  clearer labels; `domain_specific` no longer offered but still labelled. The AI
  matcher (`lib/matching/ai-score.ts`) and feedback polish (`app/sessions/actions.ts`)
  get readable labels. `interview-types.ts` imports `lib/domains` by relative
  `.ts` path so node scripts (via lib/matching) still run. Not a matching factor.
- **Feedback scorecard + profile form + small form fixes.** Spec
  `docs/superpowers/specs/2026-12-10-forms-scorecard-profile-design.md`.
  Migration `0027_feedback_scorecard.sql` (applied to production): nullable
  `feedback.skill_ratings` jsonb + `feedback.hire_signal` (CHECK strong_no|no|yes|
  strong_yes). `lib/feedback-rubric.ts` (`rubricFor(interviewTypes)` → ≤3 skills +
  Communication; `cleanScorecard` server validation; `HIRE_SIGNALS`). Feedback form
  = overall 1–5 + per-skill 1–5 (required) + optional hire signal + "What went
  well"/"What to work on next" (raw_strengths/raw_improvements; advice/overall no
  longer asked). `submitFeedback` stores the scorecard via the admin client after
  `submit_feedback` (no RPC change); session page reads it from `feedback` under
  `feedback_select_party`; `ReceivedFeedbackCard` shows n/5 + skill bars + hire chip.
  Profile: "Total work experience"; coding language optional for PM/TPM/EM/
  data-analysis (`needsCodingLanguage`, client + server; empty → null); language
  skill words; "Level of this role" dropdown (`RECENT_LEVELS`); education chips
  (`EDUCATION_OPTIONS`, comma-separated). Cancel reason quick-picks + optional note
  ("Other" needs a note); request "How many people can book this request?";
  stale "once reliability scoring is live" copy removed. Deferred: manager track
  for request level (touches matching seniority).
- **Fix — squeezed availability calendar on desktop.** Batch 2's popover had
  `w-max max-w-full`; on `sm+` it's absolutely positioned inside the ~144px
  date-field wrapper, so `max-width:100%` clamped the box to 144px while the
  294px calendar spilled out. Dropped `max-w-full` (phones stay in-flow and fit).
- **Home declutter + clear actions + AI interview types.** Home sections moved
  to `app/home/sections.tsx` (page composes them). Hero smaller (`HeroBlock`
  p-5/sm:px-7 py-6, title xl/2xl; countdown 4xl→6xl). Order: hero → Needs you →
  `QuickActions` (two big tiles: Post a request / Browse N open requests; hidden
  when the hero is the "Line up your next mock" one, which now carries both as
  real buttons incl. new Button `inverseOutline`) → `Scoreboard` (4 stats: mocks
  done, average rating, weeks in a row, reliability as `StatText` with a
  one-line meaning) + "Last 7 weeks" `WeekStrip` (dated tiles, count inside;
  replaces the lopsided `WeekBars`, deleted) → Also coming up. The bottom
  Discovery card is gone. `weekLabels` in `lib/training-stats.ts` + HomeData.
  Session page: propose-new-time + cancel grouped in one "Change of plans?"
  card (`ReschedulePanel bare`); a pending reschedule keeps its own card. My
  Requests: closed/past requests are compact `PastRequestRow`s. AI interview
  types: GenAI / LLM system design, Agentic AI & AI agents, Applied AI coding
  (LLM APIs, RAG), AI product sense — offered to ML, data science/eng,
  backend, full stack, cloud, PM, EM; rubric skills mapped. Stale "(once
  live)" reliability copy removed from reschedule. Live-check polish: the Help-a-peer tile says
  "No open requests right now" at zero; empty weeks in the strip are plain grey
  tiles (the dashed outline was near-invisible in dark mode).
- **Help page `/help` (public).** One page anyone can open signed out (proxy
  only refreshes the session; the page shows its own navy bar + Sign in when
  signed out, the normal shell when signed in). Sections: How it works (5
  steps), Your numbers (mocks done / average rating / weeks in a row +
  reliability points table and levels — mirrors 0019's weights), FAQ (11
  `<details>` items: time zones, 3 open requests / 7-day expiry / 1–3 people,
  window rules, anonymity, how suggestions work, reschedule/cancel, no-shows
  and disputes, missing invite, moderation, leaving/deleting, Code of
  Conduct), Behind the scenes (the 4 AI helpers with their guardrails + 5
  safeguards; also for explaining the pilot to leadership). Every rule mirrors
  the code — update the page when a rule changes. Links: sidebar "Help" (with
  Admin below it), "?" in the phone top bar, "See how it works →" on the
  sign-in page. New `HelpIcon`.
- **Speed pass (demo prep).** Measured live from India: warm pages ~0.6–1.1s
  (servers + DB in Tokyo; ~0.4s of that is distance), one page 21s after an
  idle spell (cold start; Vercel keeps no runtime logs on this plan, so not
  confirmed further). Fixes: (1) `loading.tsx` for Home, My Requests, Browse,
  My Mocks, Settings, session page and Post a request, built from
  `components/ui/skeleton.tsx` (`LoadingPage` with the real title, `HeroSkeleton`,
  `RowsSkeleton`, `Bar`) so a click shows the page outline at once; (2) the
  proxy (`utils/supabase/middleware.ts`) uses `getClaims()` instead of
  `getUser()` — still refreshes an expired session, but checks the token
  locally with the project's ES256 public key instead of calling the auth
  server on every request; pages still call `getUser()`; (3) calendar + emails
  in the learner actions (invite, confirm invite/hand-raise, decline
  hand-raise, raise hand, cancel, reconfirm, propose/confirm reschedule,
  request edits) and the feedback polish + email run in Next's `after()`, so
  buttons return as soon as the database commits (names/ids they need are read
  before `after()`). The Meet link / polished feedback land a few seconds
  later; "Retry" on the session page stays awaited. Admin + leave-the-platform
  actions unchanged.
- **Cancel only reopens on a partner cancel + owner "Close request".** Migration
  `0028_cancel_reopen_and_close.sql` (applied to production). `cancel_session`
  (same signature): the REQUEST OWNER cancelling closes the booked window and
  leaves the request as it is; the PARTNER cancelling frees the window and
  reopens a closed, unexpired request (as before). Returns `by_owner` +
  `request_open`; `cancelSession` uses them so the owner's email says "Your
  request is open again…" and the partner's email has no "slot freed" line
  (`sessionCancelled` gained optional `note`: undefined = old line for admin /
  leaver callers, null = none). New `request.closed_by_owner` +
  `close_my_request(request)`: owner-only, open requests only; closes the
  request + its open windows, cancels pending invites/raised hands (no email,
  like a fill); booked mocks untouched; refused while a session on it awaits
  reconfirmation. Trigger `trg_request_keep_owner_closed` stops any automatic
  reopen (cancel, admin cancel, suspend, leaver cleanup) of an owner-closed
  request. UI: My Requests card shows Delete only if the request never had a
  session (`getRequestSignals` → `hasSessions`), otherwise **Close request**
  (`closeRequest` in `app/request/actions.ts`). Help FAQ updated.
- **Pilot partners + private partner checks.** Migration
  `0029_pilot_partners_and_partner_checks.sql` (applied to production).
  (1) `learner.pilot_partner` (+`pilot_partner_at`, `pilot_partner_by_learner_id`),
  set only by admins: `setPilotPartner` in `app/admin/actions.ts` (service-role
  behind the gate; refuses removed/suspended/non-participating; audit actions
  `set_pilot_partner`/`unset_pilot_partner`). `findMatches` pins up to
  `PILOT_PIN_PER_TIER`=3 pilot partners per batch whose primary or role domain
  equals the request's canonical role_domain (not flagged; best score first;
  none when the request has no role) ahead of the AI-ranked rest, with a fixed
  rationale and no AI score; `EnrichedMatch`/`UiMatch.pilotPartner` → "IK pilot
  partner" badge on the card; `SuggestionsPanel` sorts pilot partners first,
  then by score. (2) `partner_review` (session, reviewer, partner, useful,
  reasons[] fixed codes, dont_match_again; one per reviewer per session; RLS:
  reviewer reads own only) written by SECURITY DEFINER `submit_partner_review`
  (participant + completed only; reasons/block only kept for "not useful").
  Session page shows `PartnerCheck` (private: Yes / Not really + reason chips +
  "don't suggest them to me again") for completed mocks not yet answered;
  action `submitPartnerReview` (consent-gated; no free text, so no moderation).
  Matching: a don't-suggest-again in EITHER direction removes the pair from
  each other's suggestions; `isFlaggedPartner` (`lib/partner-quality.ts`: ≥2
  not useful AND more than useful) applies a quiet −25
  (`WEIGHTS.NOT_USEFUL_PENALTY`, no reason tag) and blocks pinning. Admin:
  directory domain filter + "Pilot partners" filter + pilot/joined badges;
  learner page "Practice partner" section (toggle + check counts/reasons);
  dashboard "Practice partners" (pilot partners by domain, flagged list).
  Help FAQ + safeguards updated. Browse/raise-hand is not filtered by blocks.
- **Fix — admin date hydration error.** Admin pages each had their own `fmt()`
  using the formatting machine's time zone; the learner page's cancel-session
  list is a client component, so the server wrote UTC and the browser rewrote it
  in local time → React error #418. All admin pages now use `lib/admin/format.ts`
  `adminTime()` (fixed `timeZone: "UTC"`, labelled "… UTC"), identical on server
  and browser. No DB/logic changes.
- **Security — learners may only edit their own profile fields.** Migration
  `0030_lock_down_self_updates.sql` (applied to production). The `authenticated`
  role could UPDATE every column of its own learner row (incl. `is_admin`,
  `suspended`, `pilot_partner`, consent, `email`, `deleted_at`) and its own
  reliability score. Now column grants: learner = only the 20 fields
  `saveProfile` writes; request = only topic/description/role_domain/
  target_company/level/interview_types (edit form); none on reliability/profile.
  SECURITY DEFINER functions + the service-role client are unaffected. **Any new
  learner/request column a learner must edit directly has to be granted here.**
- **Peer cohorts + invite links.** Spec `docs/superpowers/specs/2026-12-11-
  cohorts-and-invites-design.md`, plan `docs/superpowers/plans/2026-12-11-peer-
  cohorts-and-invites.md`. Migration `0031_peer_cohorts.sql` (applied to
  production): `peer_cohort` (name, 8-char `join_code`, `link_active`), learner
  `peer_cohort_id` / `peer_cohort_joined_at` / `invited_by_learner_id` (not
  learner-editable; the legacy imported `learner.cohort` text is unrelated),
  `peer_cohort_invite` log (service role only), SECURITY DEFINER
  `join_cohort(code, by, move)` (inactive / needs_move / already_member; inviter
  recorded only if in the same cohort). Pure rules in `lib/cohorts.ts` and
  `lib/matching/cohort-order.ts` (checked by `scripts/checks/*.mts`, run with
  `node`). Join: `/join/[code]` (shell-less) — signed out → `join_intent` cookie
  (1h) + sign-in → Home → `/join/complete` (joins, clears cookie); signed in →
  Join / Move / Stay. One cohort at a time. Invite classmates (Home + Settings,
  `app/join/invite-classmates.tsx`): personal `?by=` link or ≤10 emails per
  rolling 24h (`inviteClassmates`, fixed `cohortInvite` template, `after()`).
  Suggestions: rank group = role match first, then own cohort → signed-in →
  imported (`compareSuggestions`, also used by `SuggestionsPanel`); cards show
  "Your cohort" / "Hasn't joined yet". Browse: own cohort's requests first
  (`sortBoardCohortFirst`). Admin: Cohorts tab (create, link copy/off/on/new,
  members + inviter), learner page Peer cohort (move/remove), directory cohort
  filter; audit view_cohorts / create_cohort / set_cohort_link /
  move_learner_cohort. Help FAQ updated. Cohort page "Cohort settings"
  (`cohort-settings.tsx`): **rename** (`renameCohort`; join link unchanged;
  audit rename_cohort from/to) and **delete** (`deleteCohort`; admin must type
  the exact name; members stay in the app but leave the cohort — FK set null +
  their joined date / invited-by cleared; invite log cascades; audit
  delete_cohort with member count). The cohort members table also has a
  per-member **Move to** dropdown (reuses `LearnerCohortSelect` →
  `moveLearnerCohort`; "No cohort" removes).
- **Pre-launch security + pilot fixes (2026-12-12).** Migrations 0032–0034
  (applied to production).
  **0032 `lock_down_function_access`:** every function in `public` used to be
  callable through the API by anyone, signed in or not (the Postgres default;
  no migration had revoked it), including two helpers with no caller check:
  `_scrub_identity` and `_leaver_cleanup`. Now signed-out callers can run
  nothing; signed-in members run only the app-facing functions; the internal
  helpers (`_scrub_identity`, `_leaver_cleanup`, `_caller_email`, `is_admin`,
  `recompute_reliability`, `recompute_reliability_all`,
  `complete_due_sessions`, `run_reliability_maintenance`) run only from other
  SECURITY DEFINER functions, pg_cron or the service role. **Every new
  function needs `revoke execute on function … from public, anon`** (and
  `from authenticated` if the app must not call it directly).
  **0033:** `update_request_details` / `apply_request_slot_changes` return
  `affected: [{id, booked}]` (learner ids only; they used to hand the caller
  each invitee's email and name). `notifyRequestUpdated` looks the emails up on
  the server. `get_my_incoming_handraises.proposed_start` is now the start the
  volunteer chose (`invitation.proposed_start`); it used to be the start of the
  availability window while `confirm_handraise` booked the chosen start. The
  raised-hand email shows the same 90 minutes.
  **0034:** `learner.is_test_account` (admin-set; not learner-editable) is a
  **test sandbox**: a test account only sees, and is only seen by, other test
  accounts. Enforced in `get_open_board`, `create_invitation`, `raise_hand`
  and in `lib/matching` (`pool.ts` + `eligibility.ts`; keep them in sync).
  **Suspended** learners are now hidden from suggestions and Browse, and can't
  be invited or have hands raised on their requests; `create_invitation` also
  refuses removed, non-participating and consent-declined invitees (reason
  `not_available`). Admin learner page: **Test account** toggle
  (`setTestAccount`; refused while the person has pending invitations or
  upcoming mocks; audit `set_test_account` / `unset_test_account`) and "test"
  badges. The six staff/test sign-ins are flagged; their old test activity was
  deleted on 2026-12-12 so pilot numbers start at zero.
  **Emails:** before a booking exists (invitation, raised hand, request-updated
  to pending invitees) names go through `displayNameFor(… revealed: false)`, so
  an anonymous member stays "IK Learner". An invitee who has never signed in
  gets the longer `invitationReceived({ neverJoined: true })`: what IK Peer
  Mocks is, sign in with this address, and reply to opt out (replies land in
  the GMAIL_SENDER inbox, which someone must watch).
  **Time zones:** the US list is Pacific, Mountain (Denver), Arizona (Phoenix),
  Central, Eastern (`US_TIMEZONES`; `countryForTimezone` follows it).
  **Small hardening:** `lib/safe-next.ts` `safeNextPath` (shared by `/consent`
  and `/auth/callback`: `?next=` may only be a path on this site);
  `retryCalendar` requires a participant of a scheduled session;
  `moderateRequestDescription` requires a signed-in learner and refuses text
  over 2,000 characters (both request forms cap the field at 2,000).
  **Dependencies:** next 16.5.1, eslint-config-next 16.5.1, zod ^4.6.7;
  `npm audit` is clean. Never run `npm audit fix --omit=dev` (it uninstalls
  the dev tools). Rule checks added under `scripts/checks/`: `test-accounts`,
  `timezones`, `invite-email`, `safe-next`.
- **Friendlier time pickers (no dropdowns; no DB change).** Spec
  `docs/superpowers/specs/2026-12-12-time-picker-design.md`, plan
  `docs/superpowers/plans/2026-12-12-time-picker.md`. **Booking** (Browse
  raise-hand, invitation confirm, reconfirm, reschedule): the radio list plus
  start dropdown became `SessionTimePicker`
  (`app/request/session-time-picker.tsx`): each free window is a block whose
  possible 90-minute starts are buttons; one tap picks window and start. Starts
  are every 30 minutes from the window's own start (`startChoices`), 8 show
  before "More times", and starts after midnight in the viewer's zone carry
  the weekday. `start-picker.tsx` and `validStarts` are gone. **Posting /
  editing a request:** `AvailabilityWindows` is now day buttons (today + 14
  days in the learner's profile time zone, `dayOptions`) then a part of the
  day (`DAY_PARTS`: Morning 8–12, Afternoon 12–5, Evening 5–9, Night 9–12) or
  "Other time" (start hour 6 AM–10 PM plus 1.5/2/3/4 hours); chosen free times
  are listed with a remove button; exact repeats and overlaps are refused
  (`overlapsAny`); parts that have already started are disabled
  (`startsBefore`). The create form starts with no free time and needs at
  least one. **Past midnight:** a free time may now run past midnight; in a
  `Window` an end at or before the start means the next day (`endsNextDay`,
  handled in `windowsToSlots` / `slotToWindow` round trip). All time rules are
  pure functions in `app/request/availability.ts`, covered by
  `scripts/checks/time-picker.check.mts`. `TimeChip` is the shared button.
  `react-day-picker` was removed. Also: `lib/app-url.ts` `appUrl()` strips a
  trailing slash from `APP_URL` (email buttons used to carry `//invitations`).
- **Three small fixes after the live test (2026-12-12; no DB change).**
  (1) A suggestion card remembers an invitation: `getSuggestionTiers` also
  returns `invited` (invitee learner id -> pending invitation id, read live
  under the owner's session; RLS already lets a learner see invitations they
  sent), `MatchCard` starts as "Invited / Withdraw" when its person is in it,
  and `SuggestionsPanel` keeps the list mounted (`hidden`) when collapsed, so
  neither a reload nor hiding the list brings the Invite button back. Still
  not shown: a pending invitee who is no longer among the listed suggestions
  (the card's "N invited, waiting for a reply" line still counts them).
  (2) Reschedule: `SessionTimePicker` takes `currentStart`; that start is a
  disabled "current" chip (`sameInstant` in `availability.ts` compares
  instants, because the database writes "+00:00" and the picker ".000Z"), with
  a one-line note when no other start is free. `propose_reschedule` itself
  still accepts the current start (only reachable by a hand-made call).
  (3) Email buttons use the app blue `#1A6FD1` (`BRAND` in
  `lib/email/templates.ts`). Checks: `time-picker` (sameInstant) and
  `invite-email` (button colour).
- **Usability pass, batch 1: never stuck, never lost (2026-12-12; no DB change).**
  Spec `docs/superpowers/specs/2026-12-12-usability-pass-design.md` (an audit
  against Nielsen's ten heuristics; four batches). Rules every screen now
  follows: (1) a click handler that calls the server goes through
  `tryAction()` (`lib/safe-action.ts`), which answers `null` instead of
  throwing when the call itself fails, so a button can't stay on "Working…";
  the sentence to show comes from `actionMessage(res, known, fallback)`
  (connection message, suspension notice, the screen's own text for a known
  reason, else its fallback, and never the server's text). (2) Server actions
  answer a failed database call with `failed("<rpc>", error)`
  (`lib/action-error.ts`): the real message is logged, none is returned.
  (3) `maybeConsentRedirect` only handles "agree to the rules first" and now
  returns the person to where they were (`/consent?next=…`); a suspended
  account is an ordinary failed result shown in place. (4) No browser
  `alert()` / `confirm()`: a weighty step uses `ConfirmInline`
  (`components/ui/confirm-inline.tsx`; focus moves to it; its buttons are
  `type="button"` so it is safe inside a form) with the new Button
  `variant="danger"` (token `--on-danger`) — used for delete / close request,
  withdraw an invitation and changing a request's times. (5) A message that
  appears after an action is an `InlineMessage`
  (`components/ui/inline-message.tsx`: errors `role="alert"`, the rest
  `role="status"`). (6) A failed form submit calls `focusFirstError(form)`
  (`lib/focus-error.ts`): the first `aria-invalid` field, `role="alert"`
  banner or `data-field-error` line is scrolled into view and focused, and a
  one-line hint sits by the submit button; the profile form's labels are
  linked to their controls (`controlProps`). New pages: `app/error.tsx`
  (uses the framework's `retry`; shows the reference code, never the error
  text; `ensureTheme()` keeps the theme), `app/not-found.tsx`,
  `app/global-error.tsx` (self-contained styles). My Mocks and the mock page
  throw to the error page when their data can't be read instead of showing
  "nothing here" / "not found" (a non-UUID mock id is still "not found").
  Also: the Settings privacy switch no longer stays greyed out after a change
  ("Saved."); "Create calendar invite" says when the invite is still not ready
  (`retryCalendar` returns `ready`); suggestions keep the cards on screen if
  "Show next 5" fails and retry when reopened after an error; the sign-in
  screen maps the email-link errors to plain sentences and the Google button
  shows it is working. Check: `scripts/checks/safe-action.check.mts`.
- **Usability pass, batch 2: no accidental one-way doors (2026-12-12).** Same
  spec, section "Batch 2". **Confirm first** (`ConfirmInline`): declining an
  invitation (final), declining a reconfirmation (cancels the mock), reporting
  a no-show (`OutcomeReporter` takes `peerName`). The scorecard says it can't
  be changed after sending. **Ways out:** `components/nav/setup-bar.tsx`
  `SetupBar` (wordmark, signed-in email, theme, Sign out) on `/onboarding` and
  `/consent`, which have no sidebar; the profile form has no Cancel on
  first-time setup (Home would send them straight back) and Cancel / "Back to
  Settings" when editing; the signed-in landing page names the account with
  "Not you? Sign out"; the join page has "Not now"; the Code of Conduct opens
  in a new tab from the rules screen. **Browse:** the page reads the viewer's
  own invitations on the listed requests and `lib/board-standing.ts`
  (`standingByRequest`, `withdrawIsLate`) says where they stand: hand raised
  (shows the proposed time + **Withdraw**, which reuses `rescindInvitation`),
  invited by the owner (link to My Mocks), booked, needs a new time, or booked
  before and over (an accepted invitation alone does not mean a mock is still
  on, so the page also reads the viewer's scheduled / needs-reconfirmation
  mocks on those requests; the database still refuses a second raised hand
  after a booking, and the card says so); `BoardCard` is keyed by
  that standing so a refresh restarts it from the server's view. **Mock page:**
  `mockPhase` (`lib/training-stats.ts`) → "Ended" once the end time has passed
  (a mock stays `scheduled` up to 15 minutes longer): no Join, no "Change of
  plans?", no calendar retry. **Request edit:** free times that have already
  started stay out of the form (`splitByStarted`; named in a note, passed to
  the picker as `fixed` so a new time can't overlap them) and the free times
  are only checked and saved when the list changed (`sameWindows`), so a fix
  to the topic is never refused or turned into a time change. **Request
  life:** `lib/request-life.ts` (`OPEN_REQUEST_CAP`, `REQUEST_LIFE_DAYS`,
  `isExpired`, `holdsPlace`, `placesUsed`, `expiryFor`): a new request expires
  7 days after posting or when its last free time ends, whichever is later;
  free times are offered for today + 7 days (`DAYS_AHEAD` = 7); when editing,
  `AvailabilityWindows` takes `latestEnd` (the expiry) and offers nothing that
  would end after it (`dayOptions(tz, now, untilMs)`, `endsAfter`); an expired
  request can't be edited and is listed under "Closed & past" as Expired. A
  request holds one of the three places only while it is open and not expired
  (My Requests, the post page and the database trigger count the same way).
  **Migration `0035_expiry_cap_and_started_times.sql`:**
  `enforce_open_request_limit` ignores expired requests; `rescind_invitation`
  marks a withdrawal late only for a free time that can still be booked and
  starts within 24 hours (it used to count free times long past), and judges a
  raised hand by the start its volunteer proposed; `apply_request_slot_changes`
  only sends mocks that have not started back for reconfirmation (a mock under
  way keeps its window and status). Help page updated (7 days ahead, expiry,
  taking back an invitation or raised hand). Checks: `request-life`,
  `board-standing`, `mock-phase`, more in `time-picker`. Still open: nothing
  closes an expired request in the database (its pending invitations can only
  be declined).
- **Usability pass, batch 3: one name per thing, and clearer status
  (2026-12-13; no DB change).** Same spec, section "Batch 3". **Words** (in
  everything a learner reads: the app, emails, calendar text, Help, Code of
  Conduct; routes and code names are unchanged): the booked meeting is a
  **mock** (never "session"); a stretch of time on a request is a **free
  time** (never window / slot / availability); **raised hand** (never
  hand-raise); the person in a booked or finished mock is your **partner**
  ("peer" = other learners in general); the form after a mock is a
  **scorecard**; an **invitation** is the noun, "invite" the verb ("calendar
  invite" and "invite classmates" are different things and keep their names);
  moving a mock is **propose a new time**; "the person who posted it" instead
  of requester; US spelling ("practice", "time zone"). "Rep" stays only as the
  training metaphor in a few headings. `scripts/checks/wording.check.mts`
  scans learner-facing text (quoted strings and text between tags, comments,
  log messages and links excluded) for the retired words: **new copy must use
  these names or the check fails.** **Status:** `lib/mock-proposals.ts`
  (`readMockProposals`, `proposalsByMock`, `countToAnswer`) reads the viewer's
  own booked mocks with a new time waiting; My Mocks shows it on the mock's row
  (who proposed, the time, "Answer it"), Home lists "New times to answer"
  (`attention.newTimes`), and the My Mocks badge counts the ones waiting for
  the viewer (`getNavCounts(supabase, myId)`; the layout passes the learner
  id). `lib/mocks-tabs.ts`: with no `?tab=`, My Mocks opens on the first tab
  where something is waiting (`defaultMocksTab`), and the mock page's back link
  goes to the tab that mock is on (`tabForMockStatus`). On a proposed new time
  the receiver's buttons are "Confirm new time" / "Keep current time".
  **Clarity:** suggestion cards label the score ("Match", "/100") and the pill
  ("Reliability: …, n mocks done"); `components/ui/help-link.tsx` `HelpLink`
  opens one part of Help in a new tab (reliability, suggestions, free times,
  the limit of three); Help's FAQ answers have ids and
  `app/help/open-linked-answer.tsx` opens the one a link points at;
  `lib/support.ts` (`SUPPORT_EMAIL`) is the one contact address, shown on Help
  ("Still stuck?"), the error page and the suspended-account notice; Home says
  "Your profile has been saved." after the profile form. Checks: `wording`,
  `mocks-tabs`, `mock-proposals`.
- **Usability pass, batch 4: motion (2026-12-13; no DB or rule change).** Same
  spec, section "Batch 4"; thirteen effects picked from a clickable demo. No
  new library (CSS, the Web Animations API, the browser's view transitions).
  **Rules for any new motion:** it must be off under "reduce motion" (the
  global rule at the end of the Motion section in `app/globals.css` covers
  CSS, and now also removes animation and transition delays; scripted effects
  ask `canAnimate` / `prefersReducedMotion` in `lib/motion.ts` each time they
  run), it never carries meaning by itself, and nothing waits for it to finish.
  `lib/motion.ts` holds the shared easing, the pure sums (checked by
  `scripts/checks/motion.check.mts`) and `pop()` / `shake()`. Pieces:
  (1) loading outlines shimmer (`.sk`, `.sk-hero` on the blue block) instead
  of pulsing; (2) `Button` sinks while pressed (its transition list must name
  `scale` and `translate`: in Tailwind v4 they are their own properties, not
  `transform`), and `TimeChip` / interview-type chips spring when chosen;
  (3) `CountUp` is an odometer (`.odo` / `.od` / `.od-s`; the strip of 0-9 is
  CSS content, the real value is a screen-reader-only span), used by the Home
  scoreboard and hero number, the match score and the request card's counts;
  (4) `Countdown` shows flip-board tiles (`components/ui/flap.tsx`), plain
  text for "Live" / "Done"; (5) `components/motion/booked-moment.tsx`: a tick
  that draws itself and one confetti burst, on accepting an invitation and on
  confirming a raised hand (**which now shows the "Booked" card instead of
  refreshing the list away**, like the invitation card); (6) `focusFirstError`
  shakes the first problem once it is on screen, and the sign-in email field
  shakes on a bad address; (7) `components/motion/smooth-details.tsx` (render
  once on a page; `<details data-smooth>` with the answer inside a
  `data-smooth-body` element) for Help, `components/ui/collapse.tsx` for the
  suggestions list (it stays mounted while closed), `components/motion/
  reveal.tsx` inside `ConfirmInline` and the two "Change of plans" forms
  (open only; closing is instant); (8) `components/motion/use-glide.ts`: call
  `snapshot()` just before a list re-sorts, cards carry `data-glide`;
  (9) `components/motion/grow.tsx`: `GrowLink` notes a row's box in session
  storage for a few seconds, `GrowTarget` (in the **loading outlines** of the
  mock page and My Mocks) starts from that box; (10) `ThemeToggle` reveals the
  new theme as a circle through `document.startViewTransition`; (11)
  `components/motion/peers-canvas.tsx` behind the sign-in page's navy panel
  only; (12) the blue block has a soft light (`.hero-spot`, moved by
  `components/motion/spotlight.tsx` for a mouse only): the lit part is the
  normal blue and the rest slightly deeper, so white text never loses
  contrast; (13) `.sheen` on the "IK pilot partner" badge. Testing note: the
  in-app browser pane pauses animation frames while it is hidden, so effects
  are checked by reading the animations back from the page and stepping them.
- **Two small fixes found in the batch 4 live test (2026-12-13; no DB change).**
  (1) "Show next 5" stayed on screen and did nothing when the people who could
  be suggested numbered exactly 5 or 10: "more exist" was guessed from "the
  last batch was full". The rules now live in `lib/suggestion-tiers.ts`
  (`TIER_SIZE`, `MAX_TIERS`, `fillTiers`, `canRevealMore`, `leftAfter`,
  `readLeft`; checked start to finish by `scripts/checks/suggestion-tiers.
  check.mts`): when a batch is built, the number of people left is taken from
  `findMatches`' `eligibleCount` (counted after the earlier batches are set
  aside) and saved with the list, so `request_suggestions_cache.results` is now
  `{ tiers, left }`. The button is offered only while `left > 0` and fewer
  than three batches are shown. Lists saved before the fix have no `left`: they
  keep the old guess, and the first click that finds nobody records `left: 0`
  (and the panel then says "No more matches to show."). A failure on a later
  batch is now logged (it used to be silent); the batches already built are
  still shown. (2) The first-time Home hero said "Browse 1 open requests"; both
  Home heroes now take the words from `lib/home-labels.ts` (`browseLabel`,
  `openRequestsLabel`; check `home-labels`).
- **My Requests lists only your own requests (2026-12-17; no DB change).** While
  someone is invited to a request, `request_select_invitee` (0012) lets them
  read that request too, and My Requests read "every request I can see". So a
  person with a pending invitation found the inviter's request in their own
  list, and it used up one of their three places there: with two requests of
  their own, "Post a request" was switched off. The three reads (`app/requests/page.tsx`,
  `app/requests/requests-list.tsx`, the request count in `lib/home-data.ts`)
  now name the owner. **Rule: a read of `request` under the learner's own
  session says whose it is (`requester_id`) or which one it is (`id`); the
  row rules alone are not enough.** Check:
  `scripts/checks/own-requests.check.mts`.
- **Walkthroughs, batch 1: page tours and the "Your first mock" list
  (2026-12-17; no DB change).** Spec
  `docs/superpowers/specs/2026-12-17-walkthroughs-design.md`: three batches,
  approved from a clickable demo. Batch 1 = the tour itself, Home, Post a
  request, and the list. **Tours:** `lib/tours.ts` (pure) holds every tour's
  words, the `data-tour` marks its steps point at, which page has which tour
  (`tourFor`) and the sums (where the card goes, how far to scroll, what was
  seen); `scripts/checks/tours.check.mts` fails when a step names a mark no page
  has. `components/tour/`: `tour-host.tsx` runs them, once, in the app frame
  (keyed by page, so leaving a page ends its tour), `tour-card.tsx` is the card,
  `tour-picture.tsx` the small moving pictures. "Show me around" (sidebar;
  compass button on a phone) appears only on pages with a tour. Home's tour
  opens by itself the first time, only while the "Your first mock" list is on the
  page; other pages offer theirs in a corner card. What was seen is kept in the
  browser (localStorage `ikpm-tours`), per person by the first 8 characters of
  the learner id. The highlighted thing stays usable; the tour ends if the page
  itself moves the focus elsewhere (a mistake found in the form). **To add a
  tour:** write it in `TOURS`, add its page to `tourFor`, put its marks on the
  page. **"Your first mock":** `lib/first-mock.ts` (pure rules; check
  `first-mock`) + `app/home/first-mock-list.tsx`: five steps worked out from what
  is true right now (so a step can un-tick), with one sentence and its buttons on
  the next step. It replaces Home's three starter steps; while it is shown it
  takes the place of the "choose how to take part" bar and the two quick tiles,
  and "Needs you" leaves out only what the next step already names (`covers`).
  "Hide" sets the cookie `first_mock_off` (with the person's id piece, so
  someone else on the same device still sees theirs). It stays until the first
  scorecard is written, then says "That's your first mock done" once. Also:
  Home's "Line up your … mock" headline says "first" until a mock is done
  (`lineUpLabel`), and the sidebar scrolls when the window is too short for it.
  Testing note: a scripted click does not make the window active, so focus events
  never fire; use real clicks and keys for anything that depends on focus.
- **Walkthroughs, batch 2: tours on six more pages (2026-12-17; no DB change).**
  Same spec. Tours for My Requests, Browse, My Mocks, a mock's page and
  Settings, and for the profile form (`/onboarding`, which has no menu: its
  `SetupBar` carries the button, and the app frame mounts the tour host there
  too). Four more pictures in `tour-picture.tsx` (fit, accept, join, score).
  **How a page finds its tour:** `toursFor(path)` lists a page's tours in the
  order to try; `pickTour` takes the first that `applies` (its `needs` mark is on
  the page and the page has loaded). A mock's page has two: `after` (needs the
  scorecard or the private question) before `mock` (needs the hero of an
  upcoming mock), so a cancelled mock offers neither. "Show me around" is
  `components/tour/show-me-around.tsx`; it fires `TOUR_START_EVENT` and the host
  listens (no ref any more). Marks may now be written `data-tour={ok ? "x" :
  undefined}` or `tour: "x"` in a list (`TabItem.tour`); the check reads all
  three forms. A mark that repeats (every invitation card, every booked row,
  every Browse card that can take a raised hand) is pointed at where it first
  shows. The "find it again" note shows only while the button is on screen. **The
  list:** "Book a time" says "Your free times have all passed…" with "Add new
  times" (the request's edit page) when none of the person's open requests can
  still be booked (`canStillBeBooked` in `lib/request-life.ts`: an open free time
  with more than 90 minutes ahead; Home reads each open request with its free
  times). Also: the mock page's "Thanks! {name} can read your scorecard…" (a
  name right before a period read "Daniel K.."); `wording.check` now fails on
  any person's name followed directly by a period. Local try-out: the stand-in
  in `Downloads\ik-peer-mocks-design\stand-in` (outside the repo) answers the
  new pages too.
- **Walkthroughs, batch 3 + admin tours (2026-12-17; no DB change).** Same spec.
  **Help:** each of the five steps has a moving picture under its text
  (`app/help/help-picture.tsx` wraps `TourPicture`): profile and post are new,
  fit / swap / score are the tours' own. A picture waits paused (`.pic-wait` in
  globals.css) until 60% of it is on screen, then plays once; under "reduce
  motion" it shows its last frame at once. `tours.check` makes sure each of the
  five steps names a picture that exists. **Admin area:** a tour offered once on
  each of its eight pages (`admin`, `admin-learners`, `admin-learner`,
  `admin-cohorts`, `admin-cohort`, `admin-disputes`, `admin-moderation`,
  `admin-admins`; words approved in chat), "Show me around" in the admin header
  (`app/admin/layout.tsx`); the app frame already mounts the tour host on bare
  pages that have a tour. **Tour host:** a tour now ends when the thing a card
  points at goes away because the person used it (a hand raised from Browse, the
  list hidden): a check on every change to the page; the "find it again" note
  drops under the button when there is no room to its right (admin header,
  profile form).
- **Send feedback (2026-12-17).** Spec
  `docs/superpowers/specs/2026-12-17-send-feedback-design.md`. Members tell the
  IK team what to improve or what they like (not a scorecard: that is about a
  partner). **Where:** "Send feedback" in the sidebar under Help; a button at the
  top of Help (signed in only) and in a "Feedback" section of Settings (phones
  have no sidebar); "Tell us how it went" on Home's "That's your first mock
  done" card. The buttons (`components/feedback/send-feedback-button.tsx`) send
  `FEEDBACK_OPEN_EVENT`; one form (`feedback-dialog.tsx`, a native modal
  `<dialog>`) sits in the app frame and records the page it was opened on.
  **Form:** rating 1-5, "What is it about?" = pick any of "An idea" /
  "Something's wrong" / "Something I like" (at least one; changed from a single
  choice at the user's request), "Tell us more" (1-2,000 characters), optional
  "It's OK to contact me about this"; closing keeps the draft, sending starts the
  next one fresh. Rules in `lib/product-feedback.ts` (pure: `cleanFeedback`,
  `feedbackProblems`, `kindsLabel`, `pageLabel`, `summarizeFeedback`,
  `DAILY_LIMIT`=10 a person per 24 h). **Migration
  `0036_product_feedback.sql`:** table `product_feedback` (learner_id,
  rating, `kinds text[]`, message, page path, contact_ok); RLS on with no
  policies and nothing granted to anon/authenticated, so only the server
  touches it, through the service role, in `lib/product-feedback-store.ts`
  (never export these from a "use server" file). `sendProductFeedback`
  (`app/feedback/actions.ts`): any signed-in member (no consent gate), limit,
  save, then in `after()` the alert email `productFeedbackAlert` to
  `SUPPORT_EMAIL` (subject "Feedback: {types} · n/5 · {page}", "[Test account]"
  first for test accounts; their address only when they ticked "OK to
  contact"). Not screened by the moderation agent (only staff read it).
  **Admin → Feedback** (`/admin/feedback`, audit `view_feedback`): totals,
  average, count per type (a message counts under each of its types), type
  filter, "Hide test accounts", newest 500; tour `admin-feedback`.
  **Erase everything** (self and admin) deletes the person's feedback
  (`eraseFeedbackOf`); anonymize keeps it under "Former member". Check:
  `scripts/checks/product-feedback.check.mts`.
- Deferred in Phase 1: Quiz agent, consent + delete-my-data.
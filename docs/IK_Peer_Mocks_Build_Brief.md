# IK Peer Mocks — Master Build Brief (corrected)

> **This is the single source of truth for building IK Peer Mocks.** Read it fully before writing any code. The person driving this build is a **product manager, not a software engineer**, working through Claude Code in VS Code. Optimize for **reliability, few moving parts, and loud failure alerts** over cleverness. Section 16 ("Instructions for Claude Code") applies throughout.
>
> This brief supersedes any earlier plan where they conflict. It keeps the **full five-agent design** intentionally.

---

## 1. What we're building

An AI-driven **peer-to-peer mock interview platform** for Interview Kickstart (IK) learners. Learners practice interviews with each other in low-stakes, always-available 90-minute sessions. Separate from IK's paid expert mocks. Pilot: **50–100 learners**.

**Non-negotiable design decisions:**
- **Symmetric 90-min sessions:** both participants interview each other (~45 min each). Solves the "everyone wants to be interviewed" supply problem.
- **Hybrid AI + deterministic code:** AI for judgment (matching, feedback polish, moderation, onboarding normalization, quiz); code for guarantees (email, calendar, slot locking, reminders, scoring, auth). Never use AI for an operation that needs a hard guarantee.
- **No resume upload.** Profiles come from the existing onboarding form (Section 6) plus optional LinkedIn enrichment (Section 7).
- **Sensitive attributes are excluded from matching** (Section 6) — hard requirement.

**Deliberately NOT built:** embedded coding/whiteboard (link to Excalidraw/CoderPad/Google Docs), internal video (use Google Meet links), live AI call observer, LMS integration, public chat/forum, recording analysis.

---

## 2. Tech stack, environments & cost reality

| Layer | Choice |
|---|---|
| Frontend + API | Next.js (TypeScript) on Vercel |
| Database + Auth + Storage | Supabase (Postgres + Supabase Auth w/ Google sign-in) |
| Vector search (only if used) | **Supabase pgvector** — NOT Pinecone (Section 8) |
| Scheduled jobs | Supabase **pg_cron** + **Edge Functions** (master cron every 15 min); **pg_net** for cron→function calls |
| AI | OpenAI API — GPT-4o-mini (routine), GPT-4o (feedback polish) |
| Email | Gmail API on the IK mailbox `new-programs@interviewkickstart.com` (Section 3) |
| Calendar | Google Calendar API (events + Meet links) |
| LinkedIn enrichment | Bright Data, run as an **offline batch script** (Section 7) |

**Cost — the honest version:** the pilot is free **except**:
- **OpenAI** — paid (small at this scale; the IK organization manages the spend cap centrally).
- **LinkedIn scraping** — Bright Data is a paid service; only the free trial is free. **Treat scraped data as a best-effort bonus, never a dependency** — the system must run fully on form data alone.
- **Vercel Hobby** is free and fine for a **non-charging pilot**, but it's non-commercial-use and trains AI on your content. If this becomes a launched commercial feature, move to **Vercel Pro ($20/mo)** or **Cloudflare Pages** (free + commercial-OK). Supabase free tier *does* allow commercial use.

**Environments:** build everything on a **stage** Supabase project + a single Vercel deployment first. **Never test against real learner data.** Create the production project later (just before launch). Anywhere you name something, include "stage."

---

## 3. Email & Calendar auth — avoid the 7-day trap

A Google OAuth refresh token **expires every 7 days** if the OAuth consent screen is **External + Testing** for sensitive scopes (Gmail-send, Calendar). Handle deliberately:
- **Preferred:** create the Gmail/Calendar Google Cloud project **as an IK Workspace account** and set its consent screen **User type = Internal**. Internal apps have **no 7-day expiry and need no verification**. Authorize once as the mailbox via the OAuth Playground to get a non-expiring refresh token.
- **Possible admin step:** if Workspace restricts Gmail scopes, an admin must allowlist the client ID (error: "blocked by your administrator").
- **Fallback (test phase only):** External + Testing, re-authorize weekly.
- **Learner "Sign in with Google"** is a *separate* External OAuth client using only basic scopes (`openid`, `email`, `profile`) — no expiry, no verification. Use a separate Google Cloud project for it.
- **Deliverability:** the product runs on email — configure SPF/DKIM/DMARC, monitor bounces, log every send.

---

## 4. The five AI agents

| # | Agent | Model | When | Purpose |
|---|---|---|---|---|
| 1 | **Onboarding / Profile** | GPT-4o-mini | Once per learner | **Normalize** onboarding-form fields + (if present) LinkedIn-enrichment data into a clean structured profile: map domains to a fixed taxonomy, derive seniority, extract signals from free-text (tech stack, target). **No resume parsing.** |
| 2 | **Matching** | GPT-4o-mini | Per request | Hard rules in code filter eligible learners; AI scores/ranks survivors + writes a rationale. Returns top 5. Reads candidate profiles directly (Section 8 — no embeddings needed). **Never receives sensitive fields.** |
| 3 | **Feedback Polish** | GPT-4o | Once per session (T+30h) | Turn both peers' rubric inputs + free text into a professional, constructive report + growth note. Sent to both regardless of partner submission. |
| 4 | **Moderation** | GPT-4o-mini | Per feedback submission | Classify feedback text; flag abuse/harassment/PII for operator review. |
| 5 | **Quiz Adaptive** | GPT-4o-mini | Onboarding + occasional | Pick domain-appropriate questions from an AI-generated bank; calibrate the self-reported 1–4 skill rating. (Can be deferred to a later phase if you want to ship sooner, but it's in the design.) |

**Prompt standards (all agents):** clear role+goal; explicit JSON input/output schemas; few-shot examples (esp. Feedback Polish); explicit failure modes ("if data missing, return X, don't hallucinate"); chain-of-thought for matching rationale; temperature tuned per task; **prompts versioned as repo files**; **validate every output against its schema, reject+retry on failure, deterministic fallback** if retries fail; per-request token guard + global monthly budget cap.

---

## 5. Onboarding & profile (no resume)

A learner completes onboarding before their first booking. Most data already exists in IK's onboarding export (Section 6). At sign-in, pre-fill from that export and have them confirm/complete. Drop resume upload entirely — instead the form captures enough to match (it already does).

Keep a **minimal consent checkbox** at signup (peer-sharing + code of conduct + deletion request) and a working **delete-my-data** path. Formal legal review deferred.

---

## 6. Onboarding-form → data model mapping (authoritative)

Use these existing columns. **Three buckets:**

**(A) Use for matching / profile:**
| Form column | Field |
|---|---|
| Usual timezone | `timezone` (normalize to IANA) |
| Realistic weekly prep time | `weekly_hours` |
| Primary coding language | `primary_language` |
| 1–4 experience with that language | `language_skill` |
| Total engineering experience | `total_experience_years` |
| Primary technical/professional domain | `primary_domain` (map to taxonomy) |
| Experience in this domain | `primary_domain_years` |
| Secondary domain | `secondary_domain` |
| Interested in switching domains? + Which domain | `wants_switch`, `target_domain` |
| Formal training/education | `education` |
| Most recent company | `recent_company` |
| Title at this company | `recent_title` |
| Level of this role | `recent_level` |
| Primary domain of this role | `role_domain` |
| Tech stack | `tech_stack` (jsonb) |
| LinkedIn profile URL | `linkedin_url` (stored; enrichment in §7) |
| Current employment status | `employment_status` |
| Promo-use permission | `promo_consent` (store only) |
| Student email / cohort / full name | `email`, `cohort`, `full_name` |

**(B) EXCLUDE from matching entirely — do not import into the matching tables, do not pass to any agent, do not show to peers:**
`salary`, `US work authorization`, `gender`, `race`, `veteran status`. (No legitimate matching purpose; using them risks discrimination.)

**(C) Ignore — internal LMS columns, not profile data:**
`resource_id`, `resource_type`, `resource_display_type`, `instructor_name`, `student_activity_progress_id`, `resource_name`, `user_name`, `user_id`, `feedback_template_id`, `student_resource_collection_progress_id`, `scheduled_activity_id`.

**Add at request time (not a profile field):** the **interview type** the learner wants to practice this session (DSA, system design, behavioral/leadership, product sense, ML system design, domain-specific) + **cross-country opt-in** (default no).

**Import transforms:** normalize timezones to IANA; map free-text domains to a fixed taxonomy; set `status='unclaimed'`; never import bucket (B).

---

## 7. LinkedIn enrichment — decoupled, best-effort

**Architecture (important):** enrichment is a **standalone offline script**, NOT part of the live app.
- `scripts/enrich-linkedin.ts`: reads learners with a `linkedin_url` and no enrichment yet → calls **Bright Data's LinkedIn dataset/scraper** (credentials from env) → parses the returned profile JSON into nullable enrichment fields → writes them to the learner row → marks `enriched_at`.
- **Idempotent & resumable:** skips already-enriched rows; can be run in batches as trial credits allow; safe to re-run.
- **Best-effort:** failures are logged and skipped; **the app and matching must work fully without any enrichment data.**
- **The live app never calls Bright Data.** No real-time scraping in any user flow.
- **SerpAPI is not used** for this — it's built for search-engine results, not LinkedIn profiles, and we already have the URLs.

Enrichment fields (all nullable): `li_headline`, `li_current_title`, `li_current_company`, `li_experience` (jsonb), `li_skills` (jsonb), `li_education` (jsonb), `enriched_at`. The Matching/Onboarding agents use these **if present**, fall back to form data otherwise.

> Note: scraping LinkedIn is against LinkedIn's terms and trial-based scraping is finite; this design ensures the platform never depends on it.

---

## 8. Storage & vector decision

- **Use Supabase (Postgres) for everything. Do NOT add Pinecone.** At 50–100 learners (even a few thousand), a separate vector DB is unnecessary complexity and cost.
- **Embeddings are optional and probably unneeded at this scale:** hard rules filter the pool to a handful, then the Matching agent reads those candidate profiles directly. Only if semantic matching later proves necessary, store embeddings in **pgvector** (built into Supabase, free) — still no external service.

---

## 9. Matching logic

**Hard rules (deterministic code, first):** timezone overlap for requested slots; language compatible (coding sessions); country preference (same-country default; cross-country only if both opted in); no active-interview conflict (same role + company + window); reliability above threshold; shared interview type.

**Soft scoring (AI ranks survivors, reading profiles directly):** domain compatibility (primary/secondary/target-switch overlap); interview-type fit; seniority within ±3 yrs (from total experience + role level); tech-stack overlap; target-company overlap; include one "stretch" (slightly senior) match if available. **The agent is never given bucket-(B) sensitive fields.**

**Output:** top 5 with honest confidence labels ("Strong" / "Good" / "Limited — closest available") + a one-line rationale each. Surface low confidence explicitly. Learner can decline with feedback → re-rank (rate-limited).

---

## 10. Core product flows

- **Request a mock:** learner submits topic, role/domain, target company, level, interview type, 3–5 time slots, cross-country opt-in → goes to the Matching agent (top 5) *and* the Open Requests board. Suggestions show in the dashboard (not email). Select 1+ partners → parallel confirmation emails (first to confirm wins). A learner can't have overlapping active requests.
- **Open Requests board:** browse/filter, raise hand → requester accepts/declines → same confirmation flow. Requests lapse after 7 days.
- **Confirmation (invited):** dashboard shows requester summary + slots → Accept / Suggest alternative (max 2 rounds) / Decline. Reminders 12h/24h/48h; lapse at 72h. Accepting cancels parallel invites (atomic — Section 16).
- **Auto-schedule on mutual confirm:** create Calendar event + Meet link; store `gcal_event_id`; seed reminder actions. Prep email at T-24h; reminder at T-1h.
- **Post-session:** "Did it happen?" at T+15min (Section 11); feedback reminders at T+1h/12h/24h; AI-polished report at T+30h.

---

## 11. "Did it happen?" rule + cancel path

**Did it happen** (asked to both): both Yes → happened, both credited. Both No → mutual cancel, no penalty. Conflict (Yes/No) → **flag for operator**, no auto-penalty. One responds, other silent → take the response, don't penalize silence. **Principle: reliability is docked only on mutual agreement or operator review — never on a single unilateral no-show claim.**

**Cancel path** (on a confirmed session): cancel the Calendar event, notify the other party, free both slots. Cancel **≥24h** before = no penalty; **<24h** or no-show = reliability ding. Repeat offenders handled by soft strikes (Section 13).

---

## 12. Feedback rubric

Dynamic by interview type (the AI selects the template). Common spine: clarity, communication, professionalism, would-mock-again. 3–5 type-specific dimensions. Free text: went well / to improve / a specific example. Plus the "did it happen?" question.

---

## 13. Reputation & accountability

Two visible scores: **Reliability** (% of confirmed sessions that happened) and **Helpfulness** (avg partner rating). Soft strikes: <70% → match-priority drop + warning; <50% → 1-week cooldown. Show averages only (not counts). Free-text feedback private unless shared. Thresholds tunable.

---

## 14. Data model (key entities)

```mermaid
erDiagram
    LEARNER ||--o| PROFILE : has
    LEARNER ||--|| RELIABILITY : has
    LEARNER ||--o{ REQUEST : creates
    LEARNER ||--o{ INVITATION : receives
    LEARNER ||--o{ SESSION : participates_in
    LEARNER ||--o{ FEEDBACK : gives
    REQUEST ||--o{ SLOT : has_preferred
    REQUEST ||--o{ INVITATION : generates
    REQUEST ||--o| SESSION : becomes
    SESSION ||--o{ FEEDBACK : produces

    LEARNER {
        uuid id PK
        text email
        text full_name
        text cohort
        text country
        text timezone
        text weekly_hours
        text primary_language
        int language_skill
        int total_experience_years
        text primary_domain
        int primary_domain_years
        text secondary_domain
        bool wants_switch
        text target_domain
        text recent_company
        text recent_title
        text recent_level
        jsonb tech_stack
        text linkedin_url
        text employment_status
        jsonb target_companies
        jsonb availability
        bool cross_country_ok
        bool promo_consent
        text status
        text li_headline
        text li_current_title
        text li_current_company
        jsonb li_experience
        jsonb li_skills
        jsonb li_education
        timestamp enriched_at
        timestamp created_at
    }
    PROFILE { uuid learner_id FK
        jsonb quiz_results
        text interview_status }
    RELIABILITY { uuid learner_id FK
        float reliability_score
        float helpfulness_score
        int total_sessions
        int no_show_count
        timestamp last_updated }
    REQUEST { uuid id PK
        uuid requester_id FK
        text topic
        text role_domain
        text target_company
        text level
        jsonb interview_types
        bool cross_country_ok
        text status
        timestamp created_at
        timestamp expires_at }
    SLOT { uuid id PK
        uuid request_id FK
        timestamp start_time
        timestamp end_time
        text status }
    INVITATION { uuid id PK
        uuid request_id FK
        uuid invitee_id FK
        text status
        int round_number
        timestamp expires_at }
    SESSION { uuid id PK
        uuid request_id FK
        uuid participant_a_id FK
        uuid participant_b_id FK
        timestamp scheduled_at
        text meet_link
        text gcal_event_id
        text status
        text did_it_happen_a
        text did_it_happen_b
        uuid cancelled_by
        timestamp cancelled_at }
    FEEDBACK { uuid id PK
        uuid session_id FK
        uuid giver_id FK
        uuid receiver_id FK
        jsonb rubric_scores
        text raw_text
        text polished_text
        bool flagged
        timestamp submitted_at }
    SCHEDULED_ACTION { uuid id PK
        text action_type
        uuid related_id
        timestamp due_at
        text status
        int attempts
        jsonb payload }
```

All timestamps **UTC**. `li_*` fields nullable (best-effort enrichment). **Sensitive bucket-(B) fields are intentionally absent.** `LEARNER.status` ∈ {unclaimed, active, cooldown}; `SESSION.status` ∈ {scheduled, cancelled, happened, did_not_happen, unconfirmed}.

---

## 15. Scheduler (cron + scheduled_actions)

One **pg_cron job every 15 min** scans `scheduled_actions` for due items and processes each via an Edge Function. Action types: invitation reminders (12h/24h/48h), invitation lapse (72h), request lapse (7d), session prep (T-24h), session reminder (T-1h), did-it-happen (T+15m), feedback reminders (1h/12h/24h), feedback consolidate (T+30h → polish + moderate + send + update reliability).

---

## 16. Instructions for Claude Code (follow throughout)

- **UTC everywhere;** convert only at display; test a US↔India session across a DST change.
- **Atomic job claiming:** the 15-min cron can overlap — claim actions with `UPDATE ... WHERE status='pending' RETURNING` or `SELECT ... FOR UPDATE SKIP LOCKED`; state machine pending→processing→done|failed; retry with backoff; cap `attempts`.
- **Deadman's switch:** alert the operator (Slack webhook / email) if the cron hasn't run in N minutes. Never fail silently.
- **Slot booking race:** one transaction, lock the slot row, check-and-book atomically, DB unique constraint as backstop.
- **Calendar/DB consistency:** write session row `scheduling` → create event → store `gcal_event_id` → mark `scheduled`; sweep orphaned events.
- **AI outputs:** validate against JSON schema; reject+retry; deterministic fallback; per-request + global OpenAI budget cap; log token usage; prompts as versioned files.
- **Enrichment is decoupled & best-effort:** the app never calls Bright Data live; matching must work with zero enrichment data.
- **Security:** service-role key server-only; **RLS on by default** (a learner sees only their own data; match cards expose only safe public fields; never expose bucket-(B) fields).
- **Process:** build on **stage** only, never real data; add feature-flag kill switches in the DB; work in **small reviewable steps**, explaining each in plain language and flagging risk; **when ambiguous, ask before assuming.**

---

## 17. Phased build plan

- **Phase 0 — Foundations:** Next.js+TS; Supabase client; schema migration (Section 14); RLS; Google sign-in; empty dashboard; confirm `.env.local` is gitignored.
- **Phase 1 — Onboarding & seeding:** onboarding form (no resume); one-time CSV import of the existing onboarding export (Section 6 mapping, excluding bucket B); claim-on-sign-in by email; **Onboarding agent** (normalize); **Quiz agent**; consent + delete-my-data. *(LinkedIn enrichment script can be built here or anytime — it's standalone.)*
- **Phase 2 — Request + Matching:** create-request form (interview type + slots); **Matching agent** (hard rules + soft scoring, no sensitive fields); suggestions UI; Open Requests board; overlap lock.
- **Phase 3 — Invitation + Confirmation:** Gmail invites; dashboard confirm/alternative(max 2)/decline; **atomic slot booking**; Calendar event + Meet link; seed reminders.
- **Phase 4 — Pre-session:** cron + Edge Function reminder processor (idempotent + deadman's switch); prep email; question bank seed; COC ack.
- **Phase 5 — Post-session + Feedback:** did-it-happen rule; dynamic rubric; **Feedback Polish + Moderation agents**; report email; reliability updates; **cancel path**.
- **Phase 6 — Polish + Launch:** admin/monitoring view; error logging (Sentry free / Slack webhook); verify caps; recruit founding cohort; soft launch to 50–100.

---

## 18. Setup checklist (do before Phase 0)

1. **Credential vault** (password manager) — store every key/secret as you create it.
2. **Local tools:** Node.js LTS + Git installed (`node -v`, `git --version`).
3. **GitHub:** private repo `ik-peer-mocks` (the repo serves all environments, so it intentionally omits the "stage" suffix; keep the "stage" label on the Supabase project, deployments, and env vars).
4. **Supabase (stage):** create project; copy Project URL + publishable/anon key + secret/service_role key (from the **Connect** dialog or Settings → API Keys); enable extensions **pg_cron**, **pg_net** (and **vector** only if you decide to use embeddings).
5. **Google Cloud — two projects:** (a) **Sign-In** (External, basic scopes) wired to Supabase Auth; (b) **Mail** (Internal if possible) with Gmail + Calendar APIs + refresh token via OAuth Playground. *(A detailed click-by-click for this was provided separately — follow it for the exact screens.)*
6. **OpenAI:** the IK organization provides the API key and manages the project, billing, and spend limits centrally — just store the key in the vault.
7. **Bright Data:** create account + start the free trial; get API credentials for the LinkedIn dataset/scraper (used only by the offline enrichment script).
8. **Vercel:** account connected to GitHub (deploy after Phase 0 scaffolding).
9. **Env vars** in `.env.local` + Vercel: Supabase URL/keys, `OPENAI_API_KEY`, Gmail/Calendar client ID/secret + refresh token, `SENDER_EMAIL`, `APP_BASE_URL`, `BRIGHTDATA_*`, `SLACK_WEBHOOK_URL`.
10. **Pre-flight:** confirm you can sign into every dashboard and all secrets are in the vault.

---

*End of brief. Start with the setup checklist, then Phase 0.*

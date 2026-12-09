# Feedback scorecard, profile form and small form fixes — design (2026-12-10)

Follows the forms audit. About 1 in 3 learners isn't a software engineer, but several forms assumed
everyone codes. The user asked to build all of these in one go.

## Feedback scorecard
- **Database:** migration `0027_feedback_scorecard.sql` adds two nullable columns, `feedback.skill_ratings`
  (jsonb, skill → 1–5) and `feedback.hire_signal` (strong_no|no|yes|strong_yes, CHECK). It is additive, so
  old feedback is unaffected. Applied to production.
- **Rubric:** `lib/feedback-rubric.ts` picks which skills to rate from the session's interview types.
  Each type maps to 2 skills; the form takes the top one of each type first, de-duplicated, up to 3,
  then always adds Communication. With no known types it falls back to Problem solving, Technical
  depth and Structured thinking. There are 10 skills, each with a one-line hint.
- **Form** (`app/sessions/feedback-form.tsx`):
  - Overall 1–5 (required).
  - A 1–5 scale per skill (all required).
  - Optional "Would you hire them for this round?".
  - Two boxes: "What went well" (stored in `raw_strengths`) and "What to work on next" (stored in
    `raw_improvements`). `raw_advice` and `raw_overall` are no longer asked for.
- **Save:** `submitFeedback` validates the shape with `cleanScorecard` before saving. After
  `submit_feedback` it writes the scorecard via the service-role client (same pattern as the polish
  update). There is no change to the SECURITY DEFINER function.
- **Received view:** `ReceivedFeedbackCard` shows a big overall n/5, a 5-segment bar per skill, the hire
  chip, then the polished text and the as-written text. The session page reads `skill_ratings` and
  `hire_signal` straight from `feedback` under the existing `feedback_select_party` policy. Old feedback
  shows without bars.
- The fallback email body uses the new labels.

## Profile form
- "Total engineering experience" is relabelled "Total work experience".
- The coding language is required except for PM, TPM, EM and data/business analysis
  (`needsCodingLanguage`). Both the client and the server apply this rule. An empty language is stored
  as null.
- The language skill options are labelled 1 Beginner, 2 Comfortable, 3 Strong, 4 Expert.
- "Level of this role" is a dropdown: L1–L7, L8+, Manager, Senior Manager, Director, VP / Head, Other.
  Any other stored value is kept.
- Education is multi-select chips (CS Bachelors, CS Masters, Non-CS degree, PhD, Bootcamp, No degree of
  any kind, Rather not say). It is stored comma-separated, the export's format, and unknown parts are
  kept.

## Small fixes
- **Cancel:** quick-pick reasons (Schedule conflict, Not feeling well, Work emergency, Need more prep
  time, Other) plus an optional note. "Other" needs a note. It is sent as one reason string, which is
  moderated as before.
- **Request form:** "How many people can book this request?" with choices of 1 person, 2 people or 3
  people.
- The stale "(once reliability scoring is live)" copy is gone; reliability is live.

## Deferred
- A manager track for the request form's level (Junior/Mid/Senior/Staff+). Those values drive
  matching's seniority comparison, so the change needs its own matching change and is kept separate.

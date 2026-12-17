# Send feedback: pilot members tell us what to improve

Asked for on 2026-12-17, before the alumni pilot: "whoever is using it during the
pilot or later can send their feedback on how we can improve the platform or what
they liked". Decided in chat: saved in the app **and** an email alert for each new
message; the form asks for a **rating, a type and the text**.

## What a member sees

- **Where:** "Send feedback" in the sidebar under Help (laptops). Phones have no
  room in the top bar, so the Help page and Settings each carry the button. The
  "That's your first mock done" card on Home adds "Tell us how it went".
- **The form** opens over the page the person is on:
  - "How is IK Peer Mocks going for you?" 1 to 5.
  - What it's about: "An idea", "Something's wrong", "Something I like". Pick
    any that fit, at least one: one message can be about several things
    (changed from a single choice on 2026-12-17, at the user's request).
  - "Tell us more": 1 to 2,000 characters.
  - "It's OK to contact me about this": optional, not ticked to begin with.
  - One line: only the IK team sees it, and it is linked to their account.
  - The rating, at least one type and the text are needed; after sending:
    "Thanks, we read every message."
- Recorded with it: who sent it, the page they were on (the path only, no query
  string), and when.
- Up to 10 messages per person in 24 hours. The text is not screened by the AI
  moderation agent: no other member ever reads it.

## Where it goes

- **Table `product_feedback`** (migration 0036). Row-level security on. A
  signed-in member may add rows for themselves only (insert policy plus column
  grants). Nobody reads it through the API, not even the sender; the admin area
  reads it with the service role behind the admin gate.
- **Admin → Feedback:** the newest 200, with the average rating and the count of
  each type at the top, a type filter, the sender (linking to their learner page,
  test accounts marked) and whether they may be contacted. A message with two
  types shows under both filters and counts under both. Viewing it writes an
  `admin_audit_log` row (`view_feedback`).
- **Email alert** to the support address (`SUPPORT_EMAIL`), from the app's usual
  sender, after the reply has gone back to the browser (never blocks, never
  fails the save; the test-mode redirect applies). Subject: "Feedback: {types} ·
  {rating}/5 · {page}", the types named together ("An idea, Something's
  wrong"). The sender's email address is in it only when they said
  they may be contacted.
- **Leaving:** "erase everything" (by the person or by an admin) deletes their
  feedback as well. "Anonymize" keeps it, under "Former member".

## Where it lives

- `lib/product-feedback.ts`: the types, the limits, cleaning the input, page names.
  Pure.
- `lib/email/templates.ts` `productFeedback()`: the alert email.
- `app/feedback/actions.ts` `sendProductFeedback()`: who, the daily limit, saving,
  the alert.
- `components/feedback/`: the form (a native `<dialog>`) and its buttons. The
  form sits once in the app frame; the buttons ask for it with an event, as
  "Show me around" does.
- `app/admin/feedback/page.tsx` + `lib/admin/feedback.ts`.

## How it is checked

- `scripts/checks/product-feedback.check.mts`: cleaning the input (each rule),
  page names, the email (subject, escaping, the address only with consent), the
  limits, the migration (RLS on, nothing granted to signed-out callers, no read
  for members), and that both "erase" paths remove the feedback.
- Type check, lint, all rule checks, build; a local try-out with the stand-in
  database; then the live site, once the table is created in production.

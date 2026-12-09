# Interview types by role — design (approved 2026-12-10)

**Problem:** the request form offered 6 interview types built for software engineers (DSA, System
Design, Behavioral, Product Sense, ML System Design, "Domain-specific"). About a third of the learner
base isn't a software engineer: 493 TPMs, 266 engineering managers, 152 PMs and ~480 in data roles.
None of them could find their real rounds.

**Design:**
- `app/request/interview-types.ts` holds one master list of 25 types (value = stored code, label =
  what people see). `TYPES_BY_DOMAIN` gives each canonical role (`lib/domains`) its 3–5 types;
  "Behavioral & leadership" and "Other (describe in the focus box)" are added for every role.
  `typesForDomain(role)` returns the full list when the role is blank, unknown or "other".
- `app/request/interview-type-picker.tsx` renders the role's types as tappable chips
  (`aria-pressed`). Types already selected stay visible when the role changes. "Show all types" reveals
  the full list. The hint line reflects what's shown.
- Both request forms (create and edit) use the picker. The role starts from the learner's profile, as
  before.
- Old stored values keep working: `dsa`, `system_design`, `behavioral`, `product_sense` and
  `ml_system_design` keep their codes with clearer labels. `domain_specific` is no longer offered, but
  its label "Domain-specific" is kept for old requests.
- The AI matcher and the feedback-polish agent now receive readable labels, not codes.

**Non-goals:** interview type is still not a matching factor. No database change.

**Approved role → types:**
- backend: DSA, system design, OO/low-level design
- full stack: as backend, plus frontend/UI coding
- frontend: DSA, frontend/UI coding, frontend system design
- Android/iOS: DSA, mobile system design, OO/low-level design
- QA: DSA, test strategy and automation, system design
- DevOps/SRE/cloud: DSA, system design, infrastructure and reliability scenarios
- security: DSA, security scenarios, system design
- embedded: DSA, embedded systems concepts, OO/low-level design
- ML eng: DSA, ML system design, ML concepts and theory
- data science: ML concepts, SQL and data modelling, stats and product analytics case, DSA
- data eng: DSA, SQL and data modelling, data pipeline design, system design
- data/business analysis: SQL and data modelling, stats and product analytics case
- PM: product sense/design, analytical and metrics, execution and strategy, technical (for PMs)
- TPM: program execution and delivery, system design, stakeholder and cross-team scenarios
- EM: people management, leadership and execution, system design, DSA

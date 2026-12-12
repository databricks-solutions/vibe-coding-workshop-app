# V2V Hackathons — Feature Rundown (GA)

A complete **Hackathons** capability that turns the individual guided-build workshop into a
team-based, judged competition — rebuilt natively in V2V's design system and hardened for
production Lakebase workshops.

---

## 1. Entry points & navigation

- **Sidebar accordion** — a **Hackathons** nav item under Workshop expanding to **All Hackathons**, **Create Hackathon**, and **Playbook**.
- **Routes** — `/hackathons`, `/hackathons/:id`, `/hackathons/playbook`.
- **Search & filters** — filter the list by All / Active / Drafts / Completed and search by title, description, or organizer.

## 2. Per-hackathon personas + optional `APP_ADMINS` moderation

- **Organizer** — creator of the hackathon; edits details, controls lifecycle, manages judges, and can delete the event.
- **App Admin** — optional global facilitator emails configured via `APP_ADMINS`; can manage and moderate any hackathon.
- **Participant** — forms, joins, leaves, or manages a team and submits projects during active phases.
- **Judge** — assigned by organizer/admin (by workshop directory or email); scores submissions during In Progress and Judging. Competing team members cannot be assigned as judges (and vice versa).
- **Voter** — casts community (people's-choice) votes during In Progress and Judging when enabled.

## 3. Enforced lifecycle & visibility

- `draft` → `registration_open` → `in_progress` → `judging` → `completed`
- **Drafts are private** to the organizer and `APP_ADMINS` until opened.
- **Teams & submissions** are active during `registration_open` and `in_progress`, enforcing `max_participants`, `min_team_size`, `max_team_size`, and `submission_deadline`.
- **Judging & voting** are active during `in_progress` and `judging`.
- **Optional results reveal** — organizers can enable *Hide results until Completed* so the leaderboard stays hidden from participants (with an organizer preview) until `completed`.

## 4. Organizer, team, judging & results flows

- **Create & Edit modal** — full configuration (basics, format/location, schedule, team sizes, prize, topics, rules, judging criteria, voting toggle, results reveal toggle) with AI drafting via Databricks Model Serving.
- **Manage tab** — edit details anytime, advance or step back lifecycle status (with confirmation), searchable multi-select judge picker with inline removal confirmation, and danger-zone hackathon deletion.
- **Teams tab** — create, join, leave (auto-promotes next member or cleans up empty team), remove member (leader/manager), and delete team.
- **Submissions tab** — team leader submits/updates one project with validated `http(s)://` repo/demo/video/slides links; voters toggle community votes.
- **Judging & Results** — judges score 0–10 per criterion with optional AI-drafted feedback transparently labeled **AI-assisted** (clears on human edit). The Results leaderboard ranks by average judge score (tie-broken by votes) and surfaces expandable per-judge reviews and feedback.

## 5. Production Lakebase reliability & security

- **Auto-bootstrapped Lakebase persistence** (`10_hackathons.sql`, `11_hackathon_teams_submissions.sql`, `20_hackathon_ga_fields.sql`, plus runtime `_ensure_tables()`), with in-memory fallback for local dev.
- **Fail-closed writes** (`503` on DB write failure), **batched SQL reads** (no N+1 queries), **case-insensitive SSO email matching** (without altering `_resolve_user` for Idea Studio or Leaderboards), **`http(s)://` URL validation**, and **production lockdown** on dev persona switching.

## 6. Tests & verification

- **Backend API + Lakebase SQL tests** (`tests/api/test_hackathon_api.py`): full CRUD, role guards, lifecycle enforcement, conflict-of-interest, `APP_ADMINS`, mixed-case SSO, URL validation, prod dev-auth lockdown, and mocked Lakebase SQL/503/batch-query verification.
- **DDL contract test** (`tests/workshop/test_hackathon_ddl.py`): validates additive, idempotent SQL alongside `tests/workshop/test_user_trigger_prompt_ddl.py`.
- **Playwright E2E** (`tests/e2e/hackathon-flow.spec.ts`): multi-persona UI coverage and Playbook screenshot/video generation under `public/hackathon-docs/`.

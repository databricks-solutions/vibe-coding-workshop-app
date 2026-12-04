# Learner experience: progress, required steps, per-user app name

Date: 2026-12-02
Branch: `feat/learner-experience` (app repo), based on `docs/workshop-content-corrections`
Status: design approved in chat, spec pending review

## Purpose

Participants must always see a correct progress count, be able to jump to the step they missed, know which steps count toward completion, and get an app name that is unique to them and valid on Databricks. This must hold in both the web UI and MCP mode.

Source: the learner docx ("19/20, can't find the missing one") and the workshop improvement list.

## Decisions (from the user)

- "Certificate-required" means a badge only. No completion record or certificate is built.
- Every step on every track is required, except three sections: `genie-ontology`, `iterate-enhance` (both `iterate_enhance` and `redeploy_test`) and `cleanup`.
- Per-user app name: option A1. Fix the participant's app name; leave the `app_name` workshop parameter as the workshop app's own name.
- The Databricks primer, glossary tooltips and the per-step recap move to a later branch, `feat/learner-onboarding`, after their content is designed.

## Current state (verified in code)

- The sidebar shows `{totalCompleted}/{totalSteps}` over visible steps, counting done and skipped (`src/components/SectionedWorkflowSidebar.tsx:47-59`).
- The header menu receives `completedSteps={completedSteps.size}` and a hard-coded `totalSteps={20}` (`src/App.tsx:1941-1943`). It ignores skips and the visible-step denominator, so the two counts can disagree.
- `getNextIncompleteStep` (`src/App.tsx:726-755`) already returns the first visible step that is neither done nor skipped, in endpoint order. It is used only to restore the expanded step.
- MCP `vibe_next_step` (`src/backend/mcp_server.py:2131-2158`) already returns the first unfinished step.
- No required or optional flag exists on steps. Section definitions live in `src/constants/workflowSections.ts`; `scripts/generate_manifest.py` generates `src/backend/workshop/manifest.json`; parity tests keep them aligned; `engine.outline` serves the order to both surfaces.
- `user_app_name` is derived in two places with different fallbacks (`src/backend/api/routes.py:1492-1496` uses the use-case slug; `routes.py:5062-5069` uses `-vibe-coding`). Neither enforces the 30-character Databricks app name limit. The Agents Accelerator prompt truncates the same name to 26 characters in bash, so server and shell can disagree.
- Seven places in the seed use `{app_name}`, which `assembler.py:155` substitutes with the workshop parameter (the workshop app's own name, e.g. `mcp-vibe-coding-workshop-app`). They are in the Agents Accelerator setup step and in `appkit_agent_app_proxy_chat` and `appkit_chat_feedback_mlflow`, where they name the participant's AppKit dashboard, `app_root` and the proxy test script target. Every participant on that track gets the workshop app's name.

## Design

### 1. One progress count and a "next incomplete step" link

- Add a pure helper `computeProgress(sections, isDoneOrSkipped)` in `src/constants/` that returns `{completed, total, percent}` over the visible sections. Done and skipped both count.
- The sidebar and the header menu both use it. `App.tsx` stops passing `completedSteps.size` and `20`.
- Add a link under the sidebar progress bar: "Next incomplete: Step N · <title> →". The target comes from `getNextIncompleteStep`. Clicking it expands that step and scrolls the sidebar and main view to it. The link is hidden when every visible step is done or skipped.
- MCP: no change. `vibe_next_step` already provides this.

### 2. "Required" badge

- `workflowSections.ts` section definitions gain an optional `optional: true`. It is set on `genie-ontology`, `iterate-enhance` and `cleanup` in every track that has them.
- `scripts/generate_manifest.py` writes the flag into `manifest.json`; the manifest parity tests cover it.
- `engine.outline` adds `required: bool` to each step (`false` when its section is optional). Both the web UI and MCP read it from there.
- Web UI: steps show a small "Required" badge; optional sections show an "Optional" tag in the sidebar section header.
- MCP: `vibe_get_step` and `vibe_next_step` results gain an additive `required` field. Existing fields do not change.
- Skipping, scoring, chapter celebrations and gating do not change.

### 3. Per-user app name

- Add one backend helper, `derive_user_app_name(created_by, use_case_label, is_accelerator, params)`, that:
  - builds `<first>-<last-initial>-<use-case-slug>` from the email local part, lowercased and hyphenated;
  - falls back to `<user>-vibe-coding` when there is no use case, and to `user` when there is no email;
  - truncates to 26 characters and strips a trailing hyphen, matching the Agents prompt.
- Both derivations in `routes.py` call it. `src/utils/naming.ts` mirrors the same rule for any client-side display.
- New seed rows (next free `input_id`, `version` + 1, other columns copied) replace `{app_name}` with `{user_app_name}` in the seven places. Where the `genie-code` fork row carries the same text, a new fork row is added too, so MCP is covered. The `app_name` parameter, its label and its default are unchanged.

## Out of scope

- A completion record or certificate generation.
- Changing which steps can be skipped.
- The primer, glossary, tooltips and recap (`feat/learner-onboarding`).
- Renaming the `app_name` setting.

## Testing

- Frontend (`node:test`, `tests/frontend/*.node.test.ts`): `computeProgress` (visible-only denominator, skipped counts, empty input); next-link target and hidden state.
- Backend (pytest):
  - `derive_user_app_name`: long name truncated to 26 with no trailing hyphen; no email; no use case; accelerator track; both routes return the same value.
  - `engine.outline` marks the three sections' steps `required: false` and all others `true`, per track.
  - MCP `vibe_get_step` and `vibe_next_step` include `required`.
  - Manifest parity tests.
  - New seed rows: `test_seed_new_rows.py`, `test_llm_output_contract.py`, genie fork family tests; no `{app_name}` left in served rows of those sections.
- Gates: `genie_gate_diff.py` on the seed change (exit 0, or listed rewordings only); `npm run lint && npm run build` (build runs `tsc -b`); frontend `node:test` suite; full backend pytest (only the two known `test_insights_rows_reach_main` r3 failures allowed).
- Manual: web UI against a local seeded DB with MCP mounted; confirm the badge, the link, matching counts, and the same `required` values from MCP.

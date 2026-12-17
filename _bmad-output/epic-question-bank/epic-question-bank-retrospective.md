---
epic: epic-question-bank
date: 2026-12-17
verdict: accepted-with-open-items
criteria: declared
headless: false
---

# Retrospective — `epic-question-bank` (Kho đề / Question & Exam Bank)

## Epic summary

- **Epic:** [epic-question-bank.md](epic-question-bank.md) — **Kho đề (Question / Exam Bank)** (standalone top-level epic, `refined: true`, `risk: high`).
- **Tickets & commits (0 `pending_tickets`, 3/3 `built`):**
  1. **Story 1 (`id: 1`, `risk: low`, `status: built`)** — [story-subject-scoped-question-bank-folders.md](tickets/story-subject-scoped-question-bank-folders.md) | Plan: [story-subject-scoped-question-bank-folders-plan.md](tickets/story-subject-scoped-question-bank-folders-plan.md) | Range: `53fea450..d5a34159` (`d5a3415` — *feat(question-bank): add subject-scoped folders and superadmin read-only view*).
  2. **Story 2 (`id: 2`, `risk: medium`, `status: built`)** — [story-bulk-docx-import-and-question-maintenance.md](tickets/story-bulk-docx-import-and-question-maintenance.md) | Plan: [story-bulk-docx-import-and-question-maintenance-plan.md](tickets/story-bulk-docx-import-and-question-maintenance-plan.md) | Range: `d5a34159..8ca77cdb` (`8ca77cd` — *feat(question-bank): add bulk DOCX import and question maintenance*).
  3. **Story 3 (`id: 3`, `risk: high`, `status: built`)** — [story-automated-exam-generation-and-snapshot-save.md](tickets/story-automated-exam-generation-and-snapshot-save.md) | Plan: [story-automated-exam-generation-and-snapshot-save-plan.md](tickets/story-automated-exam-generation-and-snapshot-save-plan.md) | Range: `8ca77cdb..0a996e40` (`0a996e4` — *feat(question-bank): add automated exam generation and snapshot save*).
- **Trace report (`tickets.py trace epic-question-bank`):** `clean: true` — **25/25** `REQ-01`–`REQ-25` covered, **5/5** `INV-1`–`INV-5` covered, **2/2** OKRs mapped (`OKR-1` → Story 2 `REQ-24`, `OKR-2` → Story 3 `REQ-25`), **3/3** plans linked with `missing_ids: []` and `missing_context: []`.
- **Evidence inventory:**
  - *Available & checked:* Epic spec, PRD (`prd-epic-question-bank.md`), Tech Design (`arch-epic-question-bank.md`), all 3 story files & plans (including Review Triage Logs), full git range `53fea450..0a996e40` (`3` non-merge commits, `0` merges, `0` binary revisions via `git_evidence.py`), deterministic line-count/import/barrel scan, 9/9 unit tests, `npx tsc --noEmit`, and `npm run cf:build`.
  - *Missing / narrowed scope:* Live runtime E2E against a running Turso/libSQL instance and browser was not executed (recorded under Behavior verification and Action items). No separate `bmad-review` pass was re-run over the combined 3-commit diff because each story ran an independent context-free Quick Review lens immediately before its commit, catching and patching 15 findings total (`4` in S1, `6` in S2, `5` in S3).

## Findings

### Aggregate views

- **Architecture delta (checked & clean):**
  - *Source:* Deterministic Python import/barrel scan over all 16 Question Bank files (`53fea450..0a996e40`) and `src/lib/db/db.ts` (`SCHEMA_VERSION = 17`).
  - *Observation:* Zero barrel `index.ts` files in `src/lib/` or `src/components/`. Zero relative `../` imports in production files (only `src/lib/exam/question-bank-draw.test.ts` uses sibling `./` imports for Node `--experimental-strip-types`). Zero foreign keys from `exams` or `exam_questions` back to `question_bank_*` (`INV-2`).
  - *Disposition:* **Accept as-is** (conforms to `AGENTS.md` and `arch-epic-question-bank.md`).

- **God-class / Size growth (non-blocking):**
  - *Source:* `git_evidence.py` + deterministic line count on `0a996e40`:
    - `src/components/exam/ExamFromBankBuilder.tsx` — **1,684 lines** (added in `0a996e4`).
    - `src/components/exam/DocxSplitEditor.tsx` — **1,703 lines** (+158 lines across `8ca77cd` and `0a996e4`).
    - `src/components/exam/QuestionBankManager.tsx` — **1,073 lines** (`d5a3415`, `8ca77cd`).
    - `src/components/exam/QuestionBankFolderDetail.tsx` — **997 lines** (`8ca77cd`).
  - *Observation:* `ExamFromBankBuilder.tsx` and `DocxSplitEditor.tsx` are large single-file React components (consistent with existing TPEdu components such as `OmrGraderPanel.tsx` and `ExamMixerPanel.tsx`, but approaching maintainability limits if future epics add difficulty matrices or shared banks).
  - *Disposition:* **Defer** — do not refactor now; split `ExamFromBankBuilder.tsx` into step sub-components (Subject/Folder selector, Part config, Draft preview) when the next Question Bank epic touches it. *Upstream lesson:* Name sub-component decomposition explicitly in future UI story plans when a wizard exceeds 3 steps.

- **Duplication map (minor):**
  - *Source:* `src/app/api/question-bank/folders/[id]/route.ts`, `src/app/api/question-bank/draw/route.ts`, `src/components/exam/QuestionBankManager.tsx`, `src/components/exam/QuestionBankFolderDetail.tsx`, `src/components/exam/ExamFromBankBuilder.tsx`.
  - *Observation:* Small helper logic (`parseFolderId`, `safeParseAssets`, `PART_LABELS`) is repeated in 2–3 files (~5 lines each).
  - *Disposition:* **Accept as-is** (zero behavioral divergence; low-cost boilerplate).

- **Spec-to-implementation reconciliation (checked & clean):**
  - *Source:* `tickets.py trace epic-question-bank`, `src/app/api/question-bank/*`, `src/lib/exam/question-bank-*.ts`, and Review Triage Logs in all 3 plans.
  - *Observation:* All 25 `REQ` clauses, 5 `INV` invariants, and both OKR audit log events (`question_bank.import`, `question_bank.generate_exam`) are implemented and traced. All 15 per-story Quick Review defects — including Vietnamese SQLite `LOWER()` search folding (`d5a3415`), `[[CTX]]` group detach/singleton cleanup (`8ca77cd`), `correct_option` asset slicing (`8ca77cd`), shared `qb_ctx_<minId>_` passage prefix preservation (`0a996e4`), and server-side `[[CTX]]` completeness verification (`0a996e4`) — were fixed before each story commit.
  - *Disposition:* **Accept as-is**.

### Cross-story process lessons (from Review Triage Logs)

- **SQLite Unicode folding & `[[CTX]]` string-equality invariants:** Two high-value defects surfaced only during independent code review — (1) SQLite `LOWER()` is ASCII-only and breaks Vietnamese `"Đề cương"` search, and (2) `azota-markup.ts` / `exam-shuffle.ts` group `[[CTX]]` passages by exact string equality, requiring a shared group asset prefix (`qb_ctx_<minId>_`).
  - *Disposition:* **Fix now (process/knowledge)** — record both invariants as ADRs or `AGENTS.md` pitfalls so future TPEdu stories never re-introduce them.

## Behavior verification

- **Automated unit tests (executed & passed):** `PATH="/opt/homebrew/bin:$PATH" node --test --experimental-strip-types src/lib/exam/question-bank-draw.test.ts` — **9/9 tests passed** (`258ms`), proving exact atomic `[[CTX]]` random draw, zero duplicates, `EXCEEDS_AVAILABLE`, `UNSOLVABLE_CONTEXT_COMBINATION` (`nearest_achievable`), atomic swap + fallback + `POOL_EXHAUSTED`, cross-folder `context_group_key` isolation, multi-folder `img_1` collision namespacing, and identical `[[CTX]]` passage preservation under `qb_ctx_<minId>_`.
- **Static & production bundle verification (executed & passed):** `npx tsc --noEmit` (exit code `0`) and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build` (exit code `0`, `.open-next/worker.js` generated with all 6 `/api/question-bank/*` routes and `/admin/question-bank`, `/admin/question-bank/[id]`, `/admin/exams/new`).
- **Runtime end-to-end check (not executed):** Live browser + Turso/libSQL E2E walkthrough was **not** executed in this session. Must be run manually against a local dev server (`npm run dev`) before `npm run cf:deploy`.

## Previous-retro follow-through

No previous epic retrospective file exists in `_bmad-output/` (this is the first epic retrospective in this repository); nothing to follow through on.

## Action items

1. **[Pre-deploy smoke check — Owner: User / Dev]** Run `npm run dev` against Turso/local libSQL and walk through the 4 journeys (`UJ-1` create/filter/rename/delete folder, `UJ-2` import multi-part `.docx` with images + `[[CTX]]`, `UJ-3` generate exam from 2 folders + swap + save + delete source folder and verify saved exam images remain intact, `UJ-4` Superadmin read-only tab in `/admin/users`). *(Proposed verification step — not auto-executed.)*
2. **[Optional refactor — Owner: Future Epic Dev, Deferred]** Split `src/components/exam/ExamFromBankBuilder.tsx` (1,684 lines) into focused step components if a future epic extends Exam-from-Bank with cognitive difficulty matrices or shared banks.
3. **[Knowledge capture — Owner: User / Tech Lead]** Approve the 2 proposed ADRs below (or add the SQLite Vietnamese `LOWER()` and `[[CTX]]` exact-string grouping rules to `AGENTS.md` via `bmad-project-context`).

## Decision records

Proposed for user approval (not yet written until approved):

1. **Proposed `docs/decisions/adr-question-bank-snapshot-asset-namespacing.md`:** Per-question `assets_json` storage with `qb_ctx_<minId>_` (for `[[CTX]]` groups) and `qb_<id>_` (for standalone questions) snapshot key namespacing — from [story-automated-exam-generation-and-snapshot-save-plan.md](tickets/story-automated-exam-generation-and-snapshot-save-plan.md) (`0a996e4`), governing `INV-2`, `INV-5`, `REQ-22`. Hard to reverse and surprising without context because `azota-markup.ts` / `exam-shuffle.ts` rely on exact string equality of `[[CTX]]` passages.
2. **Proposed `docs/decisions/adr-atomic-context-subset-sum-draw.md`:** Server-side atomic `[[CTX]]` unit drawing via Fisher-Yates + 1D subset-sum DP returning `422 UNSOLVABLE_CONTEXT_COMBINATION` with `nearest_achievable` counts instead of splitting passages — from [story-automated-exam-generation-and-snapshot-save-plan.md](tickets/story-automated-exam-generation-and-snapshot-save-plan.md) (`0a996e4`), governing `INV-3`, `INV-5`, `REQ-17`, `REQ-18`.

## Acceptance verdict

**Verdict:** `accepted-with-open-items` (criteria: `declared`)

- **Evidence:** All 3/3 stories are `status: built` (`pending_tickets = []`), `tickets.py trace epic-question-bank` is `clean: true` (25/25 REQs, 5/5 INVs, 2/2 OKRs), 9/9 deterministic unit tests pass, `npx tsc --noEmit` and `npm run cf:build` pass cleanly across `d5a3415`, `8ca77cd`, and `0a996e4`, and zero blocking code findings remain open.
- **Why `accepted-with-open-items` instead of `accepted`:** Runtime browser/Turso E2E verification has not yet been exercised (Action Item #1), and `ExamFromBankBuilder.tsx` size growth is tracked as a deferred maintainability item (Action Item #2). Once Action Item #1 passes in local dev, Sofia (`bmad-agent-po`) can close `epic-question-bank`.

## Open questions

- None blocking epic acceptance; user confirmation needed only on whether to write the 2 proposed ADRs under `docs/decisions/` and whether to close `epic-question-bank` via Sofia (`bmad-agent-po`).

---
title: 'Automated exam generation from Question Bank and snapshot save'
type: feature
ticket: '3'
created: '2026-12-17'
status: built
baseline_revision: '8ca77cdbac3d3ebaf116dafbe4edd025890ba0b1'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - '_bmad-output/prd-epic-question-bank/prd-epic-question-bank.md'
  - '_bmad-output/arch-epic-question-bank/arch-epic-question-bank.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** REQ-12, REQ-13, REQ-14, REQ-15, REQ-16, REQ-17, REQ-18, REQ-19, REQ-20, REQ-21, REQ-22, REQ-25, OKR-2, INV-1, INV-2, INV-3, INV-4, INV-5

**Problem:** Teachers can now populate Question Bank folders, but cannot generate structured Exams from those folders inside Exam Creator with atomic `[[CTX]]` non-duplicate drawing, point overrides, preview/swap/regenerate, and independent Exam snapshots.

**Approach:** Implement the pure atomic `[[CTX]]` subset-sum draw/swap engine (`question-bank-draw.ts`), add `POST /api/question-bank/draw` and server-hydrated snapshot `POST /api/question-bank/generate-exam` with `question_bank.generate_exam` telemetry, wire the **"Tạo đề từ Kho đề"** source into `/admin/exams` and `/admin/exams/new` (`ExamFromBankBuilder.tsx`), and verify all draw/swap/asset-collision edge cases with automated unit tests.

## Boundaries & Constraints

**Always:** `INV-1` (Subject isolation: restrict folder selection and server-side hydration to one chosen Subject; reset selections on Subject change), `INV-2` (Exam snapshot independence: server hydrates content and namespaces every `[img:$...$]` / `[!m:$...$]` key with `qb_<questionId>_` into `exams.assets_json` with zero FK back to bank tables per `AD-1`, `AD-4`), `INV-3` (No duplicate questions per Exam), `INV-4` (Private bank ownership: Teacher draws/saves only from owned folders), `INV-5` (Atomic `[[CTX]]` groups: never split a `context_group_key` group during draw or swap per `AD-3`).

**Never:** Never alter existing `/admin/exams/new` DOCX upload/manual flows or `/api/exams` student-facing exam delivery/grading contracts. Never add barrel `index.ts` files. Never push or deploy.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-12 / REQ-13 / REQ-14 | Source toggle & Subject isolation | Teacher picks "Tạo đề từ Kho đề", chooses `"Vật lý"`, selects 2 folders, then switches to `"Toán"` | Only owned `"Vật lý"` folders appear; switching Subject clears selected folders, per-Part filters, and previewed draft | Reject cross-subject or non-owned folder IDs server-side (`400`/`403`) |
| REQ-15 / REQ-16 | Part counts & exceeds available | Teacher requests `50` questions in Part `I` when selected folders hold `48` | Blocked before draw; max available (`48`) displayed | `400 { code: "EXCEEDS_AVAILABLE", part: "I", requested: 50, available: 48 }` |
| REQ-17 / INV-3 / INV-5 | Atomic random draw | Pool has standalone + 2-question and 3-question `[[CTX]]` groups; request exact feasible sum `T` | Returns exact `T` non-duplicate questions with every `[[CTX]]` group intact in `context_order` | Deterministic error if invalid inputs |
| REQ-18 / INV-5 | Unsolvable `[[CTX]]` sum | Pool has only 2-question `[[CTX]]` groups; request `count = 1` or `3` | Never splits a group; returns nearest achievable counts `[2]` or `[2, 4]` | `422 { code: "UNSOLVABLE_CONTEXT_COMBINATION", part, requested, nearest_achievable }` |
| REQ-19 / REQ-20 / REQ-21 | Point override, swap, regenerate, pool exhausted | Override points per Part/question; swap a `[[CTX]]` group; swap when no unused replacement fits | Points apply to saved Exam; full `[[CTX]]` group swaps cleanly (or fallback same-sum unused units); exhausted pool keeps current item | `200 { swapped: false, code: "POOL_EXHAUSTED" }` + warning toast |
| REQ-22 / INV-2 / AD-1 | Multi-folder colliding image snapshot | Save Exam drawing Question A (`img_1`) from Folder 1 and Question B (`img_1`) from Folder 2, then delete both folders | `exams.assets_json` holds distinct `qb_<idA>_img_1` and `qb_<idB>_img_1`; `exam_questions` references rewritten keys; Exam survives folder deletion | Rollback `exams` row if batch insert fails |
| REQ-25 / OKR-2 | Audit telemetry | Teacher saves Exam from Question Bank | `recordAuditLog` records `action: "question_bank.generate_exam"`, `entityType: "question_bank"`, `details: { exam_id, subject, folder_count, total_questions, status }` | Non-blocking audit log |

</frozen-after-approval>

## Code Map

- `src/lib/exam/question-bank-assets.ts` -- Already implements `extractReferencedAssetKeys`, `sliceQuestionAssets`, `namespaceQuestionAssets`, `parseQuestionAssetsJson`; reuse directly in `POST /api/question-bank/generate-exam`.
- `src/lib/exam/question-bank-access.ts` -- Already implements `getQuestionBankActor("write")` and `isValidBankSubject`; reuse to enforce `INV-1` and `INV-4`.
- `src/lib/db/audit-log.ts` -- Already registers `"question_bank"` entity type and `"question_bank.generate_exam"` label.
- `src/app/api/exams/route.ts` -- Reference for classroom scope validation (`getTeacherAccessibleClassrooms`, `getSchoolRegularClassrooms`), `share_code` generation (`generateCode("DE", 4)`), `normalizeExamResultMode`, `parseShuffleParts`, 200-statement batch inserts, and cleanup on failure.
- `src/app/admin/exams/new/page.tsx` -- Currently `mode: "docx" | "manual"` (lines 44, 80–94); extend to `"docx" | "manual" | "bank"` (`?mode=bank`), passing `classrooms`, `schoolClassrooms`, `canCreateSchoolExam` to `ExamFromBankBuilder`.
- `src/app/admin/exams/page.tsx` & `src/components/exam/DocxSplitEditor.tsx` -- Add **"Tạo từ Kho đề"** entry point linking to `/admin/exams/new?mode=bank` and optional `onSwitchBank` prop in `DocxSplitEditor` (`mode="exam"`).
- `src/components/exam/ExamClassroomScopePicker.tsx` -- Reuse directly inside `ExamFromBankBuilder` for class/grade/school assignment.

## Tasks & Acceptance

**Execution:**
- [x] `src/lib/exam/question-bank-draw.ts` -- Implement pure atomic draw & swap engine (`buildDrawUnits`, `drawExactAtomicUnits`, `findNearestAchievableCounts`, `swapAtomicUnit`) with Fisher-Yates shuffle and 1D subset-sum DP -- Enforces `INV-3`, `INV-5`, `REQ-16`, `REQ-17`, `REQ-18`, `REQ-20`, `REQ-21` per `AD-3`.
- [x] `src/app/api/question-bank/draw/route.ts` -- Implement `POST` draw/swap endpoint verifying Teacher ownership & single-Subject folder scope, per-Part folder filtering, available counts, atomic subset-sum draw, and atomic swap -- Delivers `REQ-13`–`REQ-21`.
- [x] `src/app/api/question-bank/generate-exam/route.ts` -- Implement `POST` server-hydrated Exam snapshot endpoint verifying ownership, Subject isolation, classroom scope, deduplicating `bank_question_ids`, namespacing `[img:$...$]` / `[!m:$...$]` via `namespaceQuestionAssets`, batch-inserting `exams`/`exam_classrooms`/`exam_questions` with failure cleanup, and recording `question_bank.generate_exam` audit log -- Delivers `REQ-19`, `REQ-22`, `REQ-25`, `INV-2`, `AD-1`, `AD-4`.
- [x] `src/components/exam/ExamFromBankBuilder.tsx` -- Build multi-step/split Exam-from-Bank builder UI (Subject selector resetting stale state, multi-folder picker, Part `I`–`IV` count + per-Part folder scope + points config, preview grouped by Part & `[[CTX]]`, per-item/group swap & regenerate, `ExamClassroomScopePicker` + exam metadata, and save redirect to `/admin/exams/[id]`) -- Delivers `REQ-12`–`REQ-22`.
- [x] `src/app/admin/exams/new/page.tsx`, `src/app/admin/exams/page.tsx`, and `src/components/exam/DocxSplitEditor.tsx` -- Wire `"bank"` mode (`?mode=bank`) in `NewExamPage`, add `"Tạo từ Kho đề"` button on `/admin/exams` and `onSwitchBank` button in `DocxSplitEditor` (`mode="exam"`) -- Delivers `REQ-12` seamlessly alongside existing flows.
- [x] `src/lib/exam/question-bank-draw.test.ts` -- Add automated Node unit tests covering every I/O Matrix draw/swap/asset-collision case (exact draw, zero duplicates, atomic `[[CTX]]`, unsolvable nearest-achievable, atomic swap, swap fallback, pool exhausted, and multi-folder `img_1` collision namespacing) -- Satisfies Story 3 high-risk verification requirement.

**Acceptance Criteria:**
- REQ-12: The Exam Creator shall provide a "Tạo từ Kho đề" option alongside DOCX upload and manual creation.
- REQ-13 / REQ-14: WHEN selecting or switching Subject in `ExamFromBankBuilder`, the Exam Generator shall list only owned folders of that Subject and clear prior folder selections and preview drafts on Subject change.
- REQ-15 / REQ-16: WHEN configuring Parts `I`–`IV`, the Exam Generator shall show available counts per Part, support per-Part folder filters, and return `400 EXCEEDS_AVAILABLE` if a requested count exceeds available questions.
- REQ-17 / REQ-18: WHEN drawing questions, the Exam Generator shall return exact non-duplicate questions keeping `[[CTX]]` groups atomic, or `422 UNSOLVABLE_CONTEXT_COMBINATION` with `nearest_achievable` counts when no exact fit exists.
- REQ-19 / REQ-20 / REQ-21: WHEN previewing a draft, the Exam Generator shall allow overriding points per Part or per question, regenerating, or swapping a question/full `[[CTX]]` group, keeping the item and warning on `POOL_EXHAUSTED`.
- REQ-22 / REQ-25 (OKR-2): WHEN saving, `POST /api/question-bank/generate-exam` shall persist an independent Exam snapshot with namespaced assets and record the `question_bank.generate_exam` audit log.

## Implementation Notes

- Implemented `question-bank-draw.ts`, `POST /api/question-bank/draw`, `POST /api/question-bank/generate-exam`, `ExamFromBankBuilder.tsx`, `/admin/exams/new?mode=bank` integration, and 9 deterministic unit tests in `question-bank-draw.test.ts`.
- Quick review surfaced 5 patchable findings (shared `qb_ctx_<minId>_` asset prefix preserving `[[CTX]]` string equality on illustrated passages, server-side `[[CTX]]` group completeness check, `AbortController`/sequence guard for draw/swap races, `lockSubject` prop on `ExamClassroomScopePicker`, and `teacher_id` in `question_bank.generate_exam` audit `details`); all 5 patched and verified with 9/9 unit tests, `npx tsc --noEmit`, and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build`.

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — Verdicts: high=1, medium=2, low=2, false=0, maybe-false=0

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| Per-question `qb_${row.id}_` prefix breaks exact `[[CTX]]` string equality for illustrated/formula shared passages (`generate-exam/route.ts:302-335`, `INV-5`, `REQ-22`) | high | patch | Verified: `groupQuestionsByContext()` and `exam-shuffle.ts` compare `[[CTX]]` by exact string equality. Share prefix `qb_ctx_${minIdInGroup}_` across members of the same `(folder_id, context_group_key)` and add a unit test. |
| Uncancelled/unguarded `handleDraw` and `handleSwapUnit` race with Subject change or concurrent draw/swap (`ExamFromBankBuilder.tsx`, `REQ-14`, `INV-1`, `REQ-20`) | medium | patch | Verified: Add `AbortController` + request-sequence ref invalidated on Subject change/draw/swap, and mutually disable Regenerate and Swap buttons while either is in flight. |
| `ExamClassroomScopePicker` subject `<select>` appears editable then silently snaps back in school/grade scope (`ExamFromBankBuilder.tsx`, `ExamClassroomScopePicker.tsx`, `INV-1`) | low | patch | Verified: Add optional `lockSubject?: boolean` prop to `ExamClassroomScopePicker` to disable the subject dropdown when locked by Question Bank. |
| `question_bank.generate_exam` audit `details` omits `teacher_id` (`generate-exam/route.ts:437-465`, `REQ-25`, `OKR-2`) | low | patch | Verified: Add `teacher_id: actor.user.id` to `details` in both success and failure logs to match PRD Instrumentation. |
| `generate-exam/route.ts` does not verify `[[CTX]]` group completeness on direct API calls (`INV-5`) | medium | patch | Verified: Query total member count per `(folder_id, context_group_key)` present in submitted items and reject with `400` if any shared-context group is incomplete. |

## Design Notes

- Keep `question-bank-draw.ts` 100% pure (accepting an optional `rng = Math.random` parameter) so unit tests can run deterministically under `PATH="/opt/homebrew/bin:$PATH" node --test --experimental-strip-types src/lib/exam/question-bank-draw.test.ts` with zero DB mocks.
- Exclude `*.test.ts` from production Next.js bundling automatically (Next.js only bundles referenced files), while keeping `question-bank-draw.test.ts` clean under `npx tsc --noEmit`.
- When saving in `POST /api/question-bank/generate-exam`, validate that `items` has at least 1 unique `bank_question_id` and rejects duplicate `bank_question_id` values (`400`) to enforce `INV-3` even against crafted API payloads.

## Verification

**Commands:**
- `PATH="/opt/homebrew/bin:$PATH" node --test --experimental-strip-types src/lib/exam/question-bank-draw.test.ts` -- expected: Exit code 0 with all draw, swap, and multi-folder asset collision unit tests passing.
- `npx tsc --noEmit` -- expected: Exit code 0 with zero TypeScript errors.
- `PATH="/opt/homebrew/bin:$PATH" npm run cf:build` -- expected: Exit code 0 and `.open-next/worker.js` produced cleanly with `/api/question-bank/draw` and `/api/question-bank/generate-exam`.

**Manual checks (if no CLI):**
- Inspect `POST /api/question-bank/generate-exam` to verify server-side hydration, `qb_<id>_` asset namespacing, and `exams` cleanup on batch failure.

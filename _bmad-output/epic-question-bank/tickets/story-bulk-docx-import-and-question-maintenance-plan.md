---
title: 'Bulk DOCX import and question maintenance in Bank Folders'
type: feature
ticket: '2'
created: '2026-12-17'
status: built
baseline_revision: 'd5a3415904160e788183c7377588b0af2dfc68ad'
route: full
route_source: auto
risk: medium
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

**Traces:** REQ-07, REQ-08, REQ-09, REQ-10, REQ-11, REQ-24, OKR-1, INV-1, INV-4

**Problem:** Teachers can create Question Bank folders from Story 1, but cannot bulk-import DOCX/markup exam files into a folder or preview, filter, edit, and delete individual Bank Questions.

**Approach:** Add pure per-question asset slicing helpers (`question-bank-assets.ts`), owner-only bulk import (`POST /api/question-bank/folders/[id]/import`) and question CRUD (`PATCH`/`DELETE /api/question-bank/questions/[id]`) routes with `question_bank.import` audit logging, extend `DocxSplitEditor` with `mode="question_bank"`, and build `/admin/question-bank/[id]` (`QuestionBankFolderDetail.tsx`).

## Boundaries & Constraints

**Always:** `INV-1` (Subject isolation), `INV-4` (Private bank ownership: only folder owner may import, edit, or delete Bank Questions; Superadmin remains read-only). Slice `assets_json` per question per `AD-1`. Preserve `[[CTX]]` groups via `groupQuestionsByContext()` (`context_group_key`, `context_order`). Record `question_bank.import` audit log on every import attempt (`REQ-24`, `OKR-1`).

**Never:** Never alter `/admin/exams/new` DOCX upload or publish behavior when `DocxSplitEditor` runs in default `mode="exam"` (`AD-5`). Never add barrel `index.ts` files. Never implement Story 3 exam generation (`epic-question-bank/3`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-07 / REQ-08 | Multi-part DOCX import with `[[CTX]]` | Teacher uploads `.docx` with Parts `I`–`IV`, images, and 2-question `[[CTX]]` group via `DocxSplitEditor` (`mode="question_bank"`) | Questions auto-classified into `I`–`IV`; consecutive identical `[[CTX]]` questions receive shared `context_group_key` and `context_order` `0, 1` | Standalone questions get `context_group_key = ''` |
| REQ-09 / AD-1 | Bulk save with per-question assets | `POST /api/question-bank/folders/[id]/import` with valid questions + `assets` map | `201` saves all rows in 200-statement batches; each row's `assets_json` holds only `[img:$key$]` assets referenced by that row | Batch write failure rolls back / cleans up; returns `500` |
| REQ-11 | Empty or invalid import | `POST .../import` with 0 valid questions or non-object body | Zero rows saved; `question_bank.import` logs `status: "failed"` | `400` parse/validation error message |
| REQ-10 | Preview, filter, edit, delete question | `PATCH` / `DELETE /api/question-bank/questions/[id]` as owner + folder detail UI | Updates content/options/answer/explanation/points/part or deletes row; UI filters by Part and Vietnamese search | `400` on empty content or invalid part/type; `403`/`404` for non-owner or Superadmin |
| REQ-24 / OKR-1 | Audit telemetry | Any bulk import submission (success or failed) | `recordAuditLog` writes `action: "question_bank.import"`, `entityType: "question_bank"`, `details: { teacher_id, folder_id, question_count, status }` | Non-blocking (audit write error never fails import) |

</frozen-after-approval>

## Code Map

- `src/lib/exam/azota-markup.ts` -- `groupQuestionsByContext()` (lines 69–92), `ParsedQuestion`, `QuestionType`; reuse to assign `context_group_key` and `context_order` on import.
- `src/lib/exam/question-bank-access.ts` -- `getQuestionBankActor`, `assertFolderOwner`, `assertFolderReadable`; extend with `assertQuestionOwner(db, questionId, user)`.
- `src/lib/db/audit-log.ts` -- `AuditEntityType`, `AUDIT_ENTITY_LABELS`, `AUDIT_ACTION_LABELS`, `recordAuditLog`; add `"question_bank"` entity type and `"question_bank.import"` / `"question_bank.generate_exam"` labels.
- `src/components/exam/DocxSplitEditor.tsx` -- Lines 40–52 (`DocxSplitEditorProps`) and lines 324–385 (top bar actions); add optional `mode?: "exam" | "question_bank"` and `bankTarget` prop per `AD-5`.
- `src/components/exam/QuestionBankManager.tsx` -- Teacher folder cards; add direct link/button to open `/admin/question-bank/[id]` for importing and managing questions (keeping Superadmin read-only drawer intact).
- `src/app/api/question-bank/folders/[id]/route.ts` -- Existing `GET` already returns folder metadata, per-Part counts, and parsed `questions` with `assets`.

## Tasks & Acceptance

**Execution:**
- [x] `src/lib/exam/question-bank-assets.ts` -- Create pure helpers `extractReferencedAssetKeys`, `sliceQuestionAssets`, and `namespaceQuestionAssets` (ready for Story 3 reuse) -- Implements per-question `assets_json` slicing per `AD-1`.
- [x] `src/lib/db/audit-log.ts` and `src/lib/exam/question-bank-access.ts` -- Add `"question_bank"` audit entity/action labels and `assertQuestionOwner` helper -- Enables `REQ-24` telemetry and owner-only question mutations (`INV-4`).
- [x] `src/app/api/question-bank/folders/[id]/import/route.ts` -- Implement `POST` bulk import (8MB cap, owner ACL, `groupQuestionsByContext` grouping, per-question `sliceQuestionAssets`, 200-statement batch inserts, `question_bank.import` audit log on success & failure) -- Delivers `REQ-07`, `REQ-08`, `REQ-09`, `REQ-11`, `REQ-24`.
- [x] `src/app/api/question-bank/questions/[id]/route.ts` -- Implement owner-only `PATCH` (update content, options, correct_option, explanation, points, part, question_type) and `DELETE` -- Delivers `REQ-10` and `INV-4`.
- [x] `src/components/exam/DocxSplitEditor.tsx` -- Add optional `mode?: "exam" | "question_bank"` and `bankTarget` prop to save directly to `POST /api/question-bank/folders/[id]/import` while leaving default `mode="exam"` untouched -- Delivers `REQ-07`–`REQ-09`, `REQ-11` per `AD-5`.
- [x] `src/components/exam/QuestionBankFolderDetail.tsx`, `src/app/admin/question-bank/[id]/page.tsx`, and `src/components/exam/QuestionBankManager.tsx` -- Build folder detail page with Part filter, Vietnamese search, rich-text preview, inline edit modal, delete confirmation, embedded `DocxSplitEditor` import view, and link from `QuestionBankManager` -- Delivers `REQ-10` end to end.

**Acceptance Criteria:**
- REQ-07: WHEN a Teacher opens a Bank Folder and clicks Import, the Question Bank shall open `DocxSplitEditor` in `mode="question_bank"` reusing `/api/exams/parse-docx`.
- REQ-08: WHEN bulk-saving imported questions, the Question Bank shall persist standard Parts `I`–`IV` and assign shared `context_group_key` + `context_order` to consecutive identical `[[CTX]]` questions.
- REQ-09: WHEN bulk-saving valid questions, the Question Bank shall persist every question with its answers, explanations, points, and sliced per-question `assets_json`.
- REQ-10: WHEN viewing an owned Bank Folder at `/admin/question-bank/[id]`, the Question Bank shall allow filtering by Part, searching, previewing, editing, and deleting individual Bank Questions.
- REQ-11: IF an import contains zero valid questions, THEN the Question Bank shall reject with `400` and save zero rows.
- REQ-24 (OKR-1): WHEN a bulk import is submitted, the System shall record a `question_bank.import` audit log with `teacher_id`, `folder_id`, `question_count`, and `status`.

## Implementation Notes

- Implemented `question-bank-assets.ts` (handling both `[img:$...$]` and `[!m:$...$]` tokens across all text fields including `correct_option`), `POST /api/question-bank/folders/[id]/import`, `PATCH`/`DELETE /api/question-bank/questions/[id]`, `DocxSplitEditor` (`mode="question_bank"`), `/admin/question-bank/[id]`, and `question_bank.import` audit telemetry.
- Quick review surfaced 6 patchable findings (`[[CTX]]` group detach & singleton cleanup on edit/delete, `displayBlocks` non-shared fallback, `correct_option` asset slicing, zero-question DOCX parse error UI, `points` empty-string validation, and post-read 8MB body cap); all 6 patched and verified with `npx tsc --noEmit` and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build`.

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — Verdicts: high=1, medium=3, low=2, false=0, maybe-false=0

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| Editing 1st question in `[[CTX]]` group to remove `[[CTX]]` hides `block.items[1..]` in `QuestionBankFolderDetail.tsx` (`REQ-10`) | high | patch | Verified: `displayBlocks` merges same-group rows without checking `contextText`, while `else` branch renders only `block.items[0]`. Fix both `displayBlocks` fallback rendering and `PATCH` detaching. |
| `PATCH` (part/context change) and `DELETE` leave orphaned or cross-part `context_group_key` (`REQ-08`) | medium | patch | Verified: Detach edited question when `part` changes or `[[CTX]]` is removed, and clear `context_group_key`/`context_order` on any remaining sole sibling (`COUNT(*) <= 1`). |
| `DocxSplitEditor` in `mode="question_bank"` shows no parse error when DOCX yields 0 questions (`REQ-11`) | medium | patch | Verified: `handleFileSelect` sets no error on `parsed.questions.length === 0` and save button is disabled. Set explicit parse error on 0 parsed questions and allow save click when `markup.trim()` is non-empty so `handleImportToBank` reports `REQ-11`. |
| `PATCH` `points: ""` / `null` coerces to `0` instead of `400` (`questions/[id]/route.ts`, `QuestionBankFolderDetail.tsx`) | low | patch | Verified: `Number("") === 0` bypasses `< 0` check; reject `""`, `null`, and booleans with `400`. |
| `ASSET_TEXT_KEYS` omits `correct_option`, dropping images/formulas in essay rubrics (`REQ-09`, `AD-1`) | medium | patch | Verified: `QuestionBankFolderDetail` renders `correct_option` via `AzotaRichText` but `ASSET_TEXT_KEYS` and `PATCH` omit `correct_option`. Add `correct_option` to both. |
| `import/route.ts` 8MB limit checks only `content-length` header, bypassed by chunked requests | low | patch | Verified: Read `request.text()`, enforce `TextEncoder().encode(rawText).byteLength <= MAX_BODY_BYTES`, then `JSON.parse`. |

## Design Notes

- In `POST /api/question-bank/folders/[id]/import`, normalize each incoming question's `part` (`I`–`IV`) and `question_type` consistently with `src/app/api/exams/route.ts`, filter out blank-content items, and reject with `400` (plus `status: "failed"` audit log) if zero valid questions remain.
- When updating a question via `PATCH /api/question-bank/questions/[id]`, keep its existing `assets_json` pruned to still-referenced keys (if any `[img:$...$]` tags remain) so editing text never loses attached images.

## Verification

**Commands:**
- `npx tsc --noEmit` -- expected: Exit code 0 with zero TypeScript errors.
- `PATH="/opt/homebrew/bin:$PATH" npm run cf:build` -- expected: Exit code 0 and `.open-next/worker.js` produced cleanly with `/admin/question-bank/[id]`, `/api/question-bank/folders/[id]/import`, and `/api/question-bank/questions/[id]`.

**Manual checks (if no CLI):**
- Inspect `DocxSplitEditor.tsx` to verify default `mode="exam"` preserves all existing `/admin/exams/new` behavior, and inspect `question-bank-assets.ts` for `[img:$key$]` extraction & namespacing correctness.

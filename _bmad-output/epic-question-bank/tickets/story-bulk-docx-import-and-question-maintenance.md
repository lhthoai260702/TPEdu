---
id: 2
type: story
title: "Bulk DOCX import and question maintenance in Bank Folders"
parent: "epic-question-bank"
covers: ["REQ-07", "REQ-08", "REQ-09", "REQ-10", "REQ-11", "REQ-24"]
okrs: ["OKR-1"]
invariants: ["INV-1", "INV-4"]
context:
  - "_bmad-output/prd-epic-question-bank/prd-epic-question-bank.md"
  - "_bmad-output/arch-epic-question-bank/arch-epic-question-bank.md"
after: [1]
refined: true
hitl: false
risk: medium
---

# Bulk DOCX import and question maintenance in Bank Folders

## Description

Teachers import DOCX or markup exam files into an owned Bank Folder by reusing the existing split-editor flow, auto-classifying standard Parts (`I`–`IV`) and Shared Context Groups (`[[CTX]]`), then preview, filter, edit, and delete stored Bank Questions with `OKR-1` audit logging.

## Requirements

- **REQ-07 — Import exam files into folder:** WHEN a Teacher imports a DOCX or markup file into a Bank Folder, the Question Bank shall parse questions using the existing exam split flow.
- **REQ-08 — Auto-classify standard Parts and context:** WHEN parsing imported content, the Question Bank shall assign each Bank Question to standard Part I, II, III, or IV and preserve Shared Context Groups.
- **REQ-09 — Bulk save parsed questions:** WHEN a Teacher confirms parsed questions, the Question Bank shall save every valid Bank Question with its answers, explanations, points, and assets into the folder.
- **REQ-10 — Manage stored Bank Questions:** WHEN a Teacher opens a Bank Folder, the Question Bank shall allow previewing, filtering by Part, editing, and deleting individual Bank Questions.
- **REQ-11 — Reject empty or invalid import:** IF an imported file produces zero valid questions, THEN the Question Bank shall reject the save action and display a parse error message.
- **REQ-24 (OKR-1) — Record bank import outcomes:** WHEN a Teacher submits a bulk Bank Question import, the System shall log the Teacher ID, Bank Folder ID, imported question count, and outcome status.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Subject isolation), `INV-4` (Private bank ownership)
- Must not change: Existing `/admin/exams/new` DOCX upload and publish flow in `DocxSplitEditor` (`AD-5`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-07 / REQ-08 | Teacher uploads multi-part `.docx` with `[[CTX]]` group and images into a Bank Folder | Split editor parses Parts `I`–`IV`, preserves `[[CTX]]` group with shared `context_group_key` and `context_order` | UI / API check |
| REQ-09 | Teacher confirms saving parsed questions | All valid questions save into `question_bank_questions` with per-question sliced `assets_json` (`AD-1`) | DB / API check |
| REQ-10 | Teacher opens folder, filters by Part `II`, edits explanation, deletes 1 question | Filtered list updates; edit persists; deleted question is removed | UI / API check |
| REQ-11 | Teacher imports empty/malformed markup yielding 0 valid questions | `400` error returned; zero rows saved; parse error displayed | Negative API / UI test |
| REQ-24 (OKR-1) | Bulk import completes (success or failure) | `question_bank.import` audit log entry recorded with `teacher_id`, `folder_id`, `question_count`, and `status` | Audit log check |

Verify: Upload a multi-part `.docx` containing images and a `[[CTX]]` passage into a Bank Folder, save, filter by Part, edit and delete a question, confirm the `question_bank.import` audit log, and verify `/admin/exams/new` upload still works; run `npx tsc --noEmit` and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build`.

## References

- parent — _bmad-output/epic-question-bank/epic-question-bank.md, section Requirements
- architecture — _bmad-output/arch-epic-question-bank/arch-epic-question-bank.md, section Story seam contracts (AD-1, AD-5)

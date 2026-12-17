---
id: 3
type: story
title: "Automated exam generation from Question Bank and snapshot save"
parent: "epic-question-bank"
covers: ["REQ-12", "REQ-13", "REQ-14", "REQ-15", "REQ-16", "REQ-17", "REQ-18", "REQ-19", "REQ-20", "REQ-21", "REQ-22", "REQ-25"]
okrs: ["OKR-2"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-4", "INV-5"]
context:
  - "_bmad-output/prd-epic-question-bank/prd-epic-question-bank.md"
  - "_bmad-output/arch-epic-question-bank/arch-epic-question-bank.md"
after: [1, 2]
refined: true
hitl: false
risk: high
---

# Automated exam generation from Question Bank and snapshot save

## Description

Teachers generate Exams from owned same-subject Bank Folders directly inside Exam Creator by configuring standard Parts (`I`–`IV`), points, and optional per-Part folder filters, drawing non-duplicate atomic `[[CTX]]` questions with preview/swap/regenerate, and saving an independent Exam snapshot with `OKR-2` audit logging.

## Requirements

- **REQ-12 — Select Question Bank exam source:** The Exam Creator shall provide a Generate from Question Bank option alongside the existing file upload flow.
- **REQ-13 — Subject-filtered folder selection:** WHEN a Teacher selects a Subject in Exam Creator, the Exam Generator shall list only owned Bank Folders matching that Subject for multi-folder selection.
- **REQ-14 — Reset selection on Subject change:** WHEN a Teacher changes the selected Subject during Exam generation, the Exam Generator shall clear selected Bank Folders and any previewed question set.
- **REQ-15 — Configure Part counts and folder scope:** WHEN configuring Parts I through IV, the Exam Generator shall display available question counts per Part and support per-Part folder filtering.
- **REQ-16 — Block exceeding available count:** IF a requested count exceeds available Bank Questions for a Part, THEN the Exam Generator shall block generation and show the maximum count.
- **REQ-17 — Random non-duplicate atomic draw:** WHEN a Teacher triggers generation, the Exam Generator shall randomly select non-duplicate Bank Questions per Part while keeping every Shared Context Group intact.
- **REQ-18 — Handle unsolvable context combination:** IF atomic Shared Context Groups prevent matching a requested Part count exactly, THEN the Exam Generator shall block generation and suggest the nearest achievable count.
- **REQ-19 — Configure points before saving:** WHEN generating an Exam from the Question Bank, the Exam Generator shall allow the Teacher to override points per Part or per question before saving.
- **REQ-20 — Preview, swap, and regenerate:** WHEN a draft Exam is generated, the Exam Generator shall allow previewing, regenerating, or swapping an individual question or full Shared Context Group.
- **REQ-21 — Warn when swap pool exhausted:** IF no unused replacement exists in selected Bank Folders during swap, THEN the Exam Generator shall keep the item and warn the Teacher.
- **REQ-22 — Save independent Exam snapshot:** WHEN a Teacher saves a generated Exam, the System shall store an independent snapshot of all selected questions, answers, points, and assets.
- **REQ-25 (OKR-2) — Record bank exam generation outcomes:** WHEN a Teacher saves an Exam from the Question Bank, the System shall log Exam ID, Subject, folder count, question count, and outcome status.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Subject isolation), `INV-2` (Exam snapshot independence), `INV-3` (No duplicate questions per exam), `INV-4` (Private bank ownership), `INV-5` (Atomic shared-context groups)
- Must not change: Existing student exam-taking, shuffling, grading, and `/api/exams` file-upload contracts.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-12 / REQ-13 / REQ-14 | Teacher selects Subject `"Vật lý"` in Exam Creator, picks 2 folders, then switches to `"Toán"` | Only owned `"Vật lý"` folders show; switching clears selected folders and draft preview | UI check |
| REQ-15 / REQ-16 | Teacher configures Part `I` count above available pool | `400 EXCEEDS_AVAILABLE` returned with max available count; generation blocked | API / UI negative test |
| REQ-17 / INV-3 / INV-5 | Draw from folders containing standalone + 2-question and 3-question `[[CTX]]` groups | Exact requested count returned, zero duplicates, all `[[CTX]]` groups intact in `context_order` | Unit test (`question-bank-draw.ts`) + API test |
| REQ-18 | Request Part count unachievable without splitting `[[CTX]]` (e.g., request 1 when only 2-question groups exist) | `422 UNSOLVABLE_CONTEXT_COMBINATION` with `nearest_achievable` suggestions | Unit test + API negative test |
| REQ-19 / REQ-20 / REQ-21 | Teacher overrides points, swaps a `[[CTX]]` group, then swaps when pool is exhausted | Points persist; full group swaps cleanly; exhausted pool returns `POOL_EXHAUSTED` and keeps item | Unit test + UI check |
| REQ-22 / INV-2 / AD-1 | Save Exam from 2 folders both having `img_1`, then delete source folders | Saved Exam renders all questions and both distinct images (`qb_<id>_img_1`) intact after folder deletion | End-to-end snapshot & image test |
| REQ-25 (OKR-2) | Teacher saves bank-generated Exam | `question_bank.generate_exam` audit log recorded with `exam_id`, `subject`, `folder_count`, `total_questions`, `status` | Audit log check |

Verify: Generate an Exam from 2 folders of one Subject containing colliding image keys (`img_1`) and `[[CTX]]` groups, override points, swap an item, save, delete both source Bank Folders, and verify the saved Exam opens and renders all questions and images intact; run `npx tsc --noEmit` and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build`.

## References

- parent — _bmad-output/epic-question-bank/epic-question-bank.md, section Requirements
- architecture — _bmad-output/arch-epic-question-bank/arch-epic-question-bank.md, section Component and state flows (AD-1, AD-3, AD-4)

## Notes

- High-risk verification check: Run dedicated unit tests covering `question-bank-draw.ts` (exact subset-sum, unsolvable `[[CTX]]` nearest suggestion, atomic swap, pool exhaustion) and `question-bank-assets.ts` (multi-folder `img_1` collision namespacing) before closing.

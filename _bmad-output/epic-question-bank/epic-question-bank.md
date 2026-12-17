---
type: epic
title: "Kho đề (Question / Exam Bank)"
okrs: ["OKR-1", "OKR-2"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-4", "INV-5"]
sources:
  - "_bmad-output/prd-epic-question-bank/prd-epic-question-bank.md"
  - "_bmad-output/arch-epic-question-bank/arch-epic-question-bank.md"
companions:
  - "_bmad-output/prd-epic-question-bank/prd-epic-question-bank.md"
  - "_bmad-output/arch-epic-question-bank/arch-epic-question-bank.md"
after: []
status: done
refined: true
risk: high
---

# Kho đề (Question / Exam Bank)

## Description

Teachers on TPEdu gain a private Question Bank organized by Subject and flat Bank Folders to bulk-import DOCX/markup exam files once and generate structured Exams across standard Parts (`I`–`IV`) without manual DOCX slicing, while Superadmin gains read-only visibility across all teachers' banks. Derived from [prd-epic-question-bank.md](../prd-epic-question-bank/prd-epic-question-bank.md) and [arch-epic-question-bank.md](../arch-epic-question-bank/arch-epic-question-bank.md).

## Outcome

Teachers store reusable subject-scoped questions via the existing DOCX split flow and generate independent Exam snapshots in Exam Creator, achieving ≥ 97% valid import reliability (`OKR-1`) and ≥ 99% bank-to-exam generation reliability (`OKR-2`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Bank import reliability (valid import completion rate) | 0% (new capability) | ≥ 90% | ≥ 97% | ≥ 99% | `question_bank.import` audit log event per import | S2 |
| OKR-2 | Exam generation from bank (generation-to-save completion rate) | 0% (new capability) | ≥ 95% | ≥ 99% | 100% | `question_bank.generate_exam` audit log event per save | S3 |

## Invariants

- **INV-1 — Subject isolation:** The Question Bank shall bind every Bank Folder to one Subject and restrict Exam-from-Bank folder selection to the chosen Subject.
- **INV-2 — Exam snapshot independence:** WHEN a Teacher saves an Exam from the Question Bank, the System shall copy Bank Questions and assets so bank changes never alter existing Exams.
- **INV-3 — No duplicate questions per exam:** The Exam Generator shall include each Bank Question at most once within a single generated Exam.
- **INV-4 — Private bank ownership:** The System shall restrict each Teacher to manage only their own Bank Folders and Bank Questions while granting Superadmin read-only visibility across all Teachers.
- **INV-5 — Atomic shared-context groups:** WHEN drawing questions for an Exam, the Exam Generator shall select or reject every Shared Context Group as an indivisible unit.

## Requirements

- **REQ-01 — Admin Question Bank navigation:** The System shall display a Question Bank navigation tab in the Teacher admin menu alongside Exams, Assignments, and Classrooms.
- **REQ-02 — Create subject-bound folder:** WHEN a Teacher submits a Bank Folder name and one Subject, the Question Bank shall create a flat Bank Folder owned by that Teacher.
- **REQ-03 — Reject folder without subject:** IF a Teacher submits a new Bank Folder without selecting a Subject, THEN the Question Bank shall block creation and display a Subject validation message.
- **REQ-04 — Filter and search folders:** WHEN a Teacher filters by Subject or enters a search query, the Question Bank shall list only matching Bank Folders and Bank Questions.
- **REQ-05 — Rename Bank Folder:** WHEN a Teacher renames an owned Bank Folder, the Question Bank shall update the folder title without modifying its Subject or stored Bank Questions.
- **REQ-06 — Delete Bank Folder with confirmation:** WHEN a Teacher confirms deleting an owned Bank Folder after seeing its question count, the Question Bank shall remove that folder and its questions.
- **REQ-07 — Import exam files into folder:** WHEN a Teacher imports a DOCX or markup file into a Bank Folder, the Question Bank shall parse questions using the existing exam split flow.
- **REQ-08 — Auto-classify standard Parts and context:** WHEN parsing imported content, the Question Bank shall assign each Bank Question to standard Part I, II, III, or IV and preserve Shared Context Groups.
- **REQ-09 — Bulk save parsed questions:** WHEN a Teacher confirms parsed questions, the Question Bank shall save every valid Bank Question with its answers, explanations, points, and assets into the folder.
- **REQ-10 — Manage stored Bank Questions:** WHEN a Teacher opens a Bank Folder, the Question Bank shall allow previewing, filtering by Part, editing, and deleting individual Bank Questions.
- **REQ-11 — Reject empty or invalid import:** IF an imported file produces zero valid questions, THEN the Question Bank shall reject the save action and display a parse error message.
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
- **REQ-23 — Superadmin read-only bank inspection:** WHILE signed in as Superadmin, the Question Bank shall allow filtering and viewing all Teachers' Bank Folders and Bank Questions without mutating another Teacher's bank.
- **REQ-24 (OKR-1) — Record bank import outcomes:** WHEN a Teacher submits a bulk Bank Question import, the System shall log the Teacher ID, Bank Folder ID, imported question count, and outcome status.
- **REQ-25 (OKR-2) — Record bank exam generation outcomes:** WHEN a Teacher saves an Exam from the Question Bank, the System shall log Exam ID, Subject, folder count, question count, and outcome status.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Subject-scoped Question Bank folders and Superadmin visibility | REQ-01, REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-23 | INV-1, INV-4 | — |
| **S2** | Bulk DOCX import and question maintenance in Bank Folders | REQ-07, REQ-08, REQ-09, REQ-10, REQ-11, REQ-24 | INV-1, INV-4 | OKR-1 |
| **S3** | Automated exam generation from Question Bank and snapshot save | REQ-12, REQ-13, REQ-14, REQ-15, REQ-16, REQ-17, REQ-18, REQ-19, REQ-20, REQ-21, REQ-22, REQ-25 | INV-1, INV-2, INV-3, INV-4, INV-5 | OKR-2 |

## Done when

- Teachers create, filter, rename, and delete Subject-bound private Bank Folders from the Question Bank tab, and Superadmin inspects all teachers' banks read-only (`INV-1`, `INV-4`).
- Teachers bulk-import DOCX/markup files into Bank Folders via `DocxSplitEditor`, manage stored questions, and `question_bank.import` audit logs capture every import outcome (`OKR-1`).
- Teachers generate Exams from same-subject Bank Folders with atomic `[[CTX]]` non-duplicate selection, swap/regenerate, point overrides, and independent snapshots that survive subsequent bank deletion (`INV-2`, `INV-3`, `INV-5`, `OKR-2`).
- `npx tsc --noEmit` and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build` pass with zero errors and no regression to existing `/admin/exams` DOCX upload.

## Boundaries

- Non-goal: Multi-level nested folders, shared school/department banks, cognitive difficulty tagging (NB/TH/VD/VDC), and Quiz Game question-bank integration.
- Touch point: `DocxSplitEditor` & `azota-markup` — reused in `mode="question_bank"` without altering `/admin/exams/new` upload behavior.
- Touch point: `exams` & `exam_questions` — receive independent snapshots via `POST /api/question-bank/generate-exam` with zero foreign keys back to bank tables.

## References

- prd — _bmad-output/prd-epic-question-bank/prd-epic-question-bank.md, section Requirements
- architecture — _bmad-output/arch-epic-question-bank/arch-epic-question-bank.md, section Story seam contracts

## Notes

- Decision (2026-12-17): Adopted the 3-story vertical slice verbatim from `prd-epic-question-bank.md` (`Chunky story slice map`) in build order S1 → S2 → S3.
- Decision (2026-12-17): User declined a separate `ux-epic` companion; builders follow existing TPEdu admin and exam Tailwind UI conventions.

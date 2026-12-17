---
title: "Kho đề (Question / Exam Bank)"
template: prd-epic
version: 1.2.0
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - "User brief (2026-12-17)"
  - "src/lib/db/db.ts"
  - "src/lib/exam/azota-markup.ts"
  - "src/lib/classroom/classroom-constants.ts"
---

# Kho đề (Question / Exam Bank)

## Table of Contents

- [Context](#context) — Problem, users, scope boundaries, OKRs, shared nouns
- [Invariants](#invariants) — Five binding binary rules (`INV-1` to `INV-5`)
- [Journeys and flows](#journeys-and-flows) — End-to-end user journeys (`UJ-1` to `UJ-4`) and generation flowchart
- [Requirements](#requirements) — Atomic EARS requirements (`REQ-01` to `REQ-25`)
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes) — Validation, `[[CTX]]` atomicity, deletion, and permission edges
- [Instrumentation](#instrumentation) — Events and metrics verifying `OKR-1` and `OKR-2`
- [Seams](#seams) — Integration boundaries with existing exam import, exam creation, and subjects
- [Chunky story slice map](#chunky-story-slice-map) — Three journey stories and 100% REQ/OKR/INV coverage matrix
- [Open questions](#open-questions) — Deferred items and ownership

## Context

- **Problem & users:** Teachers on TPEdu currently prepare each exam by manually slicing and re-uploading DOCX files. They need a private **Question Bank** organized by **Subject** and **Bank Folder** (chapter, topic, semester, or study guide) so they can import questions once and generate structured **Exams** by standard **Part** (`I`–`IV`). **Superadmin** needs read-only visibility into all Teachers' Question Banks for oversight.
- **Shared nouns & systems touched:** **Teacher**, **Superadmin**, **Question Bank** (new admin tab alongside Exams, Assignments, and Classrooms), **Subject** (TPEdu standard high-school subjects), **Bank Folder** (flat folder bound to one Subject), **Bank Question**, **Part** (`I` Multiple Choice, `II` True/False, `III` Short Answer, `IV` Essay), **Shared Context Group** (`[[CTX]]` passage shared across consecutive questions), **Exam Creator**, **Exam Generator**, and **Exam** (saved snapshot with assets).
- **Out of scope:** Multi-level nested folders, shared school/department question banks, cognitive difficulty tagging (NB/TH/VD/VDC), and drawing questions from the Question Bank into Quiz Games.
- **Target outcomes (OKRs):**
  - **OKR-1 — Bank import reliability:** Teachers successfully import exam files into Bank Folders without losing questions, answers, or assets. Bands: Passable ≥ 90%, Good ≥ 97%, Excellent ≥ 99% valid import completion rate, measured from bank import audit logs.
  - **OKR-2 — Exam generation from bank:** Teachers successfully generate and save valid Exams from the Question Bank with zero duplicate questions and zero post-save corruption. Bands: Passable ≥ 95%, Good ≥ 99%, Excellent = 100% generation-to-save completion rate, measured from bank exam generation audit logs.

## Invariants

- **INV-1 — Subject isolation:** The Question Bank shall bind every Bank Folder to one Subject and restrict Exam-from-Bank folder selection to the chosen Subject.
- **INV-2 — Exam snapshot independence:** WHEN a Teacher saves an Exam from the Question Bank, the System shall copy Bank Questions and assets so bank changes never alter existing Exams.
- **INV-3 — No duplicate questions per exam:** The Exam Generator shall include each Bank Question at most once within a single generated Exam.
- **INV-4 — Private bank ownership:** The System shall restrict each Teacher to manage only their own Bank Folders and Bank Questions while granting Superadmin read-only visibility across all Teachers.
- **INV-5 — Atomic shared-context groups:** WHEN drawing questions for an Exam, the Exam Generator shall select or reject every Shared Context Group as an indivisible unit.

## Journeys and flows

### UJ-1 — Organize private Bank Folders by Subject
- **Protagonist:** Cô Lan (Physics Teacher) starting in the Teacher admin sidebar.
- **Beat 1:** Cô Lan opens the **Question Bank** tab alongside Exams, Assignments, and Classrooms (`REQ-01`).
- **Beat 2:** She clicks **New Folder**, enters `"Chương 1 - Dao động cơ"`, and selects Subject `"Vật lý"`; the Question Bank blocks saving if Subject is empty (`REQ-02`, `REQ-03`).
- **Beat 3:** She filters by `"Vật lý"` or searches `"Dao động"` and sees only her matching folders with question counts per Part (`REQ-04`).
- **Beat 4:** She renames a folder to `"Đề cương GK1 - Vật lý 12"` without losing its Subject or questions (`REQ-05`).
- **Resolution (alternate):** When deleting an obsolete folder containing 24 questions, she sees a confirmation warning with the exact question count; upon confirmation, the folder and its Bank Questions are removed while previously generated Exams remain intact (`REQ-06`, `INV-2`).

### UJ-2 — Import and maintain Bank Questions inside a folder
- **Protagonist:** Cô Lan inside Bank Folder `"Đề cương GK1 - Vật lý 12"`.
- **Beat 1:** She clicks **Import Questions** and uploads a 40-question DOCX study guide using the same split-editor flow as Exam creation (`REQ-07`).
- **Beat 2:** The Question Bank automatically classifies questions into standard Parts `I` (24 MC), `II` (8 TF), `III` (6 Short Answer), and `IV` (2 Essay), preserving a 2-question `[[CTX]]` Shared Context Group (`REQ-08`).
- **Beat 3:** If a malformed file yields zero valid questions, the Question Bank blocks saving and shows a clear parse error (`REQ-11`).
- **Beat 4:** Cô Lan confirms import; all 40 Bank Questions, answers, explanations, points, and images save into the folder and log the import outcome (`REQ-09`, `REQ-24`).
- **Resolution:** Back in the folder view, she filters by Part `II`, previews a question with formulas/images, edits a typo in its explanation, and deletes one outdated question (`REQ-10`).

### UJ-3 — Generate and save an Exam from the Question Bank
- **Protagonist:** Cô Lan in **Exam Creator** preparing a 45-minute midterm test.
- **Beat 1:** She selects **Generate from Question Bank** alongside the upload option (`REQ-12`) and picks Subject `"Vật lý"`; only her `"Vật lý"` Bank Folders appear (`REQ-13`). Switching Subject clears prior selections and previews (`REQ-14`).
- **Beat 2:** She selects 2 folders (`"Đề cương GK1"` and `"Chuyên đề Sóng"`). The Exam Generator displays available counts per Part (e.g., Part `I`: 48, Part `II`: 12, Part `III`: 10) and lets her narrow folders per Part (`REQ-15`). Entering 50 for Part `I` is blocked with the max available count (`REQ-16`).
- **Beat 3:** She configures Part `I`: 18 questions (0.25 pts each), Part `II`: 4 questions (1.0 pt each), Part `III`: 6 questions (0.25 pts each) (`REQ-19`) and clicks **Generate**. The Exam Generator draws random non-duplicate questions while keeping every `[[CTX]]` group intact (`REQ-17`, `INV-3`, `INV-5`). If atomic `[[CTX]]` groups cannot sum to the exact requested count, it blocks and suggests the nearest achievable count (`REQ-18`).
- **Beat 4:** In the preview, she clicks **Swap** on Question 5 (part of a 2-question `[[CTX]]` group) and the Exam Generator replaces the entire 2-question group with another unused 2-question group or warns if no replacement exists (`REQ-20`, `REQ-21`). She can also click **Regenerate** for a fresh draw (`REQ-20`).
- **Resolution:** Satisfied, she fills Exam metadata (title, duration, classes) and saves; the System writes an independent snapshot of all questions and assets into the new Exam and logs the generation outcome (`REQ-22`, `REQ-25`, `INV-2`).

### UJ-4 — Superadmin read-only bank inspection
- **Protagonist:** Thầy Minh (`superadmin`) auditing subject banks across the school.
- **Beat 1:** Thầy Minh opens **Question Bank** and filters by Teacher `"Cô Lan"` and Subject `"Vật lý"`.
- **Resolution:** He views Cô Lan's folders and Bank Questions in read-only mode; create/edit/delete controls apply only to his own personal bank (`REQ-23`, `INV-4`).

```mermaid
flowchart TD
    A["Open Exam Creator"] --> B["Select Generate from Question Bank"]
    B --> C["Choose 1 Subject"]
    C --> D["Select 1+ Owned Folders of Subject"]
    D --> E["Configure Part I-IV Counts, Folder Scope, Points"]
    E --> F{"Counts <= Available & Contexts Fit?"}
    F -- "No" --> G["Show Max Available or Nearest Achievable Count"]
    G --> E
    F -- "Yes" --> H["Random Non-Duplicate Draw (Atomic CTX Groups)"]
    H --> I["Preview Draft Exam"]
    I --> J{"Action?"}
    J -- "Swap Item / CTX Group" --> K{"Unused Pool Available?"}
    K -- "Yes" --> I
    K -- "No" --> L["Keep Item & Warn Teacher"] --> I
    J -- "Regenerate" --> H
    J -- "Save Exam" --> M["Copy Snapshot of Questions & Assets to Exam"]
```

## Requirements

### Folder management
- **REQ-01 — Admin Question Bank navigation:** The System shall display a Question Bank navigation tab in the Teacher admin menu alongside Exams, Assignments, and Classrooms.
- **REQ-02 — Create subject-bound folder:** WHEN a Teacher submits a Bank Folder name and one Subject, the Question Bank shall create a flat Bank Folder owned by that Teacher.
- **REQ-03 — Reject folder without subject:** IF a Teacher submits a new Bank Folder without selecting a Subject, THEN the Question Bank shall block creation and display a Subject validation message.
- **REQ-04 — Filter and search folders:** WHEN a Teacher filters by Subject or enters a search query, the Question Bank shall list only matching Bank Folders and Bank Questions.
- **REQ-05 — Rename Bank Folder:** WHEN a Teacher renames an owned Bank Folder, the Question Bank shall update the folder title without modifying its Subject or stored Bank Questions.
- **REQ-06 — Delete Bank Folder with confirmation:** WHEN a Teacher confirms deleting an owned Bank Folder after seeing its question count, the Question Bank shall remove that folder and its questions.

### Question import and maintenance
- **REQ-07 — Import exam files into folder:** WHEN a Teacher imports a DOCX or markup file into a Bank Folder, the Question Bank shall parse questions using the existing exam split flow.
- **REQ-08 — Auto-classify standard Parts and context:** WHEN parsing imported content, the Question Bank shall assign each Bank Question to standard Part I, II, III, or IV and preserve Shared Context Groups.
- **REQ-09 — Bulk save parsed questions:** WHEN a Teacher confirms parsed questions, the Question Bank shall save every valid Bank Question with its answers, explanations, points, and assets into the folder.
- **REQ-10 — Manage stored Bank Questions:** WHEN a Teacher opens a Bank Folder, the Question Bank shall allow previewing, filtering by Part, editing, and deleting individual Bank Questions.
- **REQ-11 — Reject empty or invalid import:** IF an imported file produces zero valid questions, THEN the Question Bank shall reject the save action and display a parse error message.

### Exam generation from Question Bank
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

### Access control and instrumentation
- **REQ-23 — Superadmin read-only bank inspection:** WHILE signed in as Superadmin, the Question Bank shall allow filtering and viewing all Teachers' Bank Folders and Bank Questions without mutating another Teacher's bank.
- **REQ-24 (OKR-1) — Record bank import outcomes:** WHEN a Teacher submits a bulk Bank Question import, the System shall log the Teacher ID, Bank Folder ID, imported question count, and outcome status.
- **REQ-25 (OKR-2) — Record bank exam generation outcomes:** WHEN a Teacher saves an Exam from the Question Bank, the System shall log Exam ID, Subject, folder count, question count, and outcome status.

## Rules, edge cases and failure modes

| Case | System behavior | Enforced by |
|---|---|---|
| Create folder without Subject | Block creation and show Subject validation message. | `REQ-03`, `INV-1` |
| Change Subject mid-generation | Clear selected Bank Folders and previewed draft questions to prevent cross-subject mixing. | `REQ-14`, `INV-1` |
| Delete non-empty Bank Folder | Display confirmation warning with exact question count; on confirm, delete folder and Bank Questions while preserving existing Exams. | `REQ-06`, `INV-2` |
| Edit or delete Bank Question used in past Exams | Existing Exams keep their independent snapshot of content, answers, points, and assets. | `REQ-22`, `INV-2` |
| Import produces zero valid questions | Reject save and display parse error message. | `REQ-11` |
| Request count exceeds available questions in Part | Block generation and display maximum available count. | `REQ-16` |
| Atomic `[[CTX]]` groups cannot sum to exact Part count | Block generation without splitting any `[[CTX]]` group and suggest nearest achievable count. | `REQ-18`, `INV-5` |
| Swap a question inside a `[[CTX]]` group | Replace the entire `[[CTX]]` group with an unused same-size group or combination; warn and keep current item if pool is exhausted. | `REQ-20`, `REQ-21`, `INV-5` |
| Teacher accesses another Teacher's folder or question | Deny access; only owner can view/mutate, and Superadmin has read-only view. | `REQ-23`, `INV-4` |

## Instrumentation

| Target OKR | Event / Log | Fields captured | Where read & owner | Measurement REQ |
|---|---|---|---|---|
| **OKR-1** (Bank import reliability) | `question_bank.import` audit event | `teacher_id`, `folder_id`, `question_count`, `status` (`success`/`failed`) | Superadmin Audit Log (`superadmin` / product owner) | `REQ-24 (OKR-1)` |
| **OKR-2** (Exam generation from bank) | `question_bank.generate_exam` audit event | `exam_id`, `teacher_id`, `subject`, `folder_count`, `total_questions`, `status` | Superadmin Audit Log (`superadmin` / product owner) | `REQ-25 (OKR-2)` |

## Seams

| External / Sibling System | What this epic needs or offers | Owner | Unavailable / Failure behavior |
|---|---|---|---|
| **DOCX & Markup Split Pipeline** (`DocxSplitEditor`, `azota-markup`) | Needs parsing of DOCX/markup into Parts `I`–`IV`, answers, explanations, `[[CTX]]` groups, and image assets. | TPEdu Exam module | Reject empty/unparseable files with clear error (`REQ-11`); never save partial corrupt records. |
| **Exam Creation & Delivery** (`/admin/exams`, `exams`, `exam_questions`) | Offers a complete snapshot of questions, points, and assets to create a standard Exam. | TPEdu Exam module | If Exam save fails, retain draft preview in UI so Teacher can retry without losing configuration. |
| **Subject Catalog** (`DEFAULT_THPT_SUBJECTS`) | Needs canonical Subject list for folder binding and filtering. | TPEdu Classroom module | Subject selector always falls back to the built-in static THPT subject list. |
| **Audit Log** (`audit-log`) | Offers structured `question_bank.*` events for OKR tracking and oversight. | TPEdu Superadmin module | Log write failure must not block Teacher's save action; report non-blocking warning server-side. |

## Chunky story slice map

1. **Story 1 — Subject-Scoped Question Bank Folders & Superadmin Visibility:** Deliver the **Question Bank** admin tab, private flat Bank Folder CRUD bound to one Subject, Subject/search filtering, confirmation-gated folder deletion, and Superadmin read-only inspection across all Teachers (`UJ-1`, `UJ-4`).
2. **Story 2 — Bulk DOCX/Markup Import & Question Maintenance in Folders:** Deliver bulk DOCX/markup import into a Bank Folder reusing the existing exam split flow (auto-classifying Parts `I`–`IV` and `[[CTX]]` groups), per-question preview/filter/edit/delete inside a folder, and import audit logging (`UJ-2`).
3. **Story 3 — Automated Exam Generation from Question Bank & Snapshot Save:** Deliver the **Generate from Question Bank** source in Exam Creator with Subject-isolated multi-folder selection, per-Part counts/folder scope/points configuration, atomic `[[CTX]]` non-duplicate random draw, preview/swap/regenerate, independent Exam snapshot save, and generation audit logging (`UJ-3`).

### 100% REQ Coverage Matrix

| Item | Owning Story |
|---|---|
| `INV-1`, `INV-4` | Story 1 |
| `INV-2`, `INV-3`, `INV-5` | Story 3 |
| `REQ-01`, `REQ-02`, `REQ-03`, `REQ-04`, `REQ-05`, `REQ-06`, `REQ-23` | Story 1 |
| `REQ-07`, `REQ-08`, `REQ-09`, `REQ-10`, `REQ-11`, `REQ-24 (OKR-1)` | Story 2 |
| `REQ-12`, `REQ-13`, `REQ-14`, `REQ-15`, `REQ-16`, `REQ-17`, `REQ-18`, `REQ-19`, `REQ-20`, `REQ-21`, `REQ-22`, `REQ-25 (OKR-2)` | Story 3 |

*Coverage check: 25/25 REQs (including 2/2 OKR measurement REQs) and 5/5 INVs mapped; 0 uncovered items.*

## Open questions

- **OQ-1 — Shared school/department banks:** Deferred to a future epic if schools request department-wide curated banks (Owner: Product; Needed when: post-v1 adoption review; Blocks: none in this epic).
- **OQ-2 — Cognitive difficulty matrix (NB/TH/VD/VDC) & Quiz Game source:** Deferred to a future epic once Teachers establish core Question Banks (Owner: Product; Needed when: post-v1; Blocks: none in this epic).

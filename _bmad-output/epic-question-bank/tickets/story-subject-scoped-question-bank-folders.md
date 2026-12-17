---
id: 1
type: story
title: "Subject-scoped Question Bank folders and Superadmin visibility"
parent: "epic-question-bank"
covers: ["REQ-01", "REQ-02", "REQ-03", "REQ-04", "REQ-05", "REQ-06", "REQ-23"]
okrs: []
invariants: ["INV-1", "INV-4"]
context:
  - "_bmad-output/prd-epic-question-bank/prd-epic-question-bank.md"
  - "_bmad-output/arch-epic-question-bank/arch-epic-question-bank.md"
after: []
refined: true
hitl: false
risk: low
---

# Subject-scoped Question Bank folders and Superadmin visibility

## Description

Teachers manage private flat Bank Folders bound to one Subject from the new Question Bank admin tab, while Superadmin inspects all teachers' banks read-only. This story establishes the `SCHEMA_VERSION = 17` tables and access control baseline for the epic.

## Requirements

- **REQ-01 — Admin Question Bank navigation:** The System shall display a Question Bank navigation tab in the Teacher admin menu alongside Exams, Assignments, and Classrooms.
- **REQ-02 — Create subject-bound folder:** WHEN a Teacher submits a Bank Folder name and one Subject, the Question Bank shall create a flat Bank Folder owned by that Teacher.
- **REQ-03 — Reject folder without subject:** IF a Teacher submits a new Bank Folder without selecting a Subject, THEN the Question Bank shall block creation and display a Subject validation message.
- **REQ-04 — Filter and search folders:** WHEN a Teacher filters by Subject or enters a search query, the Question Bank shall list only matching Bank Folders and Bank Questions.
- **REQ-05 — Rename Bank Folder:** WHEN a Teacher renames an owned Bank Folder, the Question Bank shall update the folder title without modifying its Subject or stored Bank Questions.
- **REQ-06 — Delete Bank Folder with confirmation:** WHEN a Teacher confirms deleting an owned Bank Folder after seeing its question count, the Question Bank shall remove that folder and its questions.
- **REQ-23 — Superadmin read-only bank inspection:** WHILE signed in as Superadmin, the Question Bank shall allow filtering and viewing all Teachers' Bank Folders and Bank Questions without mutating another Teacher's bank.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Subject isolation), `INV-4` (Private bank ownership)
- Must not change: Existing teacher permissions schema (`permissions.exams` gates access per `AD-6`); existing admin tabs and exam routes.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| REQ-01 | Teacher with `exams` permission opens `/admin` | Question Bank nav tab appears alongside Exams, Assignments, and Classrooms | Manual UI check |
| REQ-02 | Teacher submits folder name + Subject `"Vật lý"` | `201` folder created with `teacher_id = user.id` and `subject_name = "Vật lý"` | API / UI check |
| REQ-03 | Teacher submits folder name without Subject | `400` validation error; no folder created | Negative API / UI test |
| REQ-04 | Teacher filters by `"Vật lý"` or searches keyword | Only matching owned folders and question counts appear | API / UI check |
| REQ-05 | Teacher renames owned folder | Folder title updates; `subject_name` and questions remain unchanged | API / UI check |
| REQ-06 | Teacher clicks Delete on folder with questions | Confirmation dialog shows exact question count; confirm deletes folder and cascades questions | API / UI check |
| REQ-23 / INV-4 | Teacher B requests Teacher A's folder; Superadmin views Teacher A's folder and attempts PATCH/DELETE | Teacher B gets `403`/`404`; Superadmin `GET` succeeds read-only and `PATCH`/`DELETE` returns `403` | Auth & ACL negative test |

Verify: Sign in as Teacher A to create, filter, rename, and delete a Subject-bound folder; verify Teacher B cannot see it and Superadmin can view it read-only; run `npx tsc --noEmit` and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build`.

## References

- parent — _bmad-output/epic-question-bank/epic-question-bank.md, section Requirements
- architecture — _bmad-output/arch-epic-question-bank/arch-epic-question-bank.md, section Data schema and migrations (AD-2, AD-6)

---
title: 'Subject-scoped Question Bank folders and Superadmin visibility'
type: feature
ticket: '1'
created: '2026-12-17'
status: built
baseline_revision: '53fea45076114e5be90c37e3f24c53189b0339f5'
route: full
route_source: auto
risk: low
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

**Traces:** REQ-01, REQ-02, REQ-03, REQ-04, REQ-05, REQ-06, REQ-23, INV-1, INV-4

**Problem:** Teachers lack a subject-scoped Question Bank area in the admin navigation to organize reusable question folders, and Superadmin has no read-only view across teachers' banks.

**Approach:** Add `SCHEMA_VERSION = 17` tables (`question_bank_folders`, `question_bank_questions`), owner-only CRUD + Superadmin read-only APIs, a new Question Bank tab in `AdminShell` for Teachers, and a read-only Question Bank inspection tab in `/admin/users` for Superadmin.

## Boundaries & Constraints

**Always:** `INV-1` (Subject isolation: bind every Bank Folder to one canonical Subject), `INV-4` (Private bank ownership: Teachers view/mutate only their own folders; Superadmin has read-only visibility across all Teachers). Inherit `user.permissions.exams` per `AD-6`. Keep zero foreign keys from `exams`/`exam_questions` per `AD-2`.

**Never:** Never add barrel `index.ts` files in `src/lib/` or `src/components/`. Never alter existing `/admin/exams` or `/admin/users` teacher permission schemas. Never implement Story 2 bulk DOCX import (`epic-question-bank/2`) or Story 3 exam generation (`epic-question-bank/3`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| REQ-01 | Teacher nav visibility | Teacher with `permissions.exams = true` visits `/admin` | Question Bank tab renders beside Exams, Assignments, Classrooms; `/admin/question-bank` allowed | Teacher without `exams` permission sees no tab and gets access denied |
| REQ-02 | Create valid folder | `POST /api/question-bank/folders` `{ name, subject_name: "Vật lý" }` as Teacher | `201` folder created with `teacher_id = user.id`, `subject_name = "Vật lý"` | No error expected |
| REQ-03 / INV-1 | Missing or invalid subject | `POST /api/question-bank/folders` `{ name, subject_name: "" }` | No folder created | `400` validation error requiring 1 valid Subject |
| REQ-04 | Filter & search | `GET /api/question-bank/folders?subject_name=Vật+lý&q=Dao+động` | Returns only matching owned folders with per-Part question counts | Empty list when no match |
| REQ-05 | Rename folder | `PATCH /api/question-bank/folders/[id]` `{ name: "Đề cương GK1" }` as owner | `200` updated title; `subject_name` unchanged | `400` if empty name; `403`/`404` if non-owner |
| REQ-06 | Delete folder | `DELETE /api/question-bank/folders/[id]` after UI confirmation showing question count | `200` folder deleted and cascades `question_bank_questions` | `403`/`404` if non-owner |
| REQ-23 / INV-4 | Cross-teacher & Superadmin ACL | Teacher B requests Teacher A folder; Superadmin calls `GET` vs `PATCH`/`DELETE` | Teacher B denied (`403`/`404`); Superadmin `GET` succeeds with `read_only: true` and optional `?teacher_id=` filter | Superadmin `PATCH`/`DELETE` on another teacher's folder returns `403` |

</frozen-after-approval>

## Code Map

- `src/lib/db/db.ts` -- `SCHEMA_VERSION = 16` (line 7) and `initSchema()` (lines 134–430); bump to `17` and add `question_bank_folders`, `question_bank_questions`, and 5 indexes per `AD-2`.
- `src/lib/classroom/classroom-constants.ts` -- `DEFAULT_THPT_SUBJECTS` (13 canonical subjects); reuse for subject validation and dropdown options.
- `src/lib/auth/auth.ts` -- `getCurrentUser()` returns `AuthUser { id, name, email, role, permissions }`; reuse for all route handlers.
- `src/components/layout/AdminShell.tsx` -- `navItems` (lines 56–91) and `isRouteAllowed()` (lines 101–124); add `"Kho đề"` (`/admin/question-bank`, `requiredPermission: "exams"`). Note: lines 156–160 redirect `superadmin` to `/admin/users`.
- `src/app/admin/users/page.tsx` -- Superadmin workspace dynamically loading `SuperAdmin*Panel` tabs; add read-only `"Kho đề"` tab reusing `QuestionBankManager` in `superadmin` read-only mode.
- `src/components/layout/DialogProvider.tsx` -- `useDialog()` (`confirm`, `alert`); reuse for folder deletion confirmation showing exact question count (`REQ-06`).

## Tasks & Acceptance

**Execution:**
- [x] `src/lib/db/db.ts` -- Bump `SCHEMA_VERSION` to `17` and add `question_bank_folders`, `question_bank_questions`, and indexes in `initSchema()` -- Establishes additive schema per `AD-2` with `ON DELETE CASCADE` and zero FK from `exams`.
- [x] `src/lib/exam/question-bank-access.ts` -- Create ACL and subject validation helpers (`isValidBankSubject`, `getQuestionBankActor`, `assertFolderOwner`) -- Centralizes `INV-1`, `INV-4`, and `AD-6` checks across all routes.
- [x] `src/app/api/question-bank/folders/route.ts` -- Implement `GET` (list/filter by `subject_name`, `q`, and `teacher_id` for Superadmin, returning per-Part counts and teacher list for Superadmin) and `POST` (create folder) -- Delivers `REQ-02`, `REQ-03`, `REQ-04`, `REQ-23`.
- [x] `src/app/api/question-bank/folders/[id]/route.ts` -- Implement `GET` (folder details + stored questions preview, read-only for Superadmin), `PATCH` (owner rename), and `DELETE` (owner cascade delete) -- Delivers `REQ-05`, `REQ-06`, `REQ-23`.
- [x] `src/components/exam/QuestionBankManager.tsx` -- Build reusable Question Bank folder list/filter/create/rename/delete UI supporting `readOnly` Superadmin inspection mode (teacher filter + read-only folder preview drawer) -- Delivers Teacher & Superadmin UX matching TPEdu Tailwind conventions.
- [x] `src/app/admin/question-bank/page.tsx` and `src/components/layout/AdminShell.tsx` -- Add `"Kho đề"` nav item & route guard in `AdminShell` and create `/admin/question-bank` page -- Delivers `REQ-01`.
- [x] `src/app/admin/users/page.tsx` -- Add read-only `"Kho đề"` tab for `superadmin` rendering `QuestionBankManager` with `isSuperAdminView` -- Delivers `REQ-23` inside TPEdu's existing Superadmin workspace without breaking `AdminShell` redirects.

**Acceptance Criteria:**
- REQ-01: The System shall display a Question Bank tab in `AdminShell` for Teachers with `permissions.exams` and allow `/admin/question-bank`.
- REQ-02: WHEN a Teacher submits a folder name and one canonical Subject, the Question Bank shall persist a flat owned folder.
- REQ-03: IF a Teacher submits a folder without a valid Subject, THEN the Question Bank shall return `400` and block creation.
- REQ-04: WHEN filtering by Subject or search query, the Question Bank shall return only matching folders and counts.
- REQ-05: WHEN the owning Teacher renames a folder, the Question Bank shall update only its name and `updated_at`.
- REQ-06: WHEN the owning Teacher confirms deleting a folder after seeing its question count, the Question Bank shall delete the folder and cascade its questions.
- REQ-23: WHILE signed in as Superadmin, the Question Bank shall allow filtering and viewing all Teachers' folders and questions read-only and reject mutations to another Teacher's folder with `403`.

## Implementation Notes

- Implemented `SCHEMA_VERSION = 17` (`question_bank_folders`, `question_bank_questions`), ACL helpers, `/api/question-bank/folders`, `/api/question-bank/folders/[id]`, `QuestionBankManager`, `/admin/question-bank`, and Superadmin read-only tab in `/admin/users`.
- Quick review surfaced 4 patchable findings (Vietnamese case-insensitive search on SQLite `LOWER()`, non-object JSON body guard, preview drawer `AbortController` race fix, and invalid `teacher_id` `400` validation); all 4 patched and verified with `npx tsc --noEmit` and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build`.

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — Verdicts: high=0, medium=2, low=2, false=0, maybe-false=0

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| Vietnamese case-insensitive search broken by SQLite ASCII-only `LOWER()` and unescaped `LIKE` wildcards (`folders/route.ts:64-70`, `folders/[id]/route.ts:87-93`) | medium | patch | Verified: SQLite `LOWER('Đề cương')` leaves `'Đ'` uppercase, failing to match JS `'%đề cương%'`; filtering `q` with JS `.toLocaleLowerCase("vi").includes(...)` fixes both Unicode folding and wildcard escaping. |
| Non-object JSON body (`null`/array/primitive) throws `TypeError` (`500`) in `POST`/`PATCH` (`folders/route.ts:115-124`, `folders/[id]/route.ts:157-164`) | low | patch | Verified: `request.json()` succeeds on `null`, causing `body.name` to throw instead of returning `400`. Trivial object guard fixes both routes. |
| Stale preview response re-opens closed drawer or overwrites active folder & duplicate fetch on `openPreview` (`QuestionBankManager.tsx:170-213`) | medium | patch | Verified: `loadFolderPreview` lacks request-ID / `AbortController` guard; closing or switching folders while a fetch is in flight overwrites state. |
| Invalid non-empty `teacher_id` query param silently ignored for Superadmin (`folders/route.ts:46-53`) | low | patch | Verified: `if (Number.isInteger(teacherId) && teacherId > 0)` lacks `else` branch; return `400` on invalid non-empty `teacher_id`. |

## Design Notes

- Keep `superadmin` read-only bank inspection inside `/admin/users/page.tsx` as a dynamic tab (matching `SuperAdminExamArchivesPanel` and `SuperAdminAuditLogsPanel`) because `AdminShell.tsx` explicitly redirects `admin`/`superadmin` to `/admin/users`.
- Folder list `GET /api/question-bank/folders` returns aggregate counts (`total_questions`, `part1_count`, `part2_count`, `part3_count`, `part4_count`) via correlated SQL subqueries (matching `src/app/api/exams/route.ts`) so Story 2 and Story 3 reuse the exact same list DTO without schema changes.

## Verification

**Commands:**
- `npx tsc --noEmit` -- expected: Exit code 0 with zero TypeScript errors.
- `PATH="/opt/homebrew/bin:$PATH" npm run cf:build` -- expected: Exit code 0 and `.open-next/worker.js` produced cleanly.

**Manual checks (if no CLI):**
- Inspect `question_bank_folders` and `question_bank_questions` DDL in `src/lib/db/db.ts` against `AD-2`, and verify ACL checks in both API routes enforce `INV-4` and `AD-6`.

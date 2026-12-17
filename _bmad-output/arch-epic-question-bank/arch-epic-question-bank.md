---
title: "Epic Technical Design — Kho đề (Question / Exam Bank)"
template: arch-epic
version: 1.1.0
status: final
created: "2026-12-17"
updated: "2026-12-17"
sources:
  - "../prd-epic-question-bank/prd-epic-question-bank.md"
  - "../../src/lib/db/db.ts"
  - "../../src/app/api/exams/route.ts"
  - "../../src/app/api/exams/parse-docx/route.ts"
  - "../../src/lib/exam/azota-markup.ts"
  - "../../src/lib/auth/teacher-permissions.ts"
  - "../../src/components/exam/DocxSplitEditor.tsx"
  - "../../package.json"
---

# Epic Technical Design — Kho đề (Question / Exam Bank)

## Table of Contents

- [Context and inherited spine](#context-and-inherited-spine) — Driving PRD, OKRs, invariants, and standalone paradigm
- [Codebase grounding](#codebase-grounding) — Inspected TPEdu modules, auth, DB, and UI seams
- [Story seam contracts](#story-seam-contracts) — Shared API routes, DTOs, error codes, and TypeScript helper contracts
- [Data schema and migrations](#data-schema-and-migrations) — `SCHEMA_VERSION = 17` DDL, indexes, ER diagram, and migration safety
- [Component and state flows](#component-and-state-flows) — Atomic `[[CTX]]` draw/swap algorithm, snapshot asset namespacing, and sequence flow
- [Invariants and decisions](#invariants-and-decisions) — Architectural decisions `AD-1` through `AD-6`
- [Stack](#stack) — Verified pinned versions from `package.json`
- [Spine impact and deferred](#spine-impact-and-deferred) — Parent spine impact and per-story details deferred to `bmad-build`
- [Open questions](#open-questions) — Unsettled technical items

## Context and inherited spine

- **Driving Epic PRD:** [prd-epic-question-bank.md](../prd-epic-question-bank/prd-epic-question-bank.md) (`status: final`), governing `REQ-01`–`REQ-25` across 3 chunky stories.
- **Target OKRs:**
  - **OKR-1 — Bank import reliability:** Passable ≥ 90%, Good ≥ 97%, Excellent ≥ 99% valid import completion rate (`REQ-24`).
  - **OKR-2 — Exam generation from bank:** Passable ≥ 95%, Good ≥ 99%, Excellent = 100% generation-to-save completion rate (`REQ-25`).
- **Binding invariants:** Subject isolation (`INV-1`), Exam snapshot independence (`INV-2`), No duplicate questions per exam (`INV-3`), Private bank ownership (`INV-4`), Atomic shared-context groups (`INV-5`).
- **Standalone paradigm (no parent `arch-spine`):** Next.js 15 App Router monolith deployed to Cloudflare Workers via `@opennextjs/cloudflare`, backed by libSQL/Turso (`@libsql/client/web`) with schema versioned in `src/lib/db/db.ts`, cookie-session auth via `getCurrentUser()`, and `recordAuditLog()` telemetry. No barrel `index.ts` files in `src/lib/` or `src/components/`.

## Codebase grounding

- **Database ([db.ts](../../src/lib/db/db.ts)):** Currently `SCHEMA_VERSION = 16`. `DbClient` exposes `get`, `all`, `run`, `exec`, `transaction`, and `batch` (200-statement chunk convention). `exams` stores `assets_json TEXT DEFAULT '{}'` inline; `exam_questions` stores `part`, `question_type`, `content`, `option_a..d`, `correct_option`, `explanation`, `points`.
- **Exam creation ([api/exams/route.ts](../../src/app/api/exams/route.ts)):** Enforces 8MB body cap, `user.role === "teacher"` + `user.permissions.exams`, classroom access verification via `getTeacherAccessibleClassrooms` / `getSchoolRegularClassrooms`, unique `share_code` via `generateCode("DE", 4)`, and `recordAuditLog`.
- **DOCX & markup pipeline ([parse-docx/route.ts](../../src/app/api/exams/parse-docx/route.ts), [azota-markup.ts](../../src/lib/exam/azota-markup.ts)):** `POST /api/exams/parse-docx` accepts `.docx` ≤ 20MB and returns `{ title, markup, assets, parsed }`. `splitQuestionContext()` and `groupQuestionsByContext()` group consecutive questions sharing an identical `[[CTX]]...[[/CTX]]` passage within the same Part (`I`–`IV`).
- **Permissions ([teacher-permissions.ts](../../src/lib/auth/teacher-permissions.ts)):** `TeacherPermissionKey` includes `exams`; `users.role` is one of `superadmin | admin | teacher | student`.
- **Subjects ([classroom-constants.ts](../../src/lib/classroom/classroom-constants.ts)):** `DEFAULT_THPT_SUBJECTS` defines 13 canonical THPT subjects.
- **Admin UI & editor ([AdminShell.tsx](../../src/components/layout/AdminShell.tsx), [DocxSplitEditor.tsx](../../src/components/exam/DocxSplitEditor.tsx)):** `AdminShell` renders navigation items gated by role and `user.permissions`. `DocxSplitEditor` (1,545 lines) owns DOCX upload, live markup editing, preview, and answer/explanation overrides.

## Story seam contracts

### REST API endpoints

| Endpoint | Methods | Auth & ACL | Purpose & Story |
|---|---|---|---|
| `/api/question-bank/folders` | `GET`, `POST` | `GET`: Teacher (`permissions.exams`) sees own folders; `superadmin` sees all (optional `?teacher_id=&subject_name=&q=`). `POST`: Teacher (`permissions.exams`) creates own folder. | List/filter & create flat subject-bound folders (`REQ-02`–`REQ-04`, `REQ-23`, Story 1) |
| `/api/question-bank/folders/[id]` | `GET`, `PATCH`, `DELETE` | `GET`: Owner or `superadmin` (read-only flag returned). `PATCH`/`DELETE`: Owner only (`folder.teacher_id === user.id`). | Inspect folder + questions, rename, delete with cascade (`REQ-05`, `REQ-06`, `REQ-10`, `REQ-23`, Story 1 & 2) |
| `/api/question-bank/folders/[id]/import` | `POST` | Owner only (`folder.teacher_id === user.id`). | Bulk save parsed questions + per-question `assets_json` + `context_group_key` + `question_bank.import` audit log (`REQ-07`–`REQ-09`, `REQ-11`, `REQ-24`, Story 2) |
| `/api/question-bank/questions/[id]` | `PATCH`, `DELETE` | Owner only (`question.teacher_id === user.id`). | Edit or delete individual Bank Question (`REQ-10`, Story 2) |
| `/api/question-bank/draw` | `POST` | Teacher (`permissions.exams`), owned folders of 1 Subject only. | Execute random non-duplicate atomic `[[CTX]]` draw or single/group swap, returning preview payload (`REQ-13`–`REQ-21`, Story 3) |
| `/api/question-bank/generate-exam` | `POST` | Teacher (`permissions.exams`), owned `bank_question_ids` only. | Server-side snapshot copy of selected questions + namespaced assets into `exams`, `exam_questions`, `exam_classrooms` + `question_bank.generate_exam` audit log (`REQ-19`, `REQ-22`, `REQ-25`, Story 3) |

### Key request / response DTOs

- **Import payload (`POST /api/question-bank/folders/[id]/import`):**
  ```ts
  interface BankImportRequest {
    questions: Array<{
      part: "I" | "II" | "III" | "IV";
      question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
      content: string;
      option_a: string;
      option_b: string;
      option_c: string;
      option_d: string;
      correct_option: string;
      explanation: string;
      points: number;
    }>;
    assets: Record<string, { dataUrl: string; mimeType?: string; width?: number; height?: number }>;
  }
  ```
- **Draw / Swap payload (`POST /api/question-bank/draw`):**
  ```ts
  interface BankDrawRequest {
    mode: "draw" | "swap";
    subject_name: string;
    folder_ids: number[];
    parts: Array<{
      part: "I" | "II" | "III" | "IV";
      count: number;
      folder_ids?: number[]; // optional per-Part subset of top-level folder_ids
    }>;
    // Required only when mode === "swap"
    exclude_question_ids?: number[];
    swap_part?: "I" | "II" | "III" | "IV";
    swap_unit_size?: number;
  }
  ```
  - Error responses:
    - `400 { code: "EXCEEDS_AVAILABLE", part, requested, available }` (`REQ-16`)
    - `422 { code: "UNSOLVABLE_CONTEXT_COMBINATION", part, requested, nearest_achievable: number[] }` (`REQ-18`)
    - `200 { swapped: false, code: "POOL_EXHAUSTED" }` on swap with no unused candidate (`REQ-21`)
- **Snapshot Exam Save (`POST /api/question-bank/generate-exam`):**
  ```ts
  interface BankGenerateExamRequest {
    subject_name: string;
    source_folder_ids: number[];
    title: string;
    description?: string;
    classroom_ids: number[];
    scope?: "class" | "grade" | "school";
    target_grade?: string;
    duration_minutes: number;
    is_published?: boolean;
    show_answers?: number;
    shuffle_questions?: boolean;
    shuffle_parts?: Array<"I" | "II" | "III">;
    max_attempts?: number;
    start_time?: string;
    due_date?: string;
    items: Array<{
      bank_question_id: number;
      points: number; // configured per-Part or per-question override
    }>;
  }
  ```

### Shared library modules (strict domain placement)
- `src/lib/exam/question-bank-assets.ts` — Pure helpers: `extractReferencedAssetKeys(question)`, `sliceQuestionAssets(question, allAssets)`, and `namespaceQuestionAssets(question, assets, prefix)`.
- `src/lib/exam/question-bank-draw.ts` — Pure deterministic/randomized engine: `buildDrawUnits(questions)`, `drawExactAtomicUnits(units, targetCount, rng)`, `findNearestAchievableCounts(units, targetCount)`, and `swapAtomicUnit(units, excludedIds, targetSize, rng)`.
- `src/lib/exam/question-bank-access.ts` — Server ACL helpers enforcing `INV-4` (`assertTeacherExamAccess`, `assertFolderOwner`, `canReadQuestionBank`).

## Data schema and migrations

Bump `SCHEMA_VERSION` in `src/lib/db/db.ts` from `16` to `17` and add two additive tables inside `initSchema()` (`CREATE TABLE IF NOT EXISTS` — zero breaking changes, safe forward-only migration, trivial rollback by dropping the two new tables if unused):

```sql
CREATE TABLE IF NOT EXISTS question_bank_folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_name TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_qb_folders_teacher_subject
  ON question_bank_folders(teacher_id, subject_name);
CREATE INDEX IF NOT EXISTS idx_qb_folders_subject
  ON question_bank_folders(subject_name);

CREATE TABLE IF NOT EXISTS question_bank_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  folder_id INTEGER NOT NULL REFERENCES question_bank_folders(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  part TEXT NOT NULL DEFAULT 'I' CHECK(part IN ('I', 'II', 'III', 'IV')),
  question_type TEXT NOT NULL DEFAULT 'multiple_choice'
    CHECK(question_type IN ('multiple_choice', 'true_false', 'short_answer', 'essay')),
  context_group_key TEXT NOT NULL DEFAULT '',
  context_order INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL,
  option_a TEXT NOT NULL DEFAULT '',
  option_b TEXT NOT NULL DEFAULT '',
  option_c TEXT NOT NULL DEFAULT '',
  option_d TEXT NOT NULL DEFAULT '',
  correct_option TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  points REAL NOT NULL DEFAULT 1.0,
  assets_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_qb_questions_folder_part
  ON question_bank_questions(folder_id, part);
CREATE INDEX IF NOT EXISTS idx_qb_questions_teacher_folder
  ON question_bank_questions(teacher_id, folder_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_context
  ON question_bank_questions(folder_id, context_group_key);
```

- **Isolation keys:** Every query filters by `teacher_id = ?` for Teachers (`INV-4`). Deleting a `question_bank_folders` row cascades to `question_bank_questions` via `ON DELETE CASCADE` (`REQ-06`) with zero foreign key links from `exams` or `exam_questions` (`INV-2`).
- **Context grouping:** During bulk import (`POST .../import`), `groupQuestionsByContext()` partitions consecutive questions with identical non-empty `[[CTX]]` text in the same Part. Groups with `items.length > 1` receive a unique `context_group_key` (`ctx_<timestamp>_<rand>_<groupIdx>`) and `context_order = 0..k-1`; standalone questions keep `context_group_key = ''`.

```mermaid
erDiagram
    users ||--o{ question_bank_folders : "owns (teacher_id)"
    question_bank_folders ||--o{ question_bank_questions : "contains (ON DELETE CASCADE)"
    users ||--o{ exams : "creates (teacher_id)"
    exams ||--o{ exam_questions : "snapshot owns (ON DELETE CASCADE)"
    question_bank_questions ..o{ exam_questions : "copied as snapshot (no FK)"
```

## Component and state flows

### 1. Atomic `[[CTX]]` subset-sum draw & swap (`src/lib/exam/question-bank-draw.ts`)
1. Partition candidate rows for a Part into **Draw Units**: standalone rows (`size = 1`) and `context_group_key` groups (`size = k`, ordered by `context_order`).
2. If `sum(unit.size) < requested`, immediately return `EXCEEDS_AVAILABLE` (`REQ-16`).
3. Shuffle units using Fisher-Yates so every generation produces a fresh random selection (`REQ-17`).
4. Run 1D boolean subset-sum DP up to `maxCheck = Math.min(totalAvailable, requested + maxUnitSize)` storing predecessor pointers (`parentUnitIndex[sum]`). Complexity is $O(m \cdot T)$ (< 1ms on Cloudflare Workers for typical banks).
5. If `reachable[requested]` is true, backtrack to reconstruct the exact unit set, expand units in `context_order`, and return ordered questions (guaranteed zero duplicates `INV-3` and atomic `[[CTX]]` `INV-5`).
6. If `reachable[requested]` is false, find the closest reachable sums below and above `requested` and return `UNSOLVABLE_CONTEXT_COMBINATION` with `nearest_achievable` (`REQ-18`).
7. **Swap (`mode = "swap"`):** Filter out all units containing any `exclude_question_ids`. Prefer a random unused unit of exact `swap_unit_size`; if `swap_unit_size > 1` and none exists, run subset-sum for `swap_unit_size` across unused units. If impossible, return `{ swapped: false, code: "POOL_EXHAUSTED" }` (`REQ-20`, `REQ-21`).

### 2. Asset isolation & snapshot copy
- **On import:** For each parsed question, scan `content`, `option_a..d`, and `explanation` for `[img:$key$]` tokens and store only referenced keys in `question_bank_questions.assets_json`.
- **On `POST /api/question-bank/generate-exam`:** Fetch owned `question_bank_questions` rows by ID, verify every row belongs to `user.id` and `subject_name` (`INV-1`, `INV-4`), rewrite each question's `[img:$origKey$]` references to `[img:$qb_<qId>_<origKey>$]`, merge into a single `exams.assets_json`, and batch-insert `exams`, `exam_classrooms`, and `exam_questions` in 200-statement chunks with rollback cleanup on error (matching `src/app/api/exams/route.ts`).

### 3. `DocxSplitEditor` reuse boundary
- Extend `DocxSplitEditorProps` in `src/components/exam/DocxSplitEditor.tsx` with optional `mode?: "exam" | "question_bank"` (default `"exam"`) and `bankTarget?: { folderId: number; folderName: string; subjectName: string; onImported: (count: number) => void }`.
- When `mode === "question_bank"`, reuse 100% of upload (`POST /api/exams/parse-docx`), markup editing, preview, and answer/explanation overrides, while replacing the Exam Publish modal with a single **"Lưu vào thư mục kho đề"** action calling `POST /api/question-bank/folders/[id]/import`.
- Place new UI components strictly in `src/components/exam/` (e.g., `QuestionBankManager.tsx`, `QuestionBankFolderDetail.tsx`, `ExamFromBankBuilder.tsx`) and routes at `src/app/admin/question-bank/page.tsx` and `src/app/admin/question-bank/[id]/page.tsx`.

```mermaid
sequenceDiagram
    participant T as Teacher UI (ExamFromBankBuilder)
    participant Draw as POST /api/question-bank/draw
    participant Save as POST /api/question-bank/generate-exam
    participant DB as libSQL / Turso

    T->>Draw: subject, folder_ids, part counts
    Draw->>DB: SELECT owned questions in subject folders
    DB-->>Draw: BankQuestion rows
    Draw->>Draw: Build atomic CTX units + shuffled subset-sum DP
    alt Exact match found
        Draw-->>T: 200 preview items (with unit metadata)
    else Unsolvable CTX combination
        Draw-->>T: 422 UNSOLVABLE_CONTEXT_COMBINATION + nearest_achievable
    end
    T->>Save: metadata + items[{bank_question_id, points}]
    Save->>DB: Verify ownership + subject, load content & assets_json
    Save->>Save: Namespace [img:$qb_<id>_<key>$] & merge assets_json
    Save->>DB: Batch INSERT exams, exam_classrooms, exam_questions
    Save->>DB: recordAuditLog(question_bank.generate_exam)
    Save-->>T: 201 { exam: { id, share_code, title } }
```

## Invariants and decisions

### AD-1 — Per-question `assets_json` with snapshot key namespacing
- **Binds:** `INV-2`, `REQ-09`, `REQ-22`, `OKR-1`, `OKR-2`.
- **Prevents:** Image key collisions (`img_1`) when merging questions from multiple folders and broken images after bank edits or deletions.
- **Rule:** The Question Bank shall store only referenced image assets in each `question_bank_questions.assets_json` row and prefix every asset key with `qb_<questionId>_` during Exam snapshot creation.
- **Why:** Guarantees zero cross-folder collisions and self-contained Exam snapshots without adding an external asset table.

### AD-2 — Additive `SCHEMA_VERSION = 17` tables with zero FK from Exams
- **Binds:** `INV-1`, `INV-2`, `INV-4`, `REQ-02`, `REQ-06`.
- **Prevents:** Cascading bank deletions from corrupting student-facing Exams or breaking existing schema migrations.
- **Rule:** The Database shall store Question Bank folders and questions in `question_bank_folders` and `question_bank_questions` with `ON DELETE CASCADE` between them and zero foreign keys from `exams` or `exam_questions`.
- **Why:** Keeps bank lifecycle completely decoupled from live exam delivery and grading.

### AD-3 — Server-side atomic `[[CTX]]` subset-sum draw and swap
- **Binds:** `INV-3`, `INV-5`, `REQ-16`, `REQ-17`, `REQ-18`, `REQ-20`, `REQ-21`, `OKR-2`.
- **Prevents:** Split reading passages, duplicate questions, or silent count drift during random exam assembly.
- **Rule:** The Exam Generator shall group questions by `context_group_key` and solve exact Part counts via shuffled subset-sum DP, returning `UNSOLVABLE_CONTEXT_COMBINATION` with nearest achievable counts when no exact fit exists.
- **Why:** Runs in under 1ms on Cloudflare Workers with deterministic correctness and clear teacher feedback.

### AD-4 — Server-hydrated Exam snapshot endpoint
- **Binds:** `INV-1`, `INV-2`, `INV-4`, `REQ-22`, `REQ-25`, `OKR-2`.
- **Prevents:** Hitting the 8MB client payload cap when re-uploading inline images and prevents client tampering with bank ownership or content.
- **Rule:** The System shall save bank-generated Exams through `POST /api/question-bank/generate-exam` using verified `bank_question_ids` hydrated server-side from libSQL.
- **Why:** Reuses server authority for ACL and subject checks while keeping browser requests lightweight.

### AD-5 — Reuse `DocxSplitEditor` via `mode="question_bank"` prop
- **Binds:** `REQ-07`, `REQ-08`, `REQ-09`, `REQ-11`, `OKR-1`.
- **Prevents:** Duplicating 1,500+ lines of DOCX parsing, markup editing, and preview logic or introducing regressions into `/admin/exams/new`.
- **Rule:** The Question Bank UI shall invoke `DocxSplitEditor` with `mode="question_bank"` and `bankTarget` to reuse the existing DOCX split flow while targeting the folder import endpoint.
- **Why:** Lowest diff surface and guaranteed parsing parity between Exam upload and Bank import.

### AD-6 — Inherit `permissions.exams` with owner-only mutations and Superadmin read-only
- **Binds:** `INV-4`, `REQ-01`, `REQ-23`.
- **Prevents:** Lockout of existing teachers on rollout and accidental cross-teacher or Superadmin mutation of private banks.
- **Rule:** The Question Bank shall gate Teacher access using `user.permissions.exams`, enforce `teacher_id === user.id` on all mutations, and grant `superadmin` read-only access to folder and question `GET` routes.
- **Why:** Zero permission migration needed while strictly satisfying private ownership and Superadmin oversight.

## Stack

| Name | Version |
|---|---|
| `next` | `^15.5.29` |
| `react` / `react-dom` | `^19.3.1` |
| `typescript` | `^5.7.2` |
| `tailwindcss` | `^4.0.0` |
| `@libsql/client` | `^0.18.0` |
| `@opennextjs/cloudflare` | `^1.21.0` |
| `wrangler` | `^4.172.1` |
| `lucide-react` | `^0.468.0` |

*No new runtime or dev dependencies are introduced.*

## Spine impact and deferred

- **Parent `arch-spine` impact:** None (standalone epic).
- **Deferred to `bmad-build` (per-story implementation planning):** Exact Tailwind layout and modal styling for `QuestionBankManager`, `QuestionBankFolderDetail`, and `ExamFromBankBuilder`; unit test file placement for `question-bank-draw.ts` and `question-bank-assets.ts`; pagination thresholds if a single folder exceeds 200 questions; and verification commands (`npx tsc --noEmit` and `PATH="/opt/homebrew/bin:$PATH" npm run cf:build`).

## Open questions

None blocking implementation.

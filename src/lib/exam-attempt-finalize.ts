import type { DbExecutor } from "./db";

export const ATTEMPT_SUBMIT_GRACE_MS = 15_000;

export interface GradeableQuestion {
  id: number;
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
  correct_option: string;
  points: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __azotaAttemptDraftColsReady: boolean | undefined;
}

/**
 * Lazily ensures `draft_answers_json`, `draft_updated_at`, and `student_class` columns exist on `exam_attempts`.
 * Cached per isolate so it runs at most once per cold start.
 */
export async function ensureExamAttemptDraftColumns(db: DbExecutor): Promise<void> {
  if (global.__azotaAttemptDraftColsReady) return;
  const alterStatements = [
    "ALTER TABLE exam_attempts ADD COLUMN draft_answers_json TEXT DEFAULT NULL",
    "ALTER TABLE exam_attempts ADD COLUMN draft_updated_at INTEGER DEFAULT NULL",
    "ALTER TABLE exam_attempts ADD COLUMN student_class TEXT DEFAULT ''",
  ];
  for (const sql of alterStatements) {
    try {
      await db.run(sql);
    } catch {
      // Ignore duplicate column error if already added
    }
  }
  global.__azotaAttemptDraftColsReady = true;
}

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export function gradeExamAnswers(
  questions: GradeableQuestion[],
  answers: Record<string, string>
): {
  correctCount: number;
  earnedPoints: number;
  totalPoints: number;
  score: number;
} {
  let correctCount = 0;
  let earnedPoints = 0;
  let totalPoints = 0;

  for (const q of questions) {
    const selectedRaw = typeof answers[String(q.id)] === "string" ? answers[String(q.id)] : "";
    const qType = q.question_type || "multiple_choice";
    totalPoints += q.points;

    let earnedForQ = 0;
    if (qType === "multiple_choice") {
      if (selectedRaw.toUpperCase() === q.correct_option.toUpperCase()) {
        correctCount += 1;
        earnedForQ = q.points;
      }
    } else if (qType === "true_false") {
      const expectedParts = q.correct_option.split(",").map((s) => s.trim().toUpperCase());
      const studentParts = selectedRaw.split(",").map((s) => s.trim().toUpperCase());
      let matchedSub = 0;
      for (let i = 0; i < 4; i++) {
        if (studentParts[i] && expectedParts[i] && studentParts[i] === expectedParts[i]) {
          matchedSub += 1;
        }
      }
      const ratioMap: Record<number, number> = { 0: 0, 1: 0.1, 2: 0.25, 3: 0.5, 4: 1.0 };
      earnedForQ = q.points * (ratioMap[matchedSub] ?? 0);
      if (matchedSub === 4) {
        correctCount += 1;
      }
    } else if (qType === "short_answer") {
      if (
        Boolean(selectedRaw.trim()) &&
        normalizeShortAnswer(selectedRaw) === normalizeShortAnswer(q.correct_option)
      ) {
        correctCount += 1;
        earnedForQ = q.points;
      }
    }

    earnedPoints += earnedForQ;
  }

  const score =
    totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 10 * 100) / 100 : 0;

  return { correctCount, earnedPoints, totalPoints, score };
}

interface ExpiredAttemptRow {
  id: number;
  exam_id: number;
  student_user_id: number;
  started_at: number;
  expires_at: number;
  draft_answers_json: string | null;
  student_class: string | null;
  student_name: string;
  duration_minutes: number;
  fallback_classroom_name: string | null;
}

async function finalizeAttemptRows(
  db: DbExecutor,
  expiredRows: ExpiredAttemptRow[]
): Promise<number> {
  if (expiredRows.length === 0) return 0;

  // Cache questions per exam_id within this batch
  const questionsByExam = new Map<number, GradeableQuestion[]>();
  let finalizedCount = 0;

  for (const row of expiredRows) {
    let answers: Record<string, string> = {};
    if (row.draft_answers_json) {
      try {
        const parsed = JSON.parse(row.draft_answers_json);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          answers = parsed as Record<string, string>;
        }
      } catch {
        answers = {};
      }
    }

    // Atomic claim: prevents duplicate submissions if teacher & student trigger simultaneously
    const claimRes = await db.run(
      "UPDATE exam_attempts SET submitted_at = ? WHERE id = ? AND submitted_at IS NULL",
      row.expires_at,
      row.id
    );
    if (claimRes.changes === 0) continue;

    try {
      let questions = questionsByExam.get(row.exam_id);
      if (!questions) {
        questions = await db.all<GradeableQuestion>(
          `SELECT id, question_type, correct_option, points
           FROM exam_questions
           WHERE exam_id = ?
           ORDER BY order_index ASC`,
          row.exam_id
        );
        questionsByExam.set(row.exam_id, questions);
      }

      const { correctCount, score } = gradeExamAnswers(questions, answers);
      const maxDurationSeconds = Math.max(1, Number(row.duration_minutes || 15)) * 60;
      const durationSeconds = Math.min(
        maxDurationSeconds,
        Math.max(1, Math.round((row.expires_at - row.started_at) / 1000))
      );
      const studentClass = (row.student_class || row.fallback_classroom_name || "")
        .trim()
        .slice(0, 100);

      await db.run(
        `INSERT INTO exam_submissions
           (exam_id, student_user_id, student_name, student_class, answers_json, correct_count, total_questions, score, duration_seconds)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        row.exam_id,
        row.student_user_id,
        row.student_name,
        studentClass,
        JSON.stringify(answers),
        correctCount,
        questions.length,
        score,
        durationSeconds
      );
      finalizedCount += 1;
    } catch (err) {
      // Release claim if insert failed so a subsequent read can retry
      try {
        await db.run("UPDATE exam_attempts SET submitted_at = NULL WHERE id = ?", row.id);
      } catch {
        // ignore rollback error
      }
      console.error("Auto-finalize attempt error:", err instanceof Error ? err.message : err);
    }
  }

  return finalizedCount;
}

/**
 * Auto-grades and records official submissions for any expired attempts of an exam
 * that have saved draft answers (e.g., student disconnected, closed tab, or site had an outage at deadline).
 * Never throws so it cannot disrupt teacher/student read endpoints.
 */
export async function finalizeExpiredAttemptsForExam(
  db: DbExecutor,
  examId: number
): Promise<number> {
  try {
    await ensureExamAttemptDraftColumns(db);
    const cutoff = Date.now() - ATTEMPT_SUBMIT_GRACE_MS;
    const rows = await db.all<ExpiredAttemptRow>(
      `SELECT a.id, a.exam_id, a.student_user_id, a.started_at, a.expires_at,
              a.draft_answers_json, a.student_class,
              u.name as student_name,
              e.duration_minutes,
              cl.name as fallback_classroom_name
       FROM exam_attempts a
       JOIN users u ON u.id = a.student_user_id
       JOIN exams e ON e.id = a.exam_id
       LEFT JOIN classrooms cl ON cl.id = e.classroom_id
       WHERE a.exam_id = ?
         AND a.submitted_at IS NULL
         AND a.expires_at < ?
         AND a.draft_answers_json IS NOT NULL
       ORDER BY a.expires_at ASC
       LIMIT 50`,
      examId,
      cutoff
    );
    return await finalizeAttemptRows(db, rows);
  } catch (err) {
    console.error("finalizeExpiredAttemptsForExam error:", err instanceof Error ? err.message : err);
    return 0;
  }
}

/**
 * Auto-grades expired attempts with saved drafts for a specific student (optionally scoped to one exam).
 */
export async function finalizeExpiredAttemptsForUser(
  db: DbExecutor,
  userId: number,
  examId?: number
): Promise<number> {
  try {
    await ensureExamAttemptDraftColumns(db);
    const cutoff = Date.now() - ATTEMPT_SUBMIT_GRACE_MS;
    const rows = examId
      ? await db.all<ExpiredAttemptRow>(
          `SELECT a.id, a.exam_id, a.student_user_id, a.started_at, a.expires_at,
                  a.draft_answers_json, a.student_class,
                  u.name as student_name,
                  e.duration_minutes,
                  cl.name as fallback_classroom_name
           FROM exam_attempts a
           JOIN users u ON u.id = a.student_user_id
           JOIN exams e ON e.id = a.exam_id
           LEFT JOIN classrooms cl ON cl.id = e.classroom_id
           WHERE a.student_user_id = ?
             AND a.exam_id = ?
             AND a.submitted_at IS NULL
             AND a.expires_at < ?
             AND a.draft_answers_json IS NOT NULL
           ORDER BY a.expires_at ASC
           LIMIT 10`,
          userId,
          examId,
          cutoff
        )
      : await db.all<ExpiredAttemptRow>(
          `SELECT a.id, a.exam_id, a.student_user_id, a.started_at, a.expires_at,
                  a.draft_answers_json, a.student_class,
                  u.name as student_name,
                  e.duration_minutes,
                  cl.name as fallback_classroom_name
           FROM exam_attempts a
           JOIN users u ON u.id = a.student_user_id
           JOIN exams e ON e.id = a.exam_id
           LEFT JOIN classrooms cl ON cl.id = e.classroom_id
           WHERE a.student_user_id = ?
             AND a.submitted_at IS NULL
             AND a.expires_at < ?
             AND a.draft_answers_json IS NOT NULL
           ORDER BY a.expires_at ASC
           LIMIT 20`,
          userId,
          cutoff
        );
    return await finalizeAttemptRows(db, rows);
  } catch (err) {
    console.error("finalizeExpiredAttemptsForUser error:", err instanceof Error ? err.message : err);
    return 0;
  }
}

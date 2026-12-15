import { NextResponse } from "next/server";
import { getDb, type DbExecutor } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkExamClassroomAccess } from "@/lib/access-control";
import { parseDueDateMs, parseStartTimeMs } from "@/lib/utils";
import {
  ensureExamAttemptDraftColumns,
  finalizeExpiredAttemptsForUser,
} from "@/lib/exam-attempt-finalize";

const SUBMIT_GRACE_MS = 15_000;
const START_QUESTIONS_CACHE_TTL_MS = 30_000;
const MAX_START_CACHE_ENTRIES = 8;

const startQuestionsCache = new Map<number, { data: unknown[]; cachedAt: number }>();

async function getCachedStartQuestions(db: DbExecutor, examId: number): Promise<unknown[]> {
  const now = Date.now();
  const cached = startQuestionsCache.get(examId);
  if (cached && now - cached.cachedAt < START_QUESTIONS_CACHE_TTL_MS) {
    return cached.data;
  }
  const rows = await db.all(
    `SELECT id, order_index, part, question_type, content, option_a, option_b, option_c, option_d, points
     FROM exam_questions
     WHERE exam_id = ?
     ORDER BY order_index ASC`,
    examId
  );
  if (startQuestionsCache.size >= MAX_START_CACHE_ENTRIES) {
    const oldestKey = startQuestionsCache.keys().next().value;
    if (oldestKey !== undefined) startQuestionsCache.delete(oldestKey);
  }
  startQuestionsCache.set(examId, { data: rows, cachedAt: now });
  return rows;
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const [db, user] = await Promise.all([getDb(), getCurrentUser()]);

  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập tài khoản để bắt đầu làm bài." },
      { status: 401 }
    );
  }

  const exam = await db.get<{
    id: number;
    teacher_id: number;
    classroom_id: number | null;
    duration_minutes: number;
    max_attempts: number;
    start_time: string;
    due_date: string;
  }>(
    `SELECT id, teacher_id, classroom_id, duration_minutes, max_attempts, start_time, due_date
     FROM exams
     WHERE share_code = ? AND is_published = 1`,
    code.trim().toUpperCase()
  );

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const now = Date.now();
  const startTimeMs = parseStartTimeMs(exam.start_time);
  if (startTimeMs !== null && now < startTimeMs) {
    return NextResponse.json(
      { error: "Đề thi chưa đến thời gian mở, không thể bắt đầu làm bài." },
      { status: 403 }
    );
  }
  const dueDateMs = parseDueDateMs(exam.due_date);
  if (dueDateMs !== null && now > dueDateMs) {
    return NextResponse.json(
      { error: "Đề thi đã quá hạn thực hiện, không thể bắt đầu làm bài." },
      { status: 403 }
    );
  }

  const maxAttempts = Number(exam.max_attempts ?? 1);
  const durationMs = Math.max(1, Number(exam.duration_minutes || 15)) * 60 * 1000;

  await ensureExamAttemptDraftColumns(db);
  await finalizeExpiredAttemptsForUser(db, user.id, exam.id);

  // Parallel reads instead of holding a 4-round-trip SQLite write transaction lock
  const [access, activeAttempt, subCountRow, expiredCountRow, questions] = await Promise.all([
    checkExamClassroomAccess(db, exam, user),
    db.get<{
      id: number;
      started_at: number;
      expires_at: number;
      draft_answers_json: string | null;
    }>(
      `SELECT id, started_at, expires_at, draft_answers_json
       FROM exam_attempts
       WHERE exam_id = ? AND student_user_id = ? AND submitted_at IS NULL AND expires_at >= ?
       ORDER BY id DESC
       LIMIT 1`,
      exam.id,
      user.id,
      now - SUBMIT_GRACE_MS
    ),
    db.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM exam_submissions
       WHERE exam_id = ? AND student_user_id = ?`,
      exam.id,
      user.id
    ),
    db.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM exam_attempts
       WHERE exam_id = ? AND student_user_id = ? AND submitted_at IS NULL AND expires_at < ?`,
      exam.id,
      user.id,
      now - SUBMIT_GRACE_MS
    ),
    getCachedStartQuestions(db, exam.id),
  ]);

  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không thuộc lớp học được giao đề thi này." },
      { status: 403 }
    );
  }

  let attempt = activeAttempt;
  if (!attempt) {
    const totalUsed = (subCountRow?.cnt ?? 0) + (expiredCountRow?.cnt ?? 0);
    if (maxAttempts > 0 && totalUsed >= maxAttempts) {
      return NextResponse.json(
        {
          error: `Bạn đã hết số lần làm bài cho phép (${totalUsed}/${maxAttempts} lần). Đề thi đã được khóa.`,
        },
        { status: 403 }
      );
    }

    const startedAt = now;
    const rawExpiresAt = now + durationMs;
    const expiresAt = dueDateMs !== null ? Math.min(rawExpiresAt, dueDateMs) : rawExpiresAt;
    try {
      const res = await db.run(
        `INSERT INTO exam_attempts (exam_id, student_user_id, started_at, expires_at, student_class)
         VALUES (?, ?, ?, ?, ?)`,
        exam.id,
        user.id,
        startedAt,
        expiresAt,
        access.matchedClassName || ""
      );

      attempt = {
        id: Number(res.lastInsertRowid),
        started_at: startedAt,
        expires_at: expiresAt,
        draft_answers_json: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("UNIQUE") || msg.includes("CONSTRAINT")) {
        const racedAttempt = await db.get<{
          id: number;
          started_at: number;
          expires_at: number;
          draft_answers_json: string | null;
        }>(
          `SELECT id, started_at, expires_at, draft_answers_json
           FROM exam_attempts
           WHERE exam_id = ? AND student_user_id = ? AND submitted_at IS NULL
           ORDER BY id DESC
           LIMIT 1`,
          exam.id,
          user.id
        );
        if (racedAttempt) {
          attempt = racedAttempt;
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
  }

  let draftAnswers: Record<string, string> | null = null;
  if (attempt.draft_answers_json) {
    try {
      const parsed = JSON.parse(attempt.draft_answers_json);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        draftAnswers = parsed as Record<string, string>;
      }
    } catch {
      draftAnswers = null;
    }
  }

  const effectiveExpiresAt =
    dueDateMs !== null ? Math.min(attempt.expires_at, dueDateMs) : attempt.expires_at;
  const remainingSeconds = Math.max(
    1,
    Math.ceil((effectiveExpiresAt - Date.now()) / 1000)
  );

  return NextResponse.json({
    questions,
    attempt: {
      id: attempt.id,
      started_at: attempt.started_at,
      expires_at: effectiveExpiresAt,
      remaining_seconds: remainingSeconds,
      draft_answers: draftAnswers,
    },
  });
}

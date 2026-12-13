import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkExamClassroomAccess } from "@/lib/access-control";
import { parseDueDateMs, parseStartTimeMs } from "@/lib/utils";

const SUBMIT_GRACE_MS = 15_000;

export async function POST(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const db = await getDb();
  const user = await getCurrentUser();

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

  const access = await checkExamClassroomAccess(db, exam, user);
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không thuộc lớp học được giao đề thi này." },
      { status: 403 }
    );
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

  const outcome = await db.transaction(async (tx) => {
    // Resume existing active (unsubmitted & non-expired) attempt so refreshing does not reset timer
    const activeAttempt = await tx.get<{ id: number; started_at: number; expires_at: number }>(
      `SELECT id, started_at, expires_at
       FROM exam_attempts
       WHERE exam_id = ? AND student_user_id = ? AND submitted_at IS NULL AND expires_at >= ?
       ORDER BY id DESC
       LIMIT 1`,
      exam.id,
      user.id,
      now - SUBMIT_GRACE_MS
    );

    if (activeAttempt) {
      return { locked: false as const, attempt: activeAttempt };
    }

    // Count completed submissions + expired unsubmitted attempts to prevent infinite-time restarts
    const subCountRow = await tx.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM exam_submissions
       WHERE exam_id = ? AND student_user_id = ?`,
      exam.id,
      user.id
    );
    const subCount = subCountRow?.cnt ?? 0;

    const expiredCountRow = await tx.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM exam_attempts
       WHERE exam_id = ? AND student_user_id = ? AND submitted_at IS NULL AND expires_at < ?`,
      exam.id,
      user.id,
      now - SUBMIT_GRACE_MS
    );
    const expiredCount = expiredCountRow?.cnt ?? 0;

    const totalUsed = subCount + expiredCount;
    if (maxAttempts > 0 && totalUsed >= maxAttempts) {
      return { locked: true as const, attemptsUsed: totalUsed };
    }

    const startedAt = now;
    const rawExpiresAt = now + durationMs;
    const expiresAt = dueDateMs !== null ? Math.min(rawExpiresAt, dueDateMs) : rawExpiresAt;
    const res = await tx.run(
      `INSERT INTO exam_attempts (exam_id, student_user_id, started_at, expires_at)
       VALUES (?, ?, ?, ?)`,
      exam.id,
      user.id,
      startedAt,
      expiresAt
    );

    return {
      locked: false as const,
      attempt: {
        id: Number(res.lastInsertRowid),
        started_at: startedAt,
        expires_at: expiresAt,
      },
    };
  });

  if (outcome.locked) {
    return NextResponse.json(
      {
        error: `Bạn đã hết số lần làm bài cho phép (${outcome.attemptsUsed}/${maxAttempts} lần). Đề thi đã được khóa.`,
      },
      { status: 403 }
    );
  }

  // Return questions without correct_option or explanation
  const questions = await db.all(
    `SELECT id, order_index, part, question_type, content, option_a, option_b, option_c, option_d, points
     FROM exam_questions
     WHERE exam_id = ?
     ORDER BY order_index ASC`,
    exam.id
  );

  const effectiveExpiresAt =
    dueDateMs !== null ? Math.min(outcome.attempt.expires_at, dueDateMs) : outcome.attempt.expires_at;
  const remainingSeconds = Math.max(
    1,
    Math.ceil((effectiveExpiresAt - Date.now()) / 1000)
  );

  return NextResponse.json({
    questions,
    attempt: {
      id: outcome.attempt.id,
      started_at: outcome.attempt.started_at,
      expires_at: effectiveExpiresAt,
      remaining_seconds: remainingSeconds,
    },
  });
}

import { NextResponse } from "next/server";
import { getDb, type DbExecutor } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkExamClassroomAccess } from "@/lib/access-control";
import { parseDueDateMs, parseStartTimeMs } from "@/lib/utils";
import { finalizeExpiredAttemptsForUser } from "@/lib/exam-attempt-finalize";

interface CachedExamInfo {
  id: number;
  teacher_id: number;
  classroom_id: number | null;
  title: string;
  description: string;
  duration_minutes: number;
  share_code: string;
  show_answers: number;
  shuffle_questions: number;
  shuffle_parts_json?: string;
  max_attempts: number;
  is_published: number;
  start_time: string;
  due_date: string;
  assets_json?: string;
  classroom_name: string | null;
  teacher_name: string;
  question_count: number;
}

const EXAM_CODE_CACHE_TTL_MS = 15_000;
const MAX_EXAM_CODE_CACHE = 15;
const examCodeCache = new Map<string, { exam: CachedExamInfo; cachedAt: number }>();

async function getCachedExamByCode(
  db: DbExecutor,
  normalizedCode: string
): Promise<CachedExamInfo | null> {
  const now = Date.now();
  const cached = examCodeCache.get(normalizedCode);
  if (cached && now - cached.cachedAt < EXAM_CODE_CACHE_TTL_MS) {
    return cached.exam;
  }

  const exam = await db.get<CachedExamInfo>(
    `SELECT e.id, e.teacher_id, e.classroom_id, e.title, e.description, e.duration_minutes, e.share_code,
            e.is_published, e.show_answers, e.shuffle_questions, e.shuffle_parts_json, e.max_attempts,
            e.start_time, e.due_date, e.assets_json,
            cl.name as classroom_name, u.name as teacher_name,
            (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) as question_count
     FROM exams e
     LEFT JOIN classrooms cl ON cl.id = e.classroom_id
     LEFT JOIN users u ON u.id = e.teacher_id
     WHERE e.share_code = ?`,
    normalizedCode
  );

  if (!exam) return null;

  if (examCodeCache.size >= MAX_EXAM_CODE_CACHE) {
    const oldestKey = examCodeCache.keys().next().value;
    if (oldestKey !== undefined) examCodeCache.delete(oldestKey);
  }
  examCodeCache.set(normalizedCode, { exam, cachedAt: now });
  return exam;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const [db, user] = await Promise.all([getDb(), getCurrentUser()]);

  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập tài khoản để làm đề thi." },
      { status: 401 }
    );
  }

  const exam = await getCachedExamByCode(db, code.trim().toUpperCase());

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi với mã này." }, { status: 404 });
  }

  if (!exam.is_published) {
    return NextResponse.json(
      { error: "Đề thi này hiện đang tắt. Vui lòng chờ giáo viên mở đề thi." },
      { status: 403 }
    );
  }

  // Run classroom access check and expired-attempt auto-finalization in parallel
  const [access] = await Promise.all([
    checkExamClassroomAccess(db, exam, user),
    finalizeExpiredAttemptsForUser(db, user.id, exam.id),
  ]);

  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không thuộc lớp học được giao đề thi này." },
      { status: 403 }
    );
  }

  const resolvedClassName = access.matchedClassName ?? exam.classroom_name;
  const now = Date.now();

  const [countRow, activeAttemptRow] = await Promise.all([
    db.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt
       FROM exam_submissions
       WHERE exam_id = ? AND student_user_id = ?`,
      exam.id,
      user.id
    ),
    db.get<{ id: number; started_at: number; expires_at: number }>(
      `SELECT id, started_at, expires_at
       FROM exam_attempts
       WHERE exam_id = ? AND student_user_id = ? AND submitted_at IS NULL AND expires_at > ?
       ORDER BY id DESC
       LIMIT 1`,
      exam.id,
      user.id,
      now
    ),
  ]);

  const attemptsUsed = countRow?.cnt ?? 0;
  const maxAttempts = Number(exam.max_attempts ?? 1);
  const isLocked = maxAttempts > 0 && attemptsUsed >= maxAttempts;
  const remainingAttempts = maxAttempts > 0 ? Math.max(0, maxAttempts - attemptsUsed) : null;

  const startTimeMs = parseStartTimeMs(exam.start_time);
  const isNotStarted = startTimeMs !== null && now < startTimeMs;
  const dueDateMs = parseDueDateMs(exam.due_date);
  const isExpired = dueDateMs !== null && now > dueDateMs;

  let activeAttempt: {
    id: number;
    started_at: number;
    expires_at: number;
    remaining_seconds: number;
  } | null = null;

  if (activeAttemptRow && !isExpired) {
    const effectiveExpiresAt =
      dueDateMs !== null
        ? Math.min(activeAttemptRow.expires_at, dueDateMs)
        : activeAttemptRow.expires_at;
    const remainingSeconds = Math.floor((effectiveExpiresAt - now) / 1000);
    if (remainingSeconds > 0) {
      activeAttempt = {
        id: activeAttemptRow.id,
        started_at: activeAttemptRow.started_at,
        expires_at: effectiveExpiresAt,
        remaining_seconds: remainingSeconds,
      };
    }
  }

  // Do NOT send questions until the student explicitly starts the exam via POST /start
  return NextResponse.json({
    exam: {
      id: exam.id,
      title: exam.title,
      description: exam.description,
      duration_minutes: exam.duration_minutes,
      share_code: exam.share_code,
      show_answers: exam.show_answers,
      shuffle_questions: exam.shuffle_questions,
      shuffle_parts_json: exam.shuffle_parts_json || "",
      max_attempts: exam.max_attempts,
      start_time: exam.start_time || "",
      is_not_started: isNotStarted,
      due_date: exam.due_date || "",
      is_expired: isExpired,
      assets_json: exam.assets_json,
      teacher_name: exam.teacher_name,
      classroom_name: resolvedClassName,
      question_count: exam.question_count ?? 0,
    },
    questions: [],
    active_attempt: activeAttempt,
    attempt_info: {
      max_attempts: maxAttempts,
      attempts_used: attemptsUsed,
      remaining_attempts: remainingAttempts,
      is_locked: isLocked,
    },
  });
}

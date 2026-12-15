import { NextResponse } from "next/server";
import { getDb, type DbExecutor } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkExamClassroomAccess } from "@/lib/access-control";
import {
  canShowExamAnswers,
  canShowExamScore,
  normalizeExamResultMode,
  parseDueDateMs,
  parseStartTimeMs,
} from "@/lib/utils";

const SUBMIT_GRACE_MS = 15_000;
const QUESTIONS_CACHE_TTL_MS = 30_000;
const MAX_SLIM_CACHE_ENTRIES = 20;
const MAX_FULL_CACHE_ENTRIES = 5;

interface SlimGradingQuestion {
  id: number;
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
  correct_option: string;
  points: number;
}

interface FullGradingQuestion extends SlimGradingQuestion {
  order_index: number;
  part: string;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  explanation: string;
}

const slimQuestionsCache = new Map<number, { data: SlimGradingQuestion[]; cachedAt: number }>();
const fullQuestionsCache = new Map<number, { data: FullGradingQuestion[]; cachedAt: number }>();

async function getSlimGradingQuestions(
  db: DbExecutor,
  examId: number
): Promise<SlimGradingQuestion[]> {
  const now = Date.now();
  const cached = slimQuestionsCache.get(examId);
  if (cached && now - cached.cachedAt < QUESTIONS_CACHE_TTL_MS) {
    return cached.data;
  }
  const rows = await db.all<SlimGradingQuestion>(
    `SELECT id, question_type, correct_option, points
     FROM exam_questions
     WHERE exam_id = ?
     ORDER BY order_index ASC`,
    examId
  );
  if (slimQuestionsCache.size >= MAX_SLIM_CACHE_ENTRIES) {
    const oldestKey = slimQuestionsCache.keys().next().value;
    if (oldestKey !== undefined) slimQuestionsCache.delete(oldestKey);
  }
  slimQuestionsCache.set(examId, { data: rows, cachedAt: now });
  return rows;
}

async function getFullGradingQuestions(
  db: DbExecutor,
  examId: number
): Promise<FullGradingQuestion[]> {
  const now = Date.now();
  const cached = fullQuestionsCache.get(examId);
  if (cached && now - cached.cachedAt < QUESTIONS_CACHE_TTL_MS) {
    return cached.data;
  }
  const rows = await db.all<FullGradingQuestion>(
    `SELECT id, order_index, part, question_type, content, option_a, option_b, option_c, option_d, correct_option, explanation, points
     FROM exam_questions
     WHERE exam_id = ?
     ORDER BY order_index ASC`,
    examId
  );
  if (fullQuestionsCache.size >= MAX_FULL_CACHE_ENTRIES) {
    const oldestKey = fullQuestionsCache.keys().next().value;
    if (oldestKey !== undefined) fullQuestionsCache.delete(oldestKey);
  }
  fullQuestionsCache.set(examId, { data: rows, cachedAt: now });
  return rows;
}

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const [db, user, body] = await Promise.all([
    getDb(),
    getCurrentUser(),
    request.json().catch(() => ({})),
  ]);

  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập tài khoản để nộp bài thi." },
      { status: 401 }
    );
  }

  const exam = await db.get<{
    id: number;
    teacher_id: number;
    classroom_id: number | null;
    duration_minutes: number;
    show_answers: number;
    max_attempts: number;
    start_time: string;
    due_date: string;
    classroom_name: string | null;
  }>(
    `SELECT e.id, e.teacher_id, e.classroom_id, e.duration_minutes, e.show_answers, e.max_attempts, e.start_time, e.due_date, cl.name as classroom_name
     FROM exams e
     LEFT JOIN classrooms cl ON cl.id = e.classroom_id
     WHERE e.share_code = ? AND e.is_published = 1`,
    code.trim().toUpperCase()
  );

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const now = Date.now();
  const startTimeMs = parseStartTimeMs(exam.start_time);
  const dueDateMs = parseDueDateMs(exam.due_date);

  if (startTimeMs !== null && now < startTimeMs) {
    return NextResponse.json(
      { error: "Đề thi chưa đến thời gian mở, không thể nộp bài." },
      { status: 403 }
    );
  }
  if (dueDateMs !== null && now > dueDateMs + SUBMIT_GRACE_MS) {
    return NextResponse.json(
      { error: "Đề thi đã quá hạn thực hiện, không thể nộp bài." },
      { status: 403 }
    );
  }

  const resultMode = normalizeExamResultMode(exam.show_answers);
  const canShowScore = canShowExamScore(resultMode);
  const canShowAnswers = canShowExamAnswers(resultMode, exam.due_date, now);
  const maxAttempts = Number(exam.max_attempts ?? 1);

  // Batch independent reads in parallel (no multi-round-trip SQLite write transaction lock)
  const [access, existingCountRow, activeAttempt, questions] = await Promise.all([
    checkExamClassroomAccess(db, exam, user),
    db.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM exam_submissions
       WHERE exam_id = ? AND student_user_id = ?`,
      exam.id,
      user.id
    ),
    db.get<{ id: number; started_at: number; expires_at: number }>(
      `SELECT id, started_at, expires_at
       FROM exam_attempts
       WHERE exam_id = ? AND student_user_id = ? AND submitted_at IS NULL
       ORDER BY id DESC
       LIMIT 1`,
      exam.id,
      user.id
    ),
    canShowAnswers
      ? getFullGradingQuestions(db, exam.id)
      : getSlimGradingQuestions(db, exam.id),
  ]);

  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không thuộc lớp học được giao đề thi này." },
      { status: 403 }
    );
  }

  const existingAttempts = existingCountRow?.cnt ?? 0;
  if (maxAttempts > 0 && existingAttempts >= maxAttempts) {
    return NextResponse.json(
      {
        error: `Bạn đã hết số lần nộp bài cho phép (${existingAttempts}/${maxAttempts} lần). Đề thi đã được khóa.`,
      },
      { status: 403 }
    );
  }

  if (!activeAttempt) {
    return NextResponse.json(
      { error: "Phiên làm bài không hợp lệ. Vui lòng bấm Bắt đầu làm bài trước khi nộp." },
      { status: 403 }
    );
  }

  if (now > activeAttempt.expires_at + SUBMIT_GRACE_MS) {
    return NextResponse.json(
      { error: "Đã hết thời gian làm bài thi cho phép." },
      { status: 403 }
    );
  }

  const studentName = user.name;
  const studentClass = String(
    body.student_class || access.matchedClassName || exam.classroom_name || ""
  )
    .trim()
    .slice(0, 100);
  const rawAnswers =
    body.answers && typeof body.answers === "object" && !Array.isArray(body.answers)
      ? (body.answers as Record<string, unknown>)
      : {};
  const answers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawAnswers)) {
    if (typeof v === "string") {
      answers[k] = v.length > 5000 ? v.slice(0, 5000) : v;
    } else if (typeof v === "number" || typeof v === "boolean") {
      answers[k] = String(v);
    }
  }
  const answersJson = JSON.stringify(answers);
  if (answersJson.length > 200_000) {
    return NextResponse.json(
      { error: "Dữ liệu bài làm vượt quá kích thước cho phép." },
      { status: 400 }
    );
  }

  let correctCount = 0;
  let earnedPoints = 0;
  let totalPoints = 0;
  const breakdown: unknown[] = [];

  for (const q of questions) {
    const selectedRaw = answers[String(q.id)] || "";
    const qType = q.question_type || "multiple_choice";
    totalPoints += q.points;

    let isCorrect = false;
    let earnedForQ = 0;

    if (qType === "multiple_choice") {
      isCorrect = selectedRaw.toUpperCase() === q.correct_option.toUpperCase();
      if (isCorrect) {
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
        isCorrect = true;
        correctCount += 1;
      }
    } else if (qType === "short_answer") {
      isCorrect =
        Boolean(selectedRaw.trim()) &&
        normalizeShortAnswer(selectedRaw) === normalizeShortAnswer(q.correct_option);
      if (isCorrect) {
        correctCount += 1;
        earnedForQ = q.points;
      }
    }

    earnedPoints += earnedForQ;

    if (canShowAnswers) {
      const fq = q as FullGradingQuestion;
      breakdown.push({
        question_id: fq.id,
        order_index: fq.order_index,
        part: fq.part,
        question_type: qType,
        content: fq.content,
        option_a: fq.option_a,
        option_b: fq.option_b,
        option_c: fq.option_c,
        option_d: fq.option_d,
        selected: selectedRaw || null,
        correct_option: fq.correct_option,
        explanation: fq.explanation,
        is_correct: isCorrect,
        earned_points: Math.round(earnedForQ * 100) / 100,
        max_points: fq.points,
      });
    }
  }

  const score =
    totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 10 * 100) / 100 : 0;
  const maxDurationSeconds = Math.max(1, Number(exam.duration_minutes || 15)) * 60;
  const durationSeconds = Math.min(
    maxDurationSeconds,
    Math.max(1, Math.round((now - activeAttempt.started_at) / 1000))
  );

  // Atomic single-statement claim prevents double submission without holding a multi-RTT write lock
  const claimRes = await db.run(
    "UPDATE exam_attempts SET submitted_at = ? WHERE id = ? AND submitted_at IS NULL",
    now,
    activeAttempt.id
  );

  if (claimRes.changes === 0) {
    return NextResponse.json(
      { error: "Bài thi này đã được nộp trước đó." },
      { status: 409 }
    );
  }

  let submissionId: number;
  try {
    const res = await db.run(
      `INSERT INTO exam_submissions (exam_id, student_user_id, student_name, student_class, answers_json, correct_count, total_questions, score, duration_seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      exam.id,
      user.id,
      studentName,
      studentClass,
      answersJson,
      correctCount,
      questions.length,
      score,
      durationSeconds
    );
    submissionId = Number(res.lastInsertRowid);
  } catch (err) {
    // Release the attempt claim so the student can safely retry if INSERT failed
    try {
      await db.run("UPDATE exam_attempts SET submitted_at = NULL WHERE id = ?", activeAttempt.id);
    } catch {
      // ignore rollback failure
    }
    throw err;
  }

  const newAttemptsUsed = existingAttempts + 1;
  const isNowLocked = maxAttempts > 0 && newAttemptsUsed >= maxAttempts;
  const remainingAttempts =
    maxAttempts > 0 ? Math.max(0, maxAttempts - newAttemptsUsed) : null;
  const answersUnlockAt = resultMode === 3 && !canShowAnswers ? exam.due_date || null : null;

  return NextResponse.json(
    {
      submission: {
        id: submissionId,
        student_name: studentName,
        student_class: studentClass,
        total_questions: questions.length,
        duration_seconds: durationSeconds,
        correct_count: canShowScore ? correctCount : null,
        score: canShowScore ? score : null,
      },
      attempt_info: {
        max_attempts: maxAttempts,
        attempts_used: newAttemptsUsed,
        remaining_attempts: remainingAttempts,
        is_locked: isNowLocked,
      },
      show_score: canShowScore,
      show_answers: canShowAnswers,
      result_mode: resultMode,
      answers_unlock_at: answersUnlockAt,
      breakdown,
    },
    { status: 201 }
  );
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkExamClassroomAccess } from "@/lib/access-control";
import { canShowExamAnswers, canShowExamScore, normalizeExamResultMode, parseDueDateMs, parseStartTimeMs } from "@/lib/utils";

const SUBMIT_GRACE_MS = 15_000;

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const db = await getDb();
  const user = await getCurrentUser();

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

  const access = await checkExamClassroomAccess(db, exam, user);
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không thuộc lớp học được giao đề thi này." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const studentName = user.name;
  const studentClass = String(
    body.student_class || access.matchedClassName || exam.classroom_name || ""
  )
    .trim()
    .slice(0, 100);
  const answers: Record<string, string> =
    body.answers && typeof body.answers === "object" ? body.answers : {};

  const questions = await db.all<{
    id: number;
    order_index: number;
    part: string;
    question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
    content: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: string;
    explanation: string;
    points: number;
  }>("SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC", exam.id);

  let correctCount = 0;
  let earnedPoints = 0;
  let totalPoints = 0;

  const now = Date.now();
  const resultMode = normalizeExamResultMode(exam.show_answers);
  const canShowScore = canShowExamScore(resultMode);
  const canShowAnswers = canShowExamAnswers(resultMode, exam.due_date, now);

  const breakdown = questions.map((q) => {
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
      // Expected format: "Đ,S,S,Đ"
      const expectedParts = q.correct_option.split(",").map((s) => s.trim().toUpperCase());
      const studentParts = selectedRaw.split(",").map((s) => s.trim().toUpperCase());
      let matchedSub = 0;
      for (let i = 0; i < 4; i++) {
        if (studentParts[i] && expectedParts[i] && studentParts[i] === expectedParts[i]) {
          matchedSub += 1;
        }
      }
      // Vietnamese THPT scoring: 1 -> 0.1, 2 -> 0.25, 3 -> 0.5, 4 -> 1.0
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

    return {
      question_id: q.id,
      order_index: q.order_index,
      part: q.part,
      question_type: qType,
      content: q.content,
      option_a: canShowAnswers ? q.option_a : undefined,
      option_b: canShowAnswers ? q.option_b : undefined,
      option_c: canShowAnswers ? q.option_c : undefined,
      option_d: canShowAnswers ? q.option_d : undefined,
      selected: selectedRaw || null,
      correct_option: canShowAnswers ? q.correct_option : undefined,
      explanation: canShowAnswers ? q.explanation : undefined,
      is_correct: isCorrect,
      earned_points: Math.round(earnedForQ * 100) / 100,
      max_points: q.points,
    };
  });

  const score =
    totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 10 * 100) / 100 : 0;

  const maxAttempts = Number(exam.max_attempts ?? 1);
  const maxDurationSeconds = Math.max(1, Number(exam.duration_minutes || 15)) * 60;
  const startTimeMs = parseStartTimeMs(exam.start_time);
  const dueDateMs = parseDueDateMs(exam.due_date);

  // Atomically validate deadline, attempt, server-side timer, and max_attempts inside a transaction
  const txResult = await db.transaction(async (tx) => {
    if (startTimeMs !== null && now < startTimeMs) {
      return {
        ok: false as const,
        status: 403,
        error: "Đề thi chưa đến thời gian mở, không thể nộp bài.",
      };
    }
    if (dueDateMs !== null && now > dueDateMs + SUBMIT_GRACE_MS) {
      return {
        ok: false as const,
        status: 403,
        error: "Đề thi đã quá hạn thực hiện, không thể nộp bài.",
      };
    }
    const existingCountRow = await tx.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM exam_submissions
       WHERE exam_id = ? AND student_user_id = ?`,
      exam.id,
      user.id
    );
    const existingAttempts = existingCountRow?.cnt ?? 0;

    if (maxAttempts > 0 && existingAttempts >= maxAttempts) {
      return {
        ok: false as const,
        status: 403,
        error: `Bạn đã hết số lần nộp bài cho phép (${existingAttempts}/${maxAttempts} lần). Đề thi đã được khóa.`,
      };
    }

    const activeAttempt = await tx.get<{ id: number; started_at: number; expires_at: number }>(
      `SELECT id, started_at, expires_at
       FROM exam_attempts
       WHERE exam_id = ? AND student_user_id = ? AND submitted_at IS NULL
       ORDER BY id DESC
       LIMIT 1`,
      exam.id,
      user.id
    );

    if (!activeAttempt) {
      return {
        ok: false as const,
        status: 403,
        error: "Phiên làm bài không hợp lệ. Vui lòng bấm Bắt đầu làm bài trước khi nộp.",
      };
    }

    if (now > activeAttempt.expires_at + SUBMIT_GRACE_MS) {
      return {
        ok: false as const,
        status: 403,
        error: "Đã hết thời gian làm bài thi cho phép.",
      };
    }

    const durationSeconds = Math.min(
      maxDurationSeconds,
      Math.max(1, Math.round((now - activeAttempt.started_at) / 1000))
    );

    await tx.run(
      "UPDATE exam_attempts SET submitted_at = ? WHERE id = ?",
      now,
      activeAttempt.id
    );

    const res = await tx.run(
      `INSERT INTO exam_submissions (exam_id, student_user_id, student_name, student_class, answers_json, correct_count, total_questions, score, duration_seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      exam.id,
      user.id,
      studentName,
      studentClass,
      JSON.stringify(answers),
      correctCount,
      questions.length,
      score,
      durationSeconds
    );

    return {
      ok: true as const,
      submissionId: Number(res.lastInsertRowid),
      durationSeconds,
      newAttemptsUsed: existingAttempts + 1,
    };
  });

  if (!txResult.ok) {
    return NextResponse.json({ error: txResult.error }, { status: txResult.status });
  }

  const isNowLocked = maxAttempts > 0 && txResult.newAttemptsUsed >= maxAttempts;
  const remainingAttempts =
    maxAttempts > 0 ? Math.max(0, maxAttempts - txResult.newAttemptsUsed) : null;
  const answersUnlockAt = resultMode === 3 && !canShowAnswers ? exam.due_date || null : null;

  return NextResponse.json(
    {
      submission: {
        id: txResult.submissionId,
        student_name: studentName,
        student_class: studentClass,
        total_questions: questions.length,
        duration_seconds: txResult.durationSeconds,
        correct_count: canShowScore ? correctCount : null,
        score: canShowScore ? score : null,
      },
      attempt_info: {
        max_attempts: maxAttempts,
        attempts_used: txResult.newAttemptsUsed,
        remaining_attempts: remainingAttempts,
        is_locked: isNowLocked,
      },
      show_score: canShowScore,
      show_answers: canShowAnswers,
      result_mode: resultMode,
      answers_unlock_at: answersUnlockAt,
      breakdown: canShowAnswers ? breakdown : [],
    },
    { status: 201 }
  );
}

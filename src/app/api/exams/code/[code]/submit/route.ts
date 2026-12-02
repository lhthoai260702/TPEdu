import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const db = getDb();
  const user = await getCurrentUser();

  const exam = db
    .prepare(
      `SELECT e.*, cl.name as classroom_name
       FROM exams e
       LEFT JOIN classrooms cl ON cl.id = e.classroom_id
       WHERE UPPER(e.share_code) = UPPER(?)`
    )
    .get(code) as
    | { id: number; show_answers: number; max_attempts: number; classroom_name: string | null }
    | undefined;

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const body = await request.json();
  const studentName = String(body.student_name || user?.name || "").trim();
  const studentClass = String(body.student_class || exam.classroom_name || "").trim();
  const answers: Record<string, string> =
    body.answers && typeof body.answers === "object" ? body.answers : {};
  const durationSeconds = Math.max(0, Number(body.duration_seconds || 0));

  if (!studentName) {
    return NextResponse.json({ error: "Vui lòng nhập họ tên học sinh." }, { status: 400 });
  }

  // Enforce max_attempts (0 = unlimited)
  const maxAttempts = Number(exam.max_attempts ?? 1);
  const existingCountRow = user
    ? (db
        .prepare(
          `SELECT COUNT(*) as cnt FROM exam_submissions
           WHERE exam_id = ? AND (student_user_id = ? OR LOWER(student_name) = LOWER(?))`
        )
        .get(exam.id, user.id, user.name) as { cnt: number })
    : (db
        .prepare(
          `SELECT COUNT(*) as cnt FROM exam_submissions
           WHERE exam_id = ? AND LOWER(student_name) = LOWER(?)`
        )
        .get(exam.id, studentName) as { cnt: number });
  const existingAttempts = existingCountRow?.cnt ?? 0;

  if (maxAttempts > 0 && existingAttempts >= maxAttempts) {
    return NextResponse.json(
      {
        error: `Bạn đã hết số lần nộp bài cho phép (${existingAttempts}/${maxAttempts} lần). Đề thi đã được khóa.`,
      },
      { status: 403 }
    );
  }

  const questions = db
    .prepare("SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC")
    .all(exam.id) as Array<{
    id: number;
    order_index: number;
    part: string;
    question_type: "multiple_choice" | "true_false" | "short_answer";
    content: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: string;
    explanation: string;
    points: number;
  }>;

  let correctCount = 0;
  let earnedPoints = 0;
  let totalPoints = 0;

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
      selected: selectedRaw || null,
      correct_option: exam.show_answers ? q.correct_option : undefined,
      explanation: exam.show_answers ? q.explanation : undefined,
      is_correct: isCorrect,
      earned_points: Math.round(earnedForQ * 100) / 100,
      max_points: q.points,
    };
  });

  const score =
    totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 10 * 100) / 100 : 0;

  const res = db
    .prepare(
      `INSERT INTO exam_submissions (exam_id, student_user_id, student_name, student_class, answers_json, correct_count, total_questions, score, duration_seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      exam.id,
      user?.id ?? null,
      studentName,
      studentClass,
      JSON.stringify(answers),
      correctCount,
      questions.length,
      score,
      durationSeconds
    );

  const canShowResults = Boolean(exam.show_answers);
  const newAttemptsUsed = existingAttempts + 1;
  const isNowLocked = maxAttempts > 0 && newAttemptsUsed >= maxAttempts;
  const remainingAttempts =
    maxAttempts > 0 ? Math.max(0, maxAttempts - newAttemptsUsed) : null;

  return NextResponse.json(
    {
      submission: {
        id: Number(res.lastInsertRowid),
        student_name: studentName,
        student_class: studentClass,
        total_questions: questions.length,
        duration_seconds: durationSeconds,
        correct_count: canShowResults ? correctCount : null,
        score: canShowResults ? score : null,
      },
      attempt_info: {
        max_attempts: maxAttempts,
        attempts_used: newAttemptsUsed,
        remaining_attempts: remainingAttempts,
        is_locked: isNowLocked,
      },
      show_answers: canShowResults,
      breakdown: canShowResults ? breakdown : [],
    },
    { status: 201 }
  );
}

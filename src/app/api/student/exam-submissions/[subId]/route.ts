import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canShowExamAnswers, normalizeExamResultMode } from "@/lib/utils";

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ subId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { subId } = await context.params;
  const db = await getDb();

  const sub = await db.get<{
    id: number;
    exam_id: number;
    student_name: string;
    answers_json: string;
    correct_count: number;
    total_questions: number;
    score: number;
    duration_seconds: number;
    submitted_at: string;
    exam_title: string;
    show_answers: number;
    due_date: string;
    assets_json: string;
  }>(
    `SELECT sub.*, e.title as exam_title, e.show_answers, e.due_date, e.assets_json
     FROM exam_submissions sub
     JOIN exams e ON e.id = sub.exam_id
     WHERE sub.id = ? AND sub.student_user_id = ?`,
    Number(subId),
    user.id
  );

  if (!sub) {
    return NextResponse.json({ error: "Không tìm thấy bài làm." }, { status: 404 });
  }

  if (!canShowExamAnswers(sub.show_answers, sub.due_date)) {
    const mode = normalizeExamResultMode(sub.show_answers);
    return NextResponse.json(
      {
        error:
          mode === 3
            ? "Đáp án & hướng dẫn giải sẽ tự động mở sau khi hết hạn nộp bài."
            : mode === 2
            ? "Giáo viên chỉ mở xem điểm, chưa mở công bố đáp án cho đề thi này."
            : "Giáo viên chưa mở công bố điểm và đáp án cho đề thi này.",
      },
      { status: 403 }
    );
  }

  let answers: Record<string, string> = {};
  try {
    answers = JSON.parse(sub.answers_json || "{}");
  } catch {
    answers = {};
  }

  const questions = await db.all<{
    id: number;
    order_index: number;
    part: string;
    question_type: string;
    content: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: string;
    explanation: string;
    points: number;
  }>("SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC", sub.exam_id);

  const breakdown = questions.map((q) => {
    const selectedRaw = answers[String(q.id)] || "";
    const qType = q.question_type || "multiple_choice";
    let isCorrect = false;
    let earnedForQ = 0;

    if (qType === "multiple_choice") {
      isCorrect = selectedRaw.toUpperCase() === q.correct_option.toUpperCase();
      if (isCorrect) earnedForQ = q.points;
    } else if (qType === "true_false") {
      const expected = q.correct_option.split(",").map((s) => s.trim().toUpperCase());
      const student = selectedRaw.split(",").map((s) => s.trim().toUpperCase());
      let matched = 0;
      for (let i = 0; i < 4; i++) {
        if (student[i] && expected[i] && student[i] === expected[i]) matched += 1;
      }
      const ratioMap: Record<number, number> = { 0: 0, 1: 0.1, 2: 0.25, 3: 0.5, 4: 1.0 };
      earnedForQ = q.points * (ratioMap[matched] ?? 0);
      if (matched === 4) isCorrect = true;
    } else if (qType === "short_answer") {
      isCorrect =
        Boolean(selectedRaw.trim()) &&
        normalizeShortAnswer(selectedRaw) === normalizeShortAnswer(q.correct_option);
      if (isCorrect) earnedForQ = q.points;
    }

    return {
      question_id: q.id,
      order_index: q.order_index,
      part: q.part,
      question_type: qType,
      content: q.content,
      option_a: q.option_a || "",
      option_b: q.option_b || "",
      option_c: q.option_c || "",
      option_d: q.option_d || "",
      selected: selectedRaw || null,
      correct_option: q.correct_option,
      explanation: q.explanation,
      is_correct: isCorrect,
      earned_points: Math.round(earnedForQ * 100) / 100,
      max_points: q.points,
    };
  });

  return NextResponse.json({
    submission: {
      id: sub.id,
      exam_title: sub.exam_title,
      student_name: sub.student_name,
      score: sub.score,
      correct_count: sub.correct_count,
      total_questions: sub.total_questions,
      duration_seconds: sub.duration_seconds,
      submitted_at: sub.submitted_at,
      assets_json: sub.assets_json,
    },
    breakdown,
  });
}

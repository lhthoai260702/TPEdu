import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const examId = Number(id);
  const db = getDb();

  const exam = db
    .prepare("SELECT id FROM exams WHERE id = ? AND teacher_id = ?")
    .get(examId, user.id) as { id: number } | undefined;

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const rawUpdates: Array<{ question_id: number; correct_option: string }> = Array.isArray(
    body.updates
  )
    ? body.updates
        .map((u: { question_id?: unknown; correct_option?: unknown }) => ({
          question_id: Number(u.question_id),
          correct_option: String(u.correct_option ?? "").trim(),
        }))
        .filter(
          (u: { question_id: number; correct_option: string }) =>
            !Number.isNaN(u.question_id) && u.question_id > 0 && u.correct_option.length > 0
        )
    : [];

  if (rawUpdates.length === 0) {
    return NextResponse.json(
      { error: "Không có thay đổi đáp án hợp lệ để lưu." },
      { status: 400 }
    );
  }

  let updatedQuestionCount = 0;
  let regradedSubmissionCount = 0;

  const updateAndRegradeTx = db.transaction(() => {
    const updateQuestionStmt = db.prepare(
      "UPDATE exam_questions SET correct_option = ? WHERE id = ? AND exam_id = ?"
    );

    for (const u of rawUpdates) {
      const res = updateQuestionStmt.run(u.correct_option, u.question_id, examId);
      if (res.changes > 0) {
        updatedQuestionCount += 1;
      }
    }

    const questions = db
      .prepare("SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC")
      .all(examId) as Array<{
      id: number;
      question_type: "multiple_choice" | "true_false" | "short_answer";
      correct_option: string;
      points: number;
    }>;

    const submissions = db
      .prepare("SELECT id, answers_json FROM exam_submissions WHERE exam_id = ?")
      .all(examId) as Array<{ id: number; answers_json: string }>;

    const updateSubStmt = db.prepare(
      "UPDATE exam_submissions SET correct_count = ?, total_questions = ?, score = ? WHERE id = ?"
    );

    for (const sub of submissions) {
      let answers: Record<string, string> = {};
      try {
        const parsed = JSON.parse(sub.answers_json || "{}");
        if (parsed && typeof parsed === "object") {
          answers = parsed as Record<string, string>;
        }
      } catch {
        answers = {};
      }

      let correctCount = 0;
      let earnedPoints = 0;
      let totalPoints = 0;

      for (const q of questions) {
        const selectedRaw = String(answers[String(q.id)] || "");
        const qType = q.question_type || "multiple_choice";
        totalPoints += q.points;

        if (qType === "multiple_choice") {
          if (selectedRaw.trim().toUpperCase() === q.correct_option.trim().toUpperCase()) {
            correctCount += 1;
            earnedPoints += q.points;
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
          earnedPoints += q.points * (ratioMap[matchedSub] ?? 0);
          if (matchedSub === 4) {
            correctCount += 1;
          }
        } else if (qType === "short_answer") {
          if (
            selectedRaw.trim() &&
            normalizeShortAnswer(selectedRaw) === normalizeShortAnswer(q.correct_option)
          ) {
            correctCount += 1;
            earnedPoints += q.points;
          }
        }
      }

      const newScore =
        totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 10 * 100) / 100 : 0;

      updateSubStmt.run(correctCount, questions.length, newScore, sub.id);
      regradedSubmissionCount += 1;
    }
  });

  updateAndRegradeTx();

  const updatedQuestions = db
    .prepare("SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC")
    .all(examId);

  const updatedSubmissions = db
    .prepare(
      `SELECT * FROM exam_submissions
       WHERE exam_id = ?
       ORDER BY LOWER(COALESCE(student_class, '')) ASC, score DESC, id DESC`
    )
    .all(examId);

  return NextResponse.json({
    ok: true,
    updatedQuestionCount,
    regradedSubmissionCount,
    questions: updatedQuestions,
    submissions: updatedSubmissions,
  });
}

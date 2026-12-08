import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit-log";

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; questionId: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.exams) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Đề thi Trắc nghiệm Online." },
      { status: 403 }
    );
  }

  const { id, questionId } = await context.params;
  const examId = Number(id);
  const qId = Number(questionId);
  if (Number.isNaN(examId) || examId <= 0 || Number.isNaN(qId) || qId <= 0) {
    return NextResponse.json({ error: "Tham số không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();

  const exam = await db.get<{ id: number; title: string }>(
    "SELECT id, title FROM exams WHERE id = ? AND teacher_id = ?",
    examId,
    user.id
  );
  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const existingQ = await db.get<{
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
  }>(
    "SELECT * FROM exam_questions WHERE id = ? AND exam_id = ?",
    qId,
    examId
  );
  if (!existingQ) {
    return NextResponse.json({ error: "Không tìm thấy câu hỏi." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const content =
    body.content !== undefined ? String(body.content).trim() : existingQ.content;
  if (!content) {
    return NextResponse.json(
      { error: "Nội dung câu hỏi không được để trống." },
      { status: 400 }
    );
  }

  const optionA =
    body.option_a !== undefined ? String(body.option_a).trim() : existingQ.option_a;
  const optionB =
    body.option_b !== undefined ? String(body.option_b).trim() : existingQ.option_b;
  const optionC =
    body.option_c !== undefined ? String(body.option_c).trim() : existingQ.option_c;
  const optionD =
    body.option_d !== undefined ? String(body.option_d).trim() : existingQ.option_d;
  const correctOption =
    body.correct_option !== undefined
      ? String(body.correct_option).trim()
      : existingQ.correct_option;
  const explanation =
    body.explanation !== undefined
      ? String(body.explanation).trim()
      : existingQ.explanation || "";

  let points = existingQ.points;
  if (body.points !== undefined) {
    const parsedPoints = Number(body.points);
    if (!Number.isFinite(parsedPoints) || parsedPoints <= 0) {
      return NextResponse.json(
        { error: "Điểm câu hỏi phải lớn hơn 0." },
        { status: 400 }
      );
    }
    points = Math.round(parsedPoints * 100) / 100;
  }

  const needsRegrade =
    correctOption !== existingQ.correct_option || points !== existingQ.points;
  let regradedSubmissionCount = 0;

  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE exam_questions
       SET content = ?, option_a = ?, option_b = ?, option_c = ?, option_d = ?,
           correct_option = ?, explanation = ?, points = ?
       WHERE id = ? AND exam_id = ?`,
      content,
      optionA,
      optionB,
      optionC,
      optionD,
      correctOption,
      explanation,
      points,
      qId,
      examId
    );

    if (needsRegrade) {
      const questions = await tx.all<{
        id: number;
        question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
        correct_option: string;
        points: number;
      }>("SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC", examId);

      const submissions = await tx.all<{ id: number; answers_json: string }>(
        "SELECT id, answers_json FROM exam_submissions WHERE exam_id = ?",
        examId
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
            const expectedParts = q.correct_option
              .split(",")
              .map((s) => s.trim().toUpperCase());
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

        await tx.run(
          "UPDATE exam_submissions SET correct_count = ?, total_questions = ?, score = ? WHERE id = ?",
          correctCount,
          questions.length,
          newScore,
          sub.id
        );
        regradedSubmissionCount += 1;
      }
    }
  });

  const updatedQuestions = await db.all(
    "SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC",
    examId
  );

  const updatedSubmissions = await db.all(
    `SELECT * FROM exam_submissions
     WHERE exam_id = ?
     ORDER BY LOWER(COALESCE(student_class, '')) ASC, score DESC, id DESC`,
    examId
  );

  await recordAuditLog(db, {
    actor: user,
    action: "exam.question.update",
    entityType: "exam",
    entityId: examId,
    entityTitle: exam.title,
    summary: `Chỉnh sửa Câu ${existingQ.order_index} của đề thi "${exam.title}".`,
    details: {
      question_id: qId,
      order_index: existingQ.order_index,
      regraded_submissions: regradedSubmissionCount,
    },
  });

  return NextResponse.json({
    ok: true,
    regradedSubmissionCount,
    questions: updatedQuestions,
    submissions: updatedSubmissions,
  });
}

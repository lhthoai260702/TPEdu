import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const db = getDb();
  const user = await getCurrentUser();

  const exam = db
    .prepare(
      `SELECT e.id, e.title, e.description, e.duration_minutes, e.share_code, e.show_answers, e.shuffle_questions, e.max_attempts, e.assets_json,
              cl.name as classroom_name, u.name as teacher_name
       FROM exams e
       LEFT JOIN classrooms cl ON cl.id = e.classroom_id
       LEFT JOIN users u ON u.id = e.teacher_id
       WHERE UPPER(e.share_code) = UPPER(?) AND e.is_published = 1`
    )
    .get(code) as
    | {
        id: number;
        classroom_name: string | null;
        max_attempts: number;
        assets_json?: string;
      }
    | undefined;

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi với mã này." }, { status: 404 });
  }

  // If student is logged in and belongs to one of the exam's assigned classrooms, use their class name
  let resolvedClassName = exam.classroom_name;
  let attemptsUsed = 0;
  if (user) {
    const matchedClass = db
      .prepare(
        `SELECT cl.name
         FROM students s
         JOIN classrooms cl ON cl.id = s.classroom_id
         LEFT JOIN exam_classrooms ec ON ec.classroom_id = cl.id AND ec.exam_id = ?
         WHERE (s.user_id = ? OR LOWER(s.email) = LOWER(?))
           AND (ec.exam_id IS NOT NULL OR cl.id = (SELECT classroom_id FROM exams WHERE id = ?))
         LIMIT 1`
      )
      .get(exam.id, user.id, user.email, exam.id) as { name: string } | undefined;
    if (matchedClass) {
      resolvedClassName = matchedClass.name;
    }

    const countRow = db
      .prepare(
        `SELECT COUNT(*) as cnt
         FROM exam_submissions
         WHERE exam_id = ? AND (student_user_id = ? OR LOWER(student_name) = LOWER(?))`
      )
      .get(exam.id, user.id, user.name) as { cnt: number };
    attemptsUsed = countRow?.cnt ?? 0;
  }

  const maxAttempts = Number(exam.max_attempts ?? 1);
  const isLocked = maxAttempts > 0 && attemptsUsed >= maxAttempts;
  const remainingAttempts = maxAttempts > 0 ? Math.max(0, maxAttempts - attemptsUsed) : null;

  // Do NOT send correct_option or explanation to student before submission
  const questions = isLocked
    ? []
    : db
        .prepare(
          `SELECT id, order_index, part, question_type, content, option_a, option_b, option_c, option_d, points
           FROM exam_questions
           WHERE exam_id = ?
           ORDER BY order_index ASC`
        )
        .all(exam.id);

  const totalQuestionCount = (
    db.prepare("SELECT COUNT(*) as cnt FROM exam_questions WHERE exam_id = ?").get(exam.id) as {
      cnt: number;
    }
  ).cnt;

  return NextResponse.json({
    exam: {
      ...exam,
      classroom_name: resolvedClassName,
      question_count: totalQuestionCount,
    },
    questions,
    attempt_info: {
      max_attempts: maxAttempts,
      attempts_used: attemptsUsed,
      remaining_attempts: remainingAttempts,
      is_locked: isLocked,
    },
  });
}

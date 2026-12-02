import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(
  _request: Request,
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
    .prepare(
      `SELECT e.*, cl.name as classroom_name
       FROM exams e
       LEFT JOIN classrooms cl ON cl.id = e.classroom_id
       WHERE e.id = ? AND e.teacher_id = ?`
    )
    .get(examId, user.id) as Record<string, unknown> | undefined;

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const assignedClassrooms = db
    .prepare(
      `SELECT cl.id, cl.name
       FROM exam_classrooms ec
       JOIN classrooms cl ON cl.id = ec.classroom_id
       WHERE ec.exam_id = ?
       ORDER BY cl.name ASC`
    )
    .all(examId) as Array<{ id: number; name: string }>;

  const questions = db
    .prepare("SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC")
    .all(examId);

  const submissions = db
    .prepare(
      `SELECT * FROM exam_submissions
       WHERE exam_id = ?
       ORDER BY LOWER(COALESCE(student_class, '')) ASC, score DESC, id DESC`
    )
    .all(examId);

  return NextResponse.json({
    exam: {
      ...exam,
      classroom_ids: assignedClassrooms.map((c) => c.id),
      classrooms: assignedClassrooms,
    },
    questions,
    submissions,
  });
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
  const body = await request.json();
  const db = getDb();

  const existing = db
    .prepare(
      "SELECT id, show_answers, shuffle_questions, max_attempts, classroom_id, duration_minutes FROM exams WHERE id = ? AND teacher_id = ?"
    )
    .get(examId, user.id) as
    | {
        id: number;
        show_answers: number;
        shuffle_questions: number;
        max_attempts: number;
        classroom_id: number | null;
        duration_minutes: number;
      }
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const showAnswers =
    body.show_answers !== undefined ? (body.show_answers ? 1 : 0) : existing.show_answers;
  const shuffleQuestions =
    body.shuffle_questions !== undefined
      ? body.shuffle_questions
        ? 1
        : 0
      : existing.shuffle_questions;
  const maxAttempts =
    body.max_attempts !== undefined &&
    Number.isFinite(Number(body.max_attempts)) &&
    Number(body.max_attempts) >= 0
      ? Math.floor(Number(body.max_attempts))
      : existing.max_attempts;
  const durationMinutes =
    body.duration_minutes !== undefined
      ? Math.max(1, Number(body.duration_minutes))
      : existing.duration_minutes;

  let classroomId = existing.classroom_id;

  const updateTx = db.transaction(() => {
    if (Array.isArray(body.classroom_ids)) {
      const ids: number[] = body.classroom_ids
        .map(Number)
        .filter((n: number) => !Number.isNaN(n) && n > 0);
      classroomId = ids.length > 0 ? ids[0] : null;
      db.prepare("DELETE FROM exam_classrooms WHERE exam_id = ?").run(examId);
      const ins = db.prepare(
        "INSERT OR IGNORE INTO exam_classrooms (exam_id, classroom_id) VALUES (?, ?)"
      );
      for (const cid of ids) {
        ins.run(examId, cid);
      }
    } else if (body.classroom_id !== undefined) {
      classroomId = body.classroom_id ? Number(body.classroom_id) : null;
      db.prepare("DELETE FROM exam_classrooms WHERE exam_id = ?").run(examId);
      if (classroomId) {
        db.prepare(
          "INSERT OR IGNORE INTO exam_classrooms (exam_id, classroom_id) VALUES (?, ?)"
        ).run(examId, classroomId);
      }
    }

    db.prepare(
      "UPDATE exams SET show_answers = ?, shuffle_questions = ?, max_attempts = ?, classroom_id = ?, duration_minutes = ? WHERE id = ?"
    ).run(showAnswers, shuffleQuestions, maxAttempts, classroomId, durationMinutes, examId);
  });

  updateTx();

  const updated = db
    .prepare(
      `SELECT e.*, cl.name as classroom_name
       FROM exams e
       LEFT JOIN classrooms cl ON cl.id = e.classroom_id
       WHERE e.id = ?`
    )
    .get(examId) as Record<string, unknown>;

  const assignedClassrooms = db
    .prepare(
      `SELECT cl.id, cl.name
       FROM exam_classrooms ec
       JOIN classrooms cl ON cl.id = ec.classroom_id
       WHERE ec.exam_id = ?
       ORDER BY cl.name ASC`
    )
    .all(examId) as Array<{ id: number; name: string }>;

  return NextResponse.json({
    exam: {
      ...updated,
      classroom_ids: assignedClassrooms.map((c) => c.id),
      classrooms: assignedClassrooms,
    },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const res = db
    .prepare("DELETE FROM exams WHERE id = ? AND teacher_id = ?")
    .run(Number(id), user.id);

  if (res.changes === 0) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { normalizeExamResultMode } from "@/lib/utils";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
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

  const { id } = await context.params;
  const examId = Number(id);
  const db = await getDb();

  const exam = await db.get<Record<string, unknown>>(
    `SELECT e.*, cl.name as classroom_name
     FROM exams e
     LEFT JOIN classrooms cl ON cl.id = e.classroom_id
     WHERE e.id = ? AND e.teacher_id = ?`,
    examId,
    user.id
  );

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const assignedClassrooms = await db.all<{ id: number; name: string }>(
    `SELECT cl.id, cl.name
     FROM exam_classrooms ec
     JOIN classrooms cl ON cl.id = ec.classroom_id
     WHERE ec.exam_id = ?
     ORDER BY cl.name ASC`,
    examId
  );

  const questions = await db.all(
    "SELECT * FROM exam_questions WHERE exam_id = ? ORDER BY order_index ASC",
    examId
  );

  const submissions = await db.all(
    `SELECT * FROM exam_submissions
     WHERE exam_id = ?
     ORDER BY LOWER(COALESCE(student_class, '')) ASC, score DESC, id DESC`,
    examId
  );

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
  if (!user.permissions.exams) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Đề thi Trắc nghiệm Online." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const examId = Number(id);
  const body = await request.json();
  const db = await getDb();

  const existing = await db.get<{
    id: number;
    show_answers: number;
    shuffle_questions: number;
    max_attempts: number;
    classroom_id: number | null;
    duration_minutes: number;
    due_date: string;
  }>(
    "SELECT id, show_answers, shuffle_questions, max_attempts, classroom_id, duration_minutes, due_date FROM exams WHERE id = ? AND teacher_id = ?",
    examId,
    user.id
  );

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const showAnswers =
    body.show_answers !== undefined
      ? normalizeExamResultMode(body.show_answers)
      : normalizeExamResultMode(existing.show_answers);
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
  const dueDate =
    body.due_date !== undefined ? String(body.due_date || "").trim() : existing.due_date || "";
  if (dueDate) {
    const parsedDue = new Date(dueDate.includes("T") ? dueDate : dueDate.replace(" ", "T"));
    if (Number.isNaN(parsedDue.getTime())) {
      return NextResponse.json(
        { error: "Hạn thực hiện không đúng định dạng ngày giờ." },
        { status: 400 }
      );
    }
  }

  let classroomId = existing.classroom_id;

  await db.transaction(async (tx) => {
    if (Array.isArray(body.classroom_ids)) {
      const ids: number[] = body.classroom_ids
        .map(Number)
        .filter((n: number) => !Number.isNaN(n) && n > 0);
      classroomId = ids.length > 0 ? ids[0] : null;
      await tx.run("DELETE FROM exam_classrooms WHERE exam_id = ?", examId);
      for (const cid of ids) {
        await tx.run(
          "INSERT OR IGNORE INTO exam_classrooms (exam_id, classroom_id) VALUES (?, ?)",
          examId,
          cid
        );
      }
    } else if (body.classroom_id !== undefined) {
      classroomId = body.classroom_id ? Number(body.classroom_id) : null;
      await tx.run("DELETE FROM exam_classrooms WHERE exam_id = ?", examId);
      if (classroomId) {
        await tx.run(
          "INSERT OR IGNORE INTO exam_classrooms (exam_id, classroom_id) VALUES (?, ?)",
          examId,
          classroomId
        );
      }
    }

    await tx.run(
      "UPDATE exams SET show_answers = ?, shuffle_questions = ?, max_attempts = ?, classroom_id = ?, duration_minutes = ?, due_date = ? WHERE id = ?",
      showAnswers,
      shuffleQuestions,
      maxAttempts,
      classroomId,
      durationMinutes,
      dueDate,
      examId
    );
  });

  const updated = (await db.get<Record<string, unknown>>(
    `SELECT e.*, cl.name as classroom_name
     FROM exams e
     LEFT JOIN classrooms cl ON cl.id = e.classroom_id
     WHERE e.id = ?`,
    examId
  ))!;

  const assignedClassrooms = await db.all<{ id: number; name: string }>(
    `SELECT cl.id, cl.name
     FROM exam_classrooms ec
     JOIN classrooms cl ON cl.id = ec.classroom_id
     WHERE ec.exam_id = ?
     ORDER BY cl.name ASC`,
    examId
  );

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
  if (!user.permissions.exams) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Đề thi Trắc nghiệm Online." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const db = await getDb();
  const res = await db.run(
    "DELETE FROM exams WHERE id = ? AND teacher_id = ?",
    Number(id),
    user.id
  );

  if (res.changes === 0) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

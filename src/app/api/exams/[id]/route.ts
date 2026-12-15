import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { getCurrentUser } from "@/lib/auth";
import { normalizeExamResultMode, parseDueDateMs, parseStartTimeMs } from "@/lib/utils";
import { parseShuffleParts } from "@/lib/exam-shuffle";
import {
  getSchoolRegularClassrooms,
  getTeacherAccessibleClassrooms,
} from "@/lib/classroom-access";
import { finalizeExpiredAttemptsForExam } from "@/lib/exam-attempt-finalize";

interface AssignedStudentRow {
  id: number;
  user_id: number | null;
  student_code: string;
  full_name: string;
  classroom_id: number;
  classroom_name: string;
}

async function fetchAssignedStudents(
  db: Awaited<ReturnType<typeof getDb>>,
  assignedClassrooms: Array<{ id: number; name: string }>,
  fallbackClassroomId: unknown
): Promise<AssignedStudentRow[]> {
  const classroomIds =
    assignedClassrooms.length > 0
      ? assignedClassrooms.map((c) => c.id)
      : fallbackClassroomId
      ? [Number(fallbackClassroomId)]
      : [];

  if (classroomIds.length === 0) return [];

  const placeholders = classroomIds.map(() => "?").join(", ");
  return db.all<AssignedStudentRow>(
    `SELECT s.id, s.user_id, s.student_code, s.full_name, s.classroom_id, cl.name as classroom_name
     FROM students s
     JOIN classrooms cl ON cl.id = s.classroom_id
     WHERE s.classroom_id IN (${placeholders})
     ORDER BY cl.name ASC, s.full_name ASC`,
    ...classroomIds
  );
}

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

  await finalizeExpiredAttemptsForExam(db, examId);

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

  const assignedStudents = await fetchAssignedStudents(
    db,
    assignedClassrooms,
    exam.classroom_id
  );

  const canCreateSchoolExam = Boolean(user.permissions.school_exams);
  const schoolClassrooms = canCreateSchoolExam
    ? await getSchoolRegularClassrooms(db)
    : [];

  return NextResponse.json({
    exam: {
      ...exam,
      classroom_ids: assignedClassrooms.map((c) => c.id),
      classrooms: assignedClassrooms,
    },
    questions,
    submissions,
    assigned_students: assignedStudents,
    can_create_school_exam: canCreateSchoolExam,
    school_classrooms: schoolClassrooms,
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
    is_published: number;
    show_answers: number;
    shuffle_questions: number;
    shuffle_parts_json: string | null;
    max_attempts: number;
    classroom_id: number | null;
    subject_name: string | null;
    duration_minutes: number;
    start_time: string;
    due_date: string;
  }>(
    "SELECT id, is_published, show_answers, shuffle_questions, shuffle_parts_json, max_attempts, classroom_id, subject_name, duration_minutes, start_time, due_date FROM exams WHERE id = ? AND teacher_id = ?",
    examId,
    user.id
  );

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const isPublished =
    body.is_published !== undefined ? (body.is_published ? 1 : 0) : existing.is_published;
  const showAnswers =
    body.show_answers !== undefined
      ? normalizeExamResultMode(body.show_answers)
      : normalizeExamResultMode(existing.show_answers);
  let shuffleQuestions =
    body.shuffle_questions !== undefined
      ? body.shuffle_questions
        ? 1
        : 0
      : existing.shuffle_questions;
  let shufflePartsJson = existing.shuffle_parts_json || "";
  if (body.shuffle_parts !== undefined) {
    const parsedParts = parseShuffleParts(body.shuffle_parts);
    if (parsedParts && parsedParts.length > 0) {
      shufflePartsJson = JSON.stringify(parsedParts);
      if (body.shuffle_questions === undefined) {
        shuffleQuestions = 1;
      }
    } else {
      shufflePartsJson = "";
      if (body.shuffle_questions === undefined) {
        shuffleQuestions = 0;
      }
    }
  }
  if (!shuffleQuestions) {
    shufflePartsJson = "";
  }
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
  const startTime =
    body.start_time !== undefined
      ? String(body.start_time || "").trim()
      : existing.start_time || "";
  if (startTime && parseStartTimeMs(startTime) === null) {
    return NextResponse.json(
      { error: "Thời gian bắt đầu không đúng định dạng ngày giờ." },
      { status: 400 }
    );
  }
  const dueDate =
    body.due_date !== undefined ? String(body.due_date || "").trim() : existing.due_date || "";
  if (dueDate && parseDueDateMs(dueDate) === null) {
    return NextResponse.json(
      { error: "Hạn thực hiện không đúng định dạng ngày giờ." },
      { status: 400 }
    );
  }
  if (startTime && dueDate) {
    const sMs = parseStartTimeMs(startTime);
    const dMs = parseDueDateMs(dueDate);
    if (sMs !== null && dMs !== null && dMs <= sMs) {
      return NextResponse.json(
        { error: "Hạn kết thúc phải sau thời gian bắt đầu." },
        { status: 400 }
      );
    }
  }

  let classroomId = existing.classroom_id;
  let subjectName =
    body.subject_name !== undefined
      ? String(body.subject_name || "").trim()
      : String(existing.subject_name || "");

  const targetClassroomIds: number[] | null = Array.isArray(body.classroom_ids)
    ? body.classroom_ids
        .map(Number)
        .filter((n: number) => !Number.isNaN(n) && n > 0)
    : body.classroom_id !== undefined
    ? body.classroom_id
      ? [Number(body.classroom_id)]
      : []
    : null;

  if (targetClassroomIds !== null) {
    const canCreateSchoolExam = Boolean(user.permissions.school_exams);
    const [accessible, schoolRegular] = await Promise.all([
      getTeacherAccessibleClassrooms(db, user.id),
      canCreateSchoolExam ? getSchoolRegularClassrooms(db) : Promise.resolve([]),
    ]);
    const accessibleById = new Map(accessible.map((c) => [c.id, c]));
    const schoolRegularById = new Map(schoolRegular.map((c) => [c.id, c]));
    for (const cid of targetClassroomIds) {
      const access = accessibleById.get(cid);
      const regularClass = canCreateSchoolExam ? schoolRegularById.get(cid) : undefined;
      if (!access && !regularClass) {
        return NextResponse.json(
          { error: "Bạn không được phân công giảng dạy một trong các lớp đã chọn." },
          { status: 403 }
        );
      }
      if (!subjectName && access && access.class_type === "regular" && access.assigned_subjects.length > 0) {
        subjectName = access.assigned_subjects[0].name;
      }
    }
  }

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
      "UPDATE exams SET is_published = ?, show_answers = ?, shuffle_questions = ?, shuffle_parts_json = ?, max_attempts = ?, classroom_id = ?, subject_name = ?, duration_minutes = ?, start_time = ?, due_date = ? WHERE id = ?",
      isPublished,
      showAnswers,
      shuffleQuestions,
      shufflePartsJson,
      maxAttempts,
      classroomId,
      subjectName,
      durationMinutes,
      startTime,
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

  const assignedStudents = await fetchAssignedStudents(
    db,
    assignedClassrooms,
    updated.classroom_id
  );

  await recordAuditLog(db, {
    actor: user,
    action: "exam.update",
    entityType: "exam",
    entityId: examId,
    entityTitle: String(updated.title || ""),
    summary: `Cập nhật cấu hình đề thi "${String(updated.title || "")}".`,
    details: {
      is_published: Boolean(updated.is_published),
      duration_minutes: updated.duration_minutes,
      classroom_count: assignedClassrooms.length,
    },
  });

  return NextResponse.json({
    exam: {
      ...updated,
      classroom_ids: assignedClassrooms.map((c) => c.id),
      classrooms: assignedClassrooms,
    },
    assigned_students: assignedStudents,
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
  const existingExam = await db.get<{ id: number; title: string }>(
    "SELECT id, title FROM exams WHERE id = ? AND teacher_id = ?",
    Number(id),
    user.id
  );
  if (!existingExam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }
  await db.run(
    "DELETE FROM exams WHERE id = ? AND teacher_id = ?",
    Number(id),
    user.id
  );
  await recordAuditLog(db, {
    actor: user,
    action: "exam.delete",
    entityType: "exam",
    entityId: existingExam.id,
    entityTitle: existingExam.title,
    summary: `Xóa đề thi "${existingExam.title}".`,
  });

  return NextResponse.json({ ok: true });
}

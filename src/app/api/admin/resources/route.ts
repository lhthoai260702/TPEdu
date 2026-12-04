import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { normalizeExamResultMode } from "@/lib/utils";

async function requireSuperAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== "superadmin") {
    return null;
  }
  return user;
}

export async function GET(request: Request) {
  const user = await requireSuperAdmin();
  if (!user) {
    return NextResponse.json(
      { error: "Chỉ Super Admin mới có quyền quản lý toàn bộ tài nguyên hệ thống." },
      { status: 403 }
    );
  }

  const db = await getDb();
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const id = Number(searchParams.get("id"));

  if (type === "classroom_students" && id > 0) {
    const students = await db.all<{
      id: number;
      student_code: string;
      full_name: string;
      email: string;
      phone: string;
      created_at: string;
      account_username: string | null;
    }>(
      `SELECT s.id, s.student_code, s.full_name, s.email, s.phone, s.created_at,
              u.email as account_username
       FROM students s
       LEFT JOIN users u ON u.id = s.user_id
       WHERE s.classroom_id = ?
       ORDER BY s.id ASC`,
      id
    );
    return NextResponse.json({ students });
  }

  const [classrooms, exams, examClassroomLinks, assignments] = await Promise.all([
    db.all<{
      id: number;
      teacher_id: number;
      teacher_name: string;
      teacher_email: string;
      name: string;
      grade: string;
      academic_year: string;
      join_code: string;
      created_at: string;
      student_count: number;
      exam_count: number;
      assignment_count: number;
    }>(
      `SELECT c.id, c.teacher_id, u.name as teacher_name, u.email as teacher_email,
              c.name, c.grade, c.academic_year, c.join_code, c.created_at,
              (SELECT COUNT(*) FROM students s WHERE s.classroom_id = c.id) as student_count,
              (SELECT COUNT(DISTINCT e.id) FROM exams e
                 LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
                 WHERE e.classroom_id = c.id OR ec.classroom_id = c.id) as exam_count,
              (SELECT COUNT(*) FROM assignments a WHERE a.classroom_id = c.id) as assignment_count
       FROM classrooms c
       JOIN users u ON u.id = c.teacher_id
       ORDER BY c.id DESC`
    ),
    db.all<{
      id: number;
      teacher_id: number;
      teacher_name: string;
      teacher_email: string;
      classroom_id: number | null;
      classroom_name: string | null;
      title: string;
      duration_minutes: number;
      share_code: string;
      is_published: number;
      show_answers: number;
      max_attempts: number;
      due_date: string;
      created_at: string;
      question_count: number;
      submission_count: number;
    }>(
      `SELECT e.id, e.teacher_id, u.name as teacher_name, u.email as teacher_email,
              e.classroom_id, c.name as classroom_name, e.title, e.duration_minutes,
              e.share_code, e.is_published, e.show_answers, e.max_attempts, e.due_date, e.created_at,
              (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) as question_count,
              (SELECT COUNT(*) FROM exam_submissions s WHERE s.exam_id = e.id) as submission_count
       FROM exams e
       JOIN users u ON u.id = e.teacher_id
       LEFT JOIN classrooms c ON c.id = e.classroom_id
       ORDER BY e.id DESC`
    ),
    db.all<{ exam_id: number; classroom_name: string }>(
      `SELECT ec.exam_id, c.name as classroom_name
       FROM exam_classrooms ec
       JOIN classrooms c ON c.id = ec.classroom_id`
    ),
    db.all<{
      id: number;
      teacher_id: number;
      teacher_name: string;
      teacher_email: string;
      classroom_id: number | null;
      classroom_name: string | null;
      title: string;
      due_date: string;
      share_code: string;
      max_score: number;
      created_at: string;
      submission_count: number;
      graded_count: number;
    }>(
      `SELECT a.id, a.teacher_id, u.name as teacher_name, u.email as teacher_email,
              a.classroom_id, c.name as classroom_name, a.title, a.due_date,
              a.share_code, a.max_score, a.created_at,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as graded_count
       FROM assignments a
       JOIN users u ON u.id = a.teacher_id
       LEFT JOIN classrooms c ON c.id = a.classroom_id
       ORDER BY a.id DESC`
    ),
  ]);

  const classNamesByExamId = new Map<number, string[]>();
  for (const link of examClassroomLinks) {
    const arr = classNamesByExamId.get(link.exam_id) || [];
    if (!arr.includes(link.classroom_name)) {
      arr.push(link.classroom_name);
    }
    classNamesByExamId.set(link.exam_id, arr);
  }

  const enrichedExams = exams.map((e) => {
    const linked = classNamesByExamId.get(e.id) || [];
    const classroomNames =
      linked.length > 0 ? linked : e.classroom_name ? [e.classroom_name] : [];
    return {
      ...e,
      classroom_names: classroomNames,
    };
  });

  return NextResponse.json({
    classrooms,
    exams: enrichedExams,
    assignments,
  });
}

export async function PATCH(request: Request) {
  const user = await requireSuperAdmin();
  if (!user) {
    return NextResponse.json(
      { error: "Chỉ Super Admin mới có quyền chỉnh sửa tài nguyên toàn hệ thống." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const type = String(body.type || "");
  const id = Number(body.id);

  if (!id || Number.isNaN(id)) {
    return NextResponse.json({ error: "ID không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();

  if (type === "classroom") {
    const name = String(body.name || "").trim();
    const grade = String(body.grade || "").trim();
    const academicYear = String(body.academic_year || "").trim();
    if (!name) {
      return NextResponse.json({ error: "Tên lớp không được để trống." }, { status: 400 });
    }
    await db.run(
      "UPDATE classrooms SET name = ?, grade = ?, academic_year = ? WHERE id = ?",
      name,
      grade,
      academicYear,
      id
    );
    return NextResponse.json({ ok: true, message: "Đã cập nhật thông tin lớp học." });
  }

  if (type === "exam") {
    const existing = await db.get<{
      id: number;
      title: string;
      show_answers: number;
      is_published: number;
    }>("SELECT id, title, show_answers, is_published FROM exams WHERE id = ?", id);
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
    }
    const nextTitle =
      body.title !== undefined ? String(body.title).trim() || existing.title : existing.title;
    const nextShowAnswers =
      body.show_answers !== undefined
        ? normalizeExamResultMode(body.show_answers)
        : existing.show_answers;
    const nextPublished =
      body.is_published !== undefined ? (body.is_published ? 1 : 0) : existing.is_published;

    await db.run(
      "UPDATE exams SET title = ?, show_answers = ?, is_published = ? WHERE id = ?",
      nextTitle,
      nextShowAnswers,
      nextPublished,
      id
    );
    return NextResponse.json({ ok: true, message: "Đã cập nhật đề thi." });
  }

  if (type === "assignment") {
    const existing = await db.get<{
      id: number;
      title: string;
      due_date: string;
      max_score: number;
    }>("SELECT id, title, due_date, max_score FROM assignments WHERE id = ?", id);
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy bài tập." }, { status: 404 });
    }
    const nextTitle =
      body.title !== undefined ? String(body.title).trim() || existing.title : existing.title;
    const nextDueDate =
      body.due_date !== undefined ? String(body.due_date || "").trim() : existing.due_date;
    const nextMaxScore =
      body.max_score !== undefined && Number(body.max_score) > 0
        ? Number(body.max_score)
        : existing.max_score;

    await db.run(
      "UPDATE assignments SET title = ?, due_date = ?, max_score = ? WHERE id = ?",
      nextTitle,
      nextDueDate,
      nextMaxScore,
      id
    );
    return NextResponse.json({ ok: true, message: "Đã cập nhật bài tập." });
  }

  return NextResponse.json({ error: "Loại tài nguyên không hợp lệ." }, { status: 400 });
}

export async function DELETE(request: Request) {
  const user = await requireSuperAdmin();
  if (!user) {
    return NextResponse.json(
      { error: "Chỉ Super Admin mới có quyền xóa tài nguyên toàn hệ thống." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const id = Number(searchParams.get("id"));

  if (!id || Number.isNaN(id)) {
    return NextResponse.json({ error: "ID không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();

  if (type === "classroom") {
    await db.run("DELETE FROM classrooms WHERE id = ?", id);
    return NextResponse.json({ ok: true, message: "Đã xóa lớp học." });
  }
  if (type === "exam") {
    await db.run("DELETE FROM exams WHERE id = ?", id);
    return NextResponse.json({ ok: true, message: "Đã xóa đề thi." });
  }
  if (type === "assignment") {
    await db.run("DELETE FROM assignments WHERE id = ?", id);
    return NextResponse.json({ ok: true, message: "Đã xóa bài tập." });
  }
  if (type === "student") {
    await db.run("DELETE FROM students WHERE id = ?", id);
    return NextResponse.json({ ok: true, message: "Đã xóa học sinh khỏi lớp." });
  }

  return NextResponse.json({ error: "Loại tài nguyên không hợp lệ." }, { status: 400 });
}

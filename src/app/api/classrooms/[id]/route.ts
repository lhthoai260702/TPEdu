import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import { getTeacherClassroomAccess } from "@/lib/classroom-access";
import { isValidAcademicYear, isValidGrade } from "@/lib/classroom-constants";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  if (isAdminRole(user.role)) {
    const classroom = await db.get<{
      id: number;
      teacher_id: number;
      name: string;
      grade: string;
      academic_year: string;
      join_code: string;
      class_type: string;
      created_at: string;
    }>(
      `SELECT id, teacher_id, name, grade, academic_year, join_code,
              COALESCE(class_type, 'regular') as class_type, created_at
       FROM classrooms
       WHERE id = ?`,
      classroomId
    );

    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }

    const [students, subjects, reviewTeachers] = await Promise.all([
      db.all(
        `SELECT s.*, u.email as account_username
         FROM students s
         LEFT JOIN users u ON u.id = s.user_id
         WHERE s.classroom_id = ?
         ORDER BY s.id ASC`,
        classroomId
      ),
      db.all(
        `SELECT cs.id, cs.classroom_id, cs.name, cs.teacher_id, cs.is_default,
                u.name as teacher_name, u.email as teacher_email
         FROM classroom_subjects cs
         LEFT JOIN users u ON u.id = cs.teacher_id
         WHERE cs.classroom_id = ?
         ORDER BY cs.id ASC`,
        classroomId
      ),
      db.all(
        `SELECT u.id, u.name, u.email
         FROM classroom_teachers ct
         JOIN users u ON u.id = ct.teacher_id
         WHERE ct.classroom_id = ?
         ORDER BY u.name ASC`,
        classroomId
      ),
    ]);

    return NextResponse.json({
      classroom,
      students,
      subjects,
      review_teachers: reviewTeachers,
    });
  }

  if (user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const access = await getTeacherClassroomAccess(db, classroomId, user.id);
  if (!access) {
    return NextResponse.json(
      { error: "Bạn chưa được phân công giảng dạy lớp học này." },
      { status: 404 }
    );
  }

  const students = await db.all(
    "SELECT * FROM students WHERE classroom_id = ? ORDER BY id ASC",
    classroomId
  );

  return NextResponse.json({
    classroom: {
      id: access.id,
      name: access.name,
      grade: access.grade,
      academic_year: access.academic_year,
      join_code: access.join_code,
      class_type: access.class_type,
      assigned_subjects: access.assigned_subjects,
    },
    students,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền chỉnh sửa lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  const existing = await db.get<{
    id: number;
    name: string;
    grade: string;
    academic_year: string;
  }>("SELECT id, name, grade, academic_year FROM classrooms WHERE id = ?", classroomId);

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const body = await request.json();
  const name = body.name !== undefined ? String(body.name).trim() : existing.name;
  const grade = body.grade !== undefined ? String(body.grade).trim() : existing.grade;
  const academicYear =
    body.academic_year !== undefined
      ? String(body.academic_year).trim()
      : existing.academic_year;

  if (!name) {
    return NextResponse.json({ error: "Tên lớp học không được để trống." }, { status: 400 });
  }
  if (!isValidGrade(grade)) {
    return NextResponse.json({ error: "Khối không hợp lệ." }, { status: 400 });
  }
  if (!isValidAcademicYear(academicYear)) {
    return NextResponse.json({ error: "Năm học không hợp lệ." }, { status: 400 });
  }

  const duplicate = await db.get<{ id: number }>(
    "SELECT id FROM classrooms WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND academic_year = ? AND id != ?",
    name,
    academicYear,
    classroomId
  );
  if (duplicate) {
    return NextResponse.json(
      { error: `Lớp "${name}" trong năm học ${academicYear} đã tồn tại.` },
      { status: 409 }
    );
  }

  await db.run(
    "UPDATE classrooms SET name = ?, grade = ?, academic_year = ? WHERE id = ?",
    name,
    grade,
    academicYear,
    classroomId
  );

  if (name !== existing.name) {
    await db.run(
      "UPDATE exam_submissions SET student_class = ? WHERE LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))",
      name,
      existing.name
    );
    await db.run(
      "UPDATE assignment_submissions SET student_class = ? WHERE LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))",
      name,
      existing.name
    );
  }

  const updated = await db.get("SELECT * FROM classrooms WHERE id = ?", classroomId);
  await recordAuditLog(db, {
    actor: user,
    action: "classroom.update",
    entityType: "classroom",
    entityId: classroomId,
    entityTitle: name,
    summary: `Cập nhật thông tin lớp học "${name}".`,
    details: { grade, academic_year: academicYear },
  });
  return NextResponse.json({ classroom: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền xóa lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const db = await getDb();
  const targetClassroom = await db.get<{ id: number; name: string }>(
    "SELECT id, name FROM classrooms WHERE id = ?",
    Number(id)
  );
  if (!targetClassroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }
  await db.run("DELETE FROM classrooms WHERE id = ?", Number(id));
  await recordAuditLog(db, {
    actor: user,
    action: "classroom.delete",
    entityType: "classroom",
    entityId: targetClassroom.id,
    entityTitle: targetClassroom.name,
    summary: `Xóa lớp học "${targetClassroom.name}".`,
  });

  return NextResponse.json({ ok: true });
}

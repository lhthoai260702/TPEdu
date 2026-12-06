import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền thêm môn học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  const classroom = await db.get<{ id: number; class_type: string }>(
    "SELECT id, COALESCE(class_type, 'regular') as class_type FROM classrooms WHERE id = ?",
    classroomId
  );
  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }
  if (classroom.class_type === "review") {
    return NextResponse.json(
      { error: "Lớp ôn tốt nghiệp không quản lý theo danh sách môn." },
      { status: 400 }
    );
  }

  const body = await request.json();
  const name = String(body.name || "").trim();
  const teacherId = body.teacher_id ? Number(body.teacher_id) : null;

  if (!name) {
    return NextResponse.json({ error: "Vui lòng nhập tên môn học." }, { status: 400 });
  }

  const duplicate = await db.get<{ id: number }>(
    "SELECT id FROM classroom_subjects WHERE classroom_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?))",
    classroomId,
    name
  );
  if (duplicate) {
    return NextResponse.json(
      { error: `Môn "${name}" đã tồn tại trong lớp này.` },
      { status: 409 }
    );
  }

  if (teacherId) {
    const teacher = await db.get<{ id: number }>(
      "SELECT id FROM users WHERE id = ? AND role = 'teacher'",
      teacherId
    );
    if (!teacher) {
      return NextResponse.json({ error: "Giáo viên được chọn không hợp lệ." }, { status: 400 });
    }
  }

  const res = await db.run(
    "INSERT INTO classroom_subjects (classroom_id, name, teacher_id, is_default) VALUES (?, ?, ?, 0)",
    classroomId,
    name,
    teacherId
  );

  const subject = await db.get(
    `SELECT cs.id, cs.classroom_id, cs.name, cs.teacher_id, cs.is_default,
            u.name as teacher_name, u.email as teacher_email
     FROM classroom_subjects cs
     LEFT JOIN users u ON u.id = cs.teacher_id
     WHERE cs.id = ?`,
    Number(res.lastInsertRowid)
  );

  return NextResponse.json({ subject }, { status: 201 });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền phân công giáo viên." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const body = await request.json();
  const subjectId = Number(body.subject_id);
  const teacherId = body.teacher_id ? Number(body.teacher_id) : null;

  if (!subjectId) {
    return NextResponse.json({ error: "Thiếu thông tin môn học." }, { status: 400 });
  }

  const db = await getDb();
  const subject = await db.get<{ id: number }>(
    "SELECT id FROM classroom_subjects WHERE id = ? AND classroom_id = ?",
    subjectId,
    classroomId
  );
  if (!subject) {
    return NextResponse.json({ error: "Không tìm thấy môn học trong lớp này." }, { status: 404 });
  }

  if (teacherId !== null) {
    const teacher = await db.get<{ id: number }>(
      "SELECT id FROM users WHERE id = ? AND role = 'teacher'",
      teacherId
    );
    if (!teacher) {
      return NextResponse.json({ error: "Giáo viên được chọn không hợp lệ." }, { status: 400 });
    }
  }

  await db.run(
    "UPDATE classroom_subjects SET teacher_id = ? WHERE id = ?",
    teacherId,
    subjectId
  );

  const updated = await db.get(
    `SELECT cs.id, cs.classroom_id, cs.name, cs.teacher_id, cs.is_default,
            u.name as teacher_name, u.email as teacher_email
     FROM classroom_subjects cs
     LEFT JOIN users u ON u.id = cs.teacher_id
     WHERE cs.id = ?`,
    subjectId
  );

  return NextResponse.json({ subject: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền xóa môn học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const url = new URL(request.url);
  const subjectId = Number(url.searchParams.get("subjectId"));

  if (!subjectId) {
    return NextResponse.json({ error: "Thiếu mã môn học." }, { status: 400 });
  }

  const db = await getDb();
  const res = await db.run(
    "DELETE FROM classroom_subjects WHERE id = ? AND classroom_id = ?",
    subjectId,
    classroomId
  );

  if (res.changes === 0) {
    return NextResponse.json({ error: "Không tìm thấy môn học." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

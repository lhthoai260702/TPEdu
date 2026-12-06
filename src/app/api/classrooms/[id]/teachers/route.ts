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
      { error: "Chỉ Quản trị viên mới có quyền phân công giáo viên." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const body = await request.json();
  const teacherId = Number(body.teacher_id);

  if (!teacherId) {
    return NextResponse.json({ error: "Vui lòng chọn giáo viên." }, { status: 400 });
  }

  const db = await getDb();
  const classroom = await db.get<{ id: number; class_type: string }>(
    "SELECT id, COALESCE(class_type, 'regular') as class_type FROM classrooms WHERE id = ?",
    classroomId
  );
  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }
  if (classroom.class_type !== "review") {
    return NextResponse.json(
      { error: "Với lớp chính khóa, vui lòng phân công giáo viên theo từng môn học." },
      { status: 400 }
    );
  }

  const teacher = await db.get<{ id: number; name: string; email: string }>(
    "SELECT id, name, email FROM users WHERE id = ? AND role = 'teacher'",
    teacherId
  );
  if (!teacher) {
    return NextResponse.json({ error: "Giáo viên không hợp lệ." }, { status: 400 });
  }

  await db.run(
    "INSERT OR IGNORE INTO classroom_teachers (classroom_id, teacher_id) VALUES (?, ?)",
    classroomId,
    teacherId
  );

  return NextResponse.json({ teacher }, { status: 201 });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền gỡ giáo viên." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const url = new URL(request.url);
  const teacherId = Number(url.searchParams.get("teacherId"));

  if (!teacherId) {
    return NextResponse.json({ error: "Thiếu mã giáo viên." }, { status: 400 });
  }

  const db = await getDb();
  await db.run(
    "DELETE FROM classroom_teachers WHERE classroom_id = ? AND teacher_id = ?",
    classroomId,
    teacherId
  );

  return NextResponse.json({ ok: true });
}

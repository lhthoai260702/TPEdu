import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = getDb();

  const classroom = db
    .prepare("SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?")
    .get(classroomId, user.id);

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const body = await request.json();
  const fullName = String(body.full_name || "").trim();
  const studentCode = String(body.student_code || "").trim();
  const email = String(body.email || "").trim();

  if (!fullName) {
    return NextResponse.json({ error: "Vui lòng nhập họ tên học sinh." }, { status: 400 });
  }

  let linkedUserId: number | null = null;
  if (email) {
    const matchedUser = db
      .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND role = 'student'")
      .get(email) as { id: number } | undefined;
    if (matchedUser) {
      linkedUserId = matchedUser.id;
    }
  }

  const res = db
    .prepare(
      "INSERT INTO students (classroom_id, user_id, student_code, full_name, email) VALUES (?, ?, ?, ?, ?)"
    )
    .run(classroomId, linkedUserId, studentCode, fullName, email);

  const student = db.prepare("SELECT * FROM students WHERE id = ?").get(Number(res.lastInsertRowid));
  return NextResponse.json({ student }, { status: 201 });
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
  const classroomId = Number(id);
  const db = getDb();

  const classroom = db
    .prepare("SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?")
    .get(classroomId, user.id);

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const body = await request.json();
  const studentId = Number(body.studentId);
  const newPassword = String(body.newPassword || "");

  if (!studentId) {
    return NextResponse.json({ error: "Thiếu thông tin học sinh." }, { status: 400 });
  }

  if (newPassword.length < 6) {
    return NextResponse.json(
      { error: "Mật khẩu mới phải có tối thiểu 6 ký tự." },
      { status: 400 }
    );
  }

  const student = db
    .prepare("SELECT id, user_id, email, full_name FROM students WHERE id = ? AND classroom_id = ?")
    .get(studentId, classroomId) as
    | { id: number; user_id: number | null; email: string; full_name: string }
    | undefined;

  if (!student) {
    return NextResponse.json({ error: "Không tìm thấy học sinh trong lớp này." }, { status: 404 });
  }

  let targetUser: { id: number; role: string } | undefined;
  if (student.user_id) {
    targetUser = db
      .prepare("SELECT id, role FROM users WHERE id = ?")
      .get(student.user_id) as { id: number; role: string } | undefined;
  } else if (student.email) {
    targetUser = db
      .prepare("SELECT id, role FROM users WHERE LOWER(email) = LOWER(?)")
      .get(student.email) as { id: number; role: string } | undefined;
    if (targetUser && targetUser.role === "student") {
      db.prepare("UPDATE students SET user_id = ? WHERE id = ?").run(targetUser.id, student.id);
    }
  }

  if (!targetUser) {
    return NextResponse.json(
      { error: "Học sinh này chưa có tài khoản đăng nhập trong hệ thống." },
      { status: 400 }
    );
  }

  if (targetUser.role !== "student") {
    return NextResponse.json(
      { error: "Chỉ có thể cập nhật mật khẩu cho tài khoản học sinh." },
      { status: 403 }
    );
  }

  const passwordHash = bcrypt.hashSync(newPassword, 10);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, targetUser.id);

  return NextResponse.json({
    ok: true,
    message: `Đã cập nhật mật khẩu mới cho học sinh ${student.full_name}.`,
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const studentId = Number(url.searchParams.get("studentId"));

  const db = getDb();
  const classroom = db
    .prepare("SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?")
    .get(Number(id), user.id);

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  db.prepare("DELETE FROM students WHERE id = ? AND classroom_id = ?").run(studentId, Number(id));
  return NextResponse.json({ ok: true });
}

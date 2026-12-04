import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getCurrentUser, invalidateUserSessions } from "@/lib/auth";
import { encryptPasswordForVault } from "@/lib/password-vault";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  const classroom = await db.get(
    "SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?",
    classroomId,
    user.id
  );

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const body = await request.json();
  const fullName = String(body.full_name || "").trim();
  const studentCode = String(body.student_code || "").trim();
  const rawEmail = String(body.email || "").trim();
  const email = rawEmail.toLowerCase();
  const rawPassword = String(body.password || "").trim();

  if (!fullName) {
    return NextResponse.json({ error: "Vui lòng nhập họ tên học sinh." }, { status: 400 });
  }

  if (rawPassword && rawPassword.length < 6) {
    return NextResponse.json(
      { error: "Mật khẩu phải có tối thiểu 6 ký tự." },
      { status: 400 }
    );
  }

  let linkedUserId: number | null = null;
  let accountCreated = false;
  if (email) {
    const matchedUser = await db.get<{ id: number; role: string }>(
      "SELECT id, role FROM users WHERE LOWER(email) = LOWER(?)",
      email
    );
    if (matchedUser) {
      if (matchedUser.role !== "student") {
        return NextResponse.json(
          { error: `Tên đăng nhập "${rawEmail}" đã thuộc tài khoản giáo viên/quản trị.` },
          { status: 400 }
        );
      }
      linkedUserId = matchedUser.id;
    } else {
      const effectivePassword = rawPassword || "123456";
      const passwordHash = bcrypt.hashSync(effectivePassword, 10);
      const passwordEncrypted = encryptPasswordForVault(effectivePassword);
      const userRes = await db.run(
        "INSERT INTO users (name, email, password_hash, password_encrypted, role) VALUES (?, ?, ?, ?, 'student')",
        fullName,
        email,
        passwordHash,
        passwordEncrypted
      );
      linkedUserId = Number(userRes.lastInsertRowid);
      accountCreated = true;
    }
  }

  const res = await db.run(
    "INSERT INTO students (classroom_id, user_id, student_code, full_name, email) VALUES (?, ?, ?, ?, ?)",
    classroomId,
    linkedUserId,
    studentCode,
    fullName,
    email
  );

  const student = await db.get(
    "SELECT * FROM students WHERE id = ?",
    Number(res.lastInsertRowid)
  );
  return NextResponse.json({ student, account_created: accountCreated }, { status: 201 });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  const classroom = await db.get(
    "SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?",
    classroomId,
    user.id
  );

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

  const student = await db.get<{
    id: number;
    user_id: number | null;
    email: string;
    full_name: string;
  }>(
    "SELECT id, user_id, email, full_name FROM students WHERE id = ? AND classroom_id = ?",
    studentId,
    classroomId
  );

  if (!student) {
    return NextResponse.json({ error: "Không tìm thấy học sinh trong lớp này." }, { status: 404 });
  }

  let targetUser: { id: number; role: string } | undefined;
  if (student.user_id) {
    targetUser = await db.get<{ id: number; role: string }>(
      "SELECT id, role FROM users WHERE id = ?",
      student.user_id
    );
  } else if (student.email) {
    targetUser = await db.get<{ id: number; role: string }>(
      "SELECT id, role FROM users WHERE LOWER(email) = LOWER(?)",
      student.email
    );
    if (targetUser && targetUser.role === "student") {
      await db.run("UPDATE students SET user_id = ? WHERE id = ?", targetUser.id, student.id);
    }
  }

  if (!targetUser) {
    const usernameLower = (student.email || "").trim().toLowerCase();
    if (!usernameLower) {
      return NextResponse.json(
        { error: "Học sinh này chưa có tên đăng nhập để tạo tài khoản." },
        { status: 400 }
      );
    }

    const passwordHash = bcrypt.hashSync(newPassword, 10);
    const passwordEncrypted = encryptPasswordForVault(newPassword);
    const userRes = await db.run(
      "INSERT INTO users (name, email, password_hash, password_encrypted, role) VALUES (?, ?, ?, ?, 'student')",
      student.full_name,
      usernameLower,
      passwordHash,
      passwordEncrypted
    );
    const newUserId = Number(userRes.lastInsertRowid);
    await db.run(
      "UPDATE students SET user_id = ?, email = ? WHERE id = ?",
      newUserId,
      usernameLower,
      student.id
    );

    return NextResponse.json({
      ok: true,
      message: `Đã tạo tài khoản và cập nhật mật khẩu mới cho học sinh ${student.full_name}.`,
    });
  }

  if (targetUser.role !== "student") {
    return NextResponse.json(
      { error: "Chỉ có thể cập nhật mật khẩu cho tài khoản học sinh." },
      { status: 403 }
    );
  }

  const passwordHash = bcrypt.hashSync(newPassword, 10);
  const passwordEncrypted = encryptPasswordForVault(newPassword);
  await db.run(
    "UPDATE users SET password_hash = ?, password_encrypted = ? WHERE id = ?",
    passwordHash,
    passwordEncrypted,
    targetUser.id
  );
  await invalidateUserSessions(targetUser.id);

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
  if (!user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const studentId = Number(url.searchParams.get("studentId"));

  const db = await getDb();
  const classroom = await db.get(
    "SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?",
    Number(id),
    user.id
  );

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  await db.run("DELETE FROM students WHERE id = ? AND classroom_id = ?", studentId, Number(id));
  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/password-hash";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { getCurrentUser, invalidateUserSessions, isAdminRole } from "@/lib/auth";
import { encryptPasswordForVault } from "@/lib/password-vault";
import { getTeacherClassroomAccess } from "@/lib/classroom-access";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền thêm học sinh vào lớp." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  const classroom = await db.get<{ id: number; name: string }>(
    "SELECT id, name FROM classrooms WHERE id = ?",
    classroomId
  );

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const body = await request.json();

  // Mode 1: Bulk add existing students from other classrooms and/or unassigned student user accounts
  if (Array.isArray(body.existing_student_ids) || Array.isArray(body.existing_user_ids)) {
    const studentIds: number[] = Array.isArray(body.existing_student_ids)
      ? body.existing_student_ids
          .map(Number)
          .filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    const userIds: number[] = Array.isArray(body.existing_user_ids)
      ? body.existing_user_ids
          .map(Number)
          .filter((n: number) => Number.isInteger(n) && n > 0)
      : [];

    if (studentIds.length === 0 && userIds.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 học sinh để thêm vào lớp." },
        { status: 400 }
      );
    }

    const candidates: Array<{
      user_id: number | null;
      student_code: string;
      full_name: string;
      email: string;
      phone: string;
    }> = [];

    if (studentIds.length > 0) {
      const placeholders = studentIds.map(() => "?").join(",");
      const sourceStudents = await db.all<{
        user_id: number | null;
        student_code: string;
        full_name: string;
        email: string;
        phone: string;
      }>(
        `SELECT user_id, student_code, full_name, email, phone
         FROM students
         WHERE id IN (${placeholders})`,
        ...studentIds
      );
      candidates.push(...sourceStudents);
    }

    if (userIds.length > 0) {
      const placeholders = userIds.map(() => "?").join(",");
      const sourceUsers = await db.all<{
        id: number;
        name: string;
        email: string;
      }>(
        `SELECT id, name, email
         FROM users
         WHERE id IN (${placeholders}) AND role = 'student'`,
        ...userIds
      );
      for (const u of sourceUsers) {
        candidates.push({
          user_id: u.id,
          student_code: "",
          full_name: u.name,
          email: u.email || "",
          phone: "",
        });
      }
    }

    const existingInTarget = await db.all<{
      user_id: number | null;
      email: string;
      full_name: string;
      student_code: string;
    }>(
      "SELECT user_id, email, full_name, student_code FROM students WHERE classroom_id = ?",
      classroomId
    );

    const existingUserIds = new Set<number>();
    const existingEmails = new Set<string>();
    const existingNameCodes = new Set<string>();
    for (const ex of existingInTarget) {
      if (ex.user_id) existingUserIds.add(ex.user_id);
      if (ex.email?.trim()) existingEmails.add(ex.email.trim().toLowerCase());
      existingNameCodes.add(
        `${ex.full_name.trim().toLowerCase()}|${(ex.student_code || "").trim().toLowerCase()}`
      );
    }

    let addedCount = 0;
    let skippedCount = 0;

    await db.transaction(async (tx) => {
      for (const st of candidates) {
        const emailLower = (st.email || "").trim().toLowerCase();
        const nameCodeKey = `${st.full_name.trim().toLowerCase()}|${(st.student_code || "").trim().toLowerCase()}`;
        const isDup =
          (st.user_id !== null && existingUserIds.has(st.user_id)) ||
          (emailLower !== "" && existingEmails.has(emailLower)) ||
          existingNameCodes.has(nameCodeKey);

        if (isDup) {
          skippedCount += 1;
          continue;
        }

        await tx.run(
          "INSERT INTO students (classroom_id, user_id, student_code, full_name, email, phone) VALUES (?, ?, ?, ?, ?, ?)",
          classroomId,
          st.user_id,
          st.student_code || "",
          st.full_name,
          st.email || "",
          st.phone || ""
        );
        if (st.user_id) existingUserIds.add(st.user_id);
        if (emailLower) existingEmails.add(emailLower);
        existingNameCodes.add(nameCodeKey);
        addedCount += 1;
      }
    });

    await recordAuditLog(db, {
      actor: user,
      action: "student.add",
      entityType: "student",
      entityId: classroomId,
      entityTitle: classroom.name,
      summary: `Thêm ${addedCount} học sinh có sẵn vào lớp ${classroom.name}.`,
      details: { classroom_id: classroomId, added_count: addedCount, skipped_count: skippedCount },
    });

    return NextResponse.json(
      {
        ok: true,
        added_count: addedCount,
        skipped_count: skippedCount,
        message:
          skippedCount > 0
            ? `Đã thêm ${addedCount} học sinh vào lớp (bỏ qua ${skippedCount} học sinh đã có trong lớp).`
            : `Đã thêm ${addedCount} học sinh vào lớp.`,
      },
      { status: 201 }
    );
  }

  // Mode 2: Add a single student manually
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
      const passwordHash = await hashPassword(effectivePassword);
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
  await recordAuditLog(db, {
    actor: user,
    action: "student.add",
    entityType: "student",
    entityId: Number(res.lastInsertRowid),
    entityTitle: fullName,
    summary: `Thêm học sinh "${fullName}" vào lớp ${classroom.name}.`,
    details: { classroom_id: classroomId, classroom_name: classroom.name, account_created: accountCreated },
  });
  return NextResponse.json({ student, account_created: accountCreated }, { status: 201 });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (!isAdminRole(user.role) && user.role !== "teacher")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "teacher" && !user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  if (isAdminRole(user.role)) {
    const classroom = await db.get("SELECT id FROM classrooms WHERE id = ?", classroomId);
    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
  } else {
    const access = await getTeacherClassroomAccess(db, classroomId, user.id);
    if (!access) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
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

    const passwordHash = await hashPassword(newPassword);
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

    await recordAuditLog(db, {
      actor: user,
      action: "student.reset_password",
      entityType: "student",
      entityId: student.id,
      entityTitle: student.full_name,
      summary: `Tạo tài khoản và đặt mật khẩu cho học sinh "${student.full_name}".`,
      details: { classroom_id: classroomId },
    });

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

  const passwordHash = await hashPassword(newPassword);
  const passwordEncrypted = encryptPasswordForVault(newPassword);
  await db.run(
    "UPDATE users SET password_hash = ?, password_encrypted = ? WHERE id = ?",
    passwordHash,
    passwordEncrypted,
    targetUser.id
  );
  await invalidateUserSessions(targetUser.id);
  await recordAuditLog(db, {
    actor: user,
    action: "student.reset_password",
    entityType: "student",
    entityId: student.id,
    entityTitle: student.full_name,
    summary: `Đổi mật khẩu cho học sinh "${student.full_name}".`,
    details: { classroom_id: classroomId },
  });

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
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền xóa học sinh khỏi lớp." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const studentId = Number(url.searchParams.get("studentId"));

  const db = await getDb();
  const classroom = await db.get<{ id: number; name: string }>(
    "SELECT id, name FROM classrooms WHERE id = ?",
    Number(id)
  );

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const targetStudent = await db.get<{ id: number; full_name: string }>(
    "SELECT id, full_name FROM students WHERE id = ? AND classroom_id = ?",
    studentId,
    Number(id)
  );
  await db.run("DELETE FROM students WHERE id = ? AND classroom_id = ?", studentId, Number(id));
  if (targetStudent) {
    await recordAuditLog(db, {
      actor: user,
      action: "student.remove",
      entityType: "student",
      entityId: targetStudent.id,
      entityTitle: targetStudent.full_name,
      summary: `Xóa học sinh "${targetStudent.full_name}" khỏi lớp ${classroom.name}.`,
      details: { classroom_id: Number(id), classroom_name: classroom.name },
    });
  }
  return NextResponse.json({ ok: true });
}

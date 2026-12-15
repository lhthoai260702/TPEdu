import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/password-hash";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import {
  getCurrentUser,
  invalidateUserSessions,
  clearUserSessionCache,
  isAdminRole,
  type UserRole,
} from "@/lib/auth";
import {
  normalizeTeacherPermissions,
  parseTeacherPermissions,
} from "@/lib/teacher-permissions";
import {
  decryptPasswordFromVault,
  encryptPasswordForVault,
} from "@/lib/password-vault";

interface DbUserRow {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  permissions_json: string | null;
  password_encrypted: string | null;
  created_at: string;
}

function serializeUser(row: DbUserRow, includePassword: boolean) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    created_at: row.created_at,
    permissions:
      row.role === "teacher"
        ? parseTeacherPermissions(row.permissions_json, row.role)
        : undefined,
    ...(includePassword
      ? { visible_password: decryptPasswordFromVault(row.password_encrypted) }
      : {}),
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ quản trị viên mới có quyền truy cập." },
      { status: 403 }
    );
  }

  const isSuperAdmin = user.role === "superadmin";
  const db = await getDb();
  const rows = isSuperAdmin
    ? await db.all<DbUserRow>(
        "SELECT id, name, email, role, permissions_json, password_encrypted, created_at FROM users ORDER BY id DESC"
      )
    : await db.all<DbUserRow>(
        "SELECT id, name, email, role, permissions_json, password_encrypted, created_at FROM users WHERE role != 'superadmin' ORDER BY id DESC"
      );

  return NextResponse.json({
    users: rows.map((row) => serializeUser(row, isSuperAdmin)),
  });
}

export async function POST(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || !isAdminRole(currentUser.role)) {
    return NextResponse.json(
      { error: "Chỉ quản trị viên mới có quyền tạo tài khoản." },
      { status: 403 }
    );
  }

  const isSuperAdmin = currentUser.role === "superadmin";
  const body = await request.json();
  const name = String(body.name || "").trim();
  const username = String(body.username || body.email || "")
    .trim()
    .toLowerCase();
  const password = String(body.password || "");
  const role: UserRole | null =
    body.role === "teacher"
      ? "teacher"
      : body.role === "student"
        ? "student"
        : body.role === "admin" && isSuperAdmin
          ? "admin"
          : null;

  if (!name || !username || password.length < 6 || !role) {
    return NextResponse.json(
      {
        error: isSuperAdmin
          ? "Vui lòng nhập đầy đủ họ tên, tên đăng nhập, mật khẩu (≥ 6 ký tự) và chọn vai trò hợp lệ."
          : "Vui lòng nhập đầy đủ họ tên, tên đăng nhập, mật khẩu (≥ 6 ký tự) và chọn vai trò Giáo viên hoặc Học sinh.",
      },
      { status: 400 }
    );
  }

  const db = await getDb();
  const existing = await db.get(
    "SELECT id FROM users WHERE email = ?",
    username.trim().toLowerCase()
  );
  if (existing) {
    return NextResponse.json(
      { error: "Tên đăng nhập này đã tồn tại trong hệ thống." },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(password);
  const passwordEncrypted = encryptPasswordForVault(password);
  const permissionsJson =
    role === "teacher"
      ? JSON.stringify(normalizeTeacherPermissions(body.permissions, false))
      : null;

  const res = await db.run(
    "INSERT INTO users (name, email, password_hash, password_encrypted, role, permissions_json) VALUES (?, ?, ?, ?, ?, ?)",
    name,
    username,
    passwordHash,
    passwordEncrypted,
    role,
    permissionsJson
  );

  const created = await db.get<DbUserRow>(
    "SELECT id, name, email, role, permissions_json, password_encrypted, created_at FROM users WHERE id = ?",
    Number(res.lastInsertRowid)
  );

  if (created) {
    await recordAuditLog(db, {
      actor: currentUser,
      action: "user.create",
      entityType: "user",
      entityId: created.id,
      entityTitle: `${created.name} (${created.email})`,
      summary: `Tạo tài khoản ${created.role} "${created.name}" (${created.email}).`,
      details: { role: created.role, email: created.email },
    });
  }

  return NextResponse.json(
    { user: created ? serializeUser(created, isSuperAdmin) : null },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || !isAdminRole(currentUser.role)) {
    return NextResponse.json(
      { error: "Chỉ quản trị viên mới có quyền cập nhật tài khoản." },
      { status: 403 }
    );
  }

  const isSuperAdmin = currentUser.role === "superadmin";
  const body = await request.json();
  const targetId = Number(body.userId);
  const hasNameUpdate = typeof body.name === "string";
  const hasPasswordUpdate = typeof body.newPassword === "string" && body.newPassword.length > 0;
  const hasPermissionsUpdate = body.permissions !== undefined;

  if (!targetId) {
    return NextResponse.json({ error: "Thiếu thông tin tài khoản." }, { status: 400 });
  }

  if (!hasNameUpdate && !hasPasswordUpdate && !hasPermissionsUpdate) {
    return NextResponse.json(
      { error: "Không có thông tin cần cập nhật." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const targetUser = await db.get<{ id: number; name: string; role: UserRole }>(
    "SELECT id, name, role FROM users WHERE id = ?",
    targetId
  );

  if (!targetUser) {
    return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
  }

  if (targetUser.role === "superadmin") {
    if (!isSuperAdmin) {
      return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
    }
    if (targetUser.id !== currentUser.id) {
      return NextResponse.json(
        { error: "Không thể cập nhật tài khoản Super Admin khác." },
        { status: 403 }
      );
    }
  }

  if (targetUser.role === "admin" && !isSuperAdmin) {
    return NextResponse.json(
      { error: "Chỉ Super Admin mới có thể cập nhật tài khoản Admin." },
      { status: 403 }
    );
  }

  if (hasNameUpdate) {
    const trimmedName = String(body.name || "").trim();
    if (!trimmedName) {
      return NextResponse.json(
        { error: "Họ và tên không được để trống." },
        { status: 400 }
      );
    }
    if (trimmedName.length > 100) {
      return NextResponse.json(
        { error: "Họ và tên không được vượt quá 100 ký tự." },
        { status: 400 }
      );
    }

    await db.run("UPDATE users SET name = ? WHERE id = ?", trimmedName, targetUser.id);
    if (targetUser.role === "student") {
      await db.run("UPDATE students SET full_name = ? WHERE user_id = ?", trimmedName, targetUser.id);
    }
    clearUserSessionCache(targetUser.id);
    await recordAuditLog(db, {
      actor: currentUser,
      action: "user.update",
      entityType: "user",
      entityId: targetUser.id,
      entityTitle: trimmedName,
      summary: `Đổi tên tài khoản "${targetUser.name}" thành "${trimmedName}".`,
      details: { role: targetUser.role, old_name: targetUser.name, new_name: trimmedName },
    });

    if (!hasPermissionsUpdate && !hasPasswordUpdate) {
      return NextResponse.json({
        ok: true,
        name: trimmedName,
        message: `Đã đổi tên tài khoản thành "${trimmedName}".`,
      });
    }
  }

  if (hasPermissionsUpdate) {
    if (targetUser.role !== "teacher") {
      return NextResponse.json(
        { error: "Chỉ có thể phân quyền chức năng cho tài khoản giáo viên." },
        { status: 400 }
      );
    }
    const normalized = normalizeTeacherPermissions(body.permissions, false);
    await db.run(
      "UPDATE users SET permissions_json = ? WHERE id = ?",
      JSON.stringify(normalized),
      targetUser.id
    );
    clearUserSessionCache(targetUser.id);
    await recordAuditLog(db, {
      actor: currentUser,
      action: "user.update",
      entityType: "user",
      entityId: targetUser.id,
      entityTitle: targetUser.name,
      summary: `Cập nhật phân quyền cho giáo viên "${targetUser.name}".`,
      details: { role: targetUser.role, permissions: normalized },
    });

    if (!hasPasswordUpdate) {
      return NextResponse.json({
        ok: true,
        permissions: normalized,
        message: `Đã cập nhật quyền chức năng cho giáo viên ${targetUser.name}.`,
      });
    }
  }

  if (hasPasswordUpdate) {
    const newPassword = String(body.newPassword || "");
    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: "Mật khẩu mới phải có tối thiểu 6 ký tự." },
        { status: 400 }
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
    await invalidateUserSessions(targetUser.id, targetUser.id === currentUser.id);
    await recordAuditLog(db, {
      actor: currentUser,
      action: "user.reset_password",
      entityType: "user",
      entityId: targetUser.id,
      entityTitle: targetUser.name,
      summary: `Đổi mật khẩu cho tài khoản ${targetUser.role} "${targetUser.name}".`,
      details: { role: targetUser.role },
    });

    const roleLabel =
      targetUser.role === "admin"
        ? "admin"
        : targetUser.role === "superadmin"
          ? "superadmin"
          : targetUser.role === "teacher"
            ? "giáo viên"
            : "học sinh";
    return NextResponse.json({
      ok: true,
      message: `Đã cập nhật mật khẩu mới cho ${roleLabel} ${targetUser.name}.`,
    });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || !isAdminRole(currentUser.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const url = new URL(request.url);
  const targetId = Number(url.searchParams.get("id"));
  if (!targetId || targetId === currentUser.id) {
    return NextResponse.json(
      { error: "Không thể xóa tài khoản quản trị đang đăng nhập." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const targetUser = await db.get<{ id: number; name: string; email: string; role: string }>(
    "SELECT id, name, email, role FROM users WHERE id = ?",
    targetId
  );
  const res =
    currentUser.role === "superadmin"
      ? await db.run("DELETE FROM users WHERE id = ? AND role != 'superadmin'", targetId)
      : await db.run(
          "DELETE FROM users WHERE id = ? AND role NOT IN ('admin', 'superadmin')",
          targetId
        );
  if (res.changes > 0 && targetUser) {
    clearUserSessionCache(targetId);
    await recordAuditLog(db, {
      actor: currentUser,
      action: "user.delete",
      entityType: "user",
      entityId: targetUser.id,
      entityTitle: `${targetUser.name} (${targetUser.email})`,
      summary: `Xóa tài khoản ${targetUser.role} "${targetUser.name}" (${targetUser.email}).`,
      details: { role: targetUser.role, email: targetUser.email },
    });
  }
  return NextResponse.json({ ok: true });
}

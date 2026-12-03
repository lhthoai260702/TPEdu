import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import {
  getCurrentUser,
  invalidateUserSessions,
  clearUserSessionCache,
} from "@/lib/auth";
import {
  normalizeTeacherPermissions,
  parseTeacherPermissions,
} from "@/lib/teacher-permissions";

interface DbUserRow {
  id: number;
  name: string;
  email: string;
  role: "admin" | "teacher" | "student";
  permissions_json: string | null;
  created_at: string;
}

function serializeUser(row: DbUserRow) {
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
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json(
      { error: "Chỉ quản trị viên mới có quyền truy cập." },
      { status: 403 }
    );
  }

  const db = await getDb();
  const rows = await db.all<DbUserRow>(
    "SELECT id, name, email, role, permissions_json, created_at FROM users ORDER BY id DESC"
  );

  return NextResponse.json({ users: rows.map(serializeUser) });
}

export async function POST(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json(
      { error: "Chỉ quản trị viên mới có quyền tạo tài khoản." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const name = String(body.name || "").trim();
  const username = String(body.username || body.email || "")
    .trim()
    .toLowerCase();
  const password = String(body.password || "");
  const role =
    body.role === "teacher"
      ? "teacher"
      : body.role === "student"
        ? "student"
        : null;

  if (!name || !username || password.length < 6 || !role) {
    return NextResponse.json(
      {
        error:
          "Vui lòng nhập đầy đủ họ tên, tên đăng nhập, mật khẩu (≥ 6 ký tự) và chọn vai trò Giáo viên hoặc Học sinh.",
      },
      { status: 400 }
    );
  }

  const db = await getDb();
  const existing = await db.get(
    "SELECT id FROM users WHERE LOWER(email) = ?",
    username
  );
  if (existing) {
    return NextResponse.json(
      { error: "Tên đăng nhập này đã tồn tại trong hệ thống." },
      { status: 409 }
    );
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const permissionsJson =
    role === "teacher"
      ? JSON.stringify(normalizeTeacherPermissions(body.permissions, false))
      : null;

  const res = await db.run(
    "INSERT INTO users (name, email, password_hash, role, permissions_json) VALUES (?, ?, ?, ?, ?)",
    name,
    username,
    passwordHash,
    role,
    permissionsJson
  );

  const created = await db.get<DbUserRow>(
    "SELECT id, name, email, role, permissions_json, created_at FROM users WHERE id = ?",
    Number(res.lastInsertRowid)
  );

  return NextResponse.json(
    { user: created ? serializeUser(created) : null },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json(
      { error: "Chỉ quản trị viên mới có quyền cập nhật tài khoản." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const targetId = Number(body.userId);
  const hasPasswordUpdate = typeof body.newPassword === "string" && body.newPassword.length > 0;
  const hasPermissionsUpdate = body.permissions !== undefined;

  if (!targetId) {
    return NextResponse.json({ error: "Thiếu thông tin tài khoản." }, { status: 400 });
  }

  if (!hasPasswordUpdate && !hasPermissionsUpdate) {
    return NextResponse.json(
      { error: "Không có thông tin cần cập nhật." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const targetUser = await db.get<{ id: number; name: string; role: string }>(
    "SELECT id, name, role FROM users WHERE id = ?",
    targetId
  );

  if (!targetUser) {
    return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
  }

  if (targetUser.role === "admin") {
    return NextResponse.json(
      { error: "Chỉ có thể cập nhật tài khoản giáo viên và học sinh." },
      { status: 403 }
    );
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
    const passwordHash = bcrypt.hashSync(newPassword, 10);
    await db.run(
      "UPDATE users SET password_hash = ? WHERE id = ?",
      passwordHash,
      targetUser.id
    );
    await invalidateUserSessions(targetUser.id);

    const roleLabel = targetUser.role === "teacher" ? "giáo viên" : "học sinh";
    return NextResponse.json({
      ok: true,
      message: `Đã cập nhật mật khẩu mới cho ${roleLabel} ${targetUser.name}.`,
    });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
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
  await db.run("DELETE FROM users WHERE id = ? AND role != 'admin'", targetId);
  return NextResponse.json({ ok: true });
}

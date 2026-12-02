import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Chỉ quản trị viên mới có quyền truy cập." }, { status: 403 });
  }

  const db = getDb();
  const users = db
    .prepare("SELECT id, name, email, role, created_at FROM users ORDER BY id DESC")
    .all();

  return NextResponse.json({ users });
}

export async function POST(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Chỉ quản trị viên mới có quyền tạo tài khoản." }, { status: 403 });
  }

  const body = await request.json();
  const name = String(body.name || "").trim();
  const username = String(body.username || body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const role = body.role === "teacher" ? "teacher" : body.role === "student" ? "student" : null;

  if (!name || !username || password.length < 6 || !role) {
    return NextResponse.json(
      { error: "Vui lòng nhập đầy đủ họ tên, tên đăng nhập, mật khẩu (≥ 6 ký tự) và chọn vai trò Giáo viên hoặc Học sinh." },
      { status: 400 }
    );
  }

  const db = getDb();
  const existing = db.prepare("SELECT id FROM users WHERE LOWER(email) = ?").get(username);
  if (existing) {
    return NextResponse.json({ error: "Tên đăng nhập này đã tồn tại trong hệ thống." }, { status: 409 });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const res = db
    .prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)")
    .run(name, username, passwordHash, role);

  const created = db
    .prepare("SELECT id, name, email, role, created_at FROM users WHERE id = ?")
    .get(Number(res.lastInsertRowid));

  return NextResponse.json({ user: created }, { status: 201 });
}

export async function PATCH(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json(
      { error: "Chỉ quản trị viên mới có quyền cập nhật mật khẩu." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const targetId = Number(body.userId);
  const newPassword = String(body.newPassword || "");

  if (!targetId) {
    return NextResponse.json({ error: "Thiếu thông tin tài khoản." }, { status: 400 });
  }

  if (newPassword.length < 6) {
    return NextResponse.json(
      { error: "Mật khẩu mới phải có tối thiểu 6 ký tự." },
      { status: 400 }
    );
  }

  const db = getDb();
  const targetUser = db
    .prepare("SELECT id, name, role FROM users WHERE id = ?")
    .get(targetId) as { id: number; name: string; role: string } | undefined;

  if (!targetUser) {
    return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
  }

  if (targetUser.role === "admin") {
    return NextResponse.json(
      { error: "Chỉ có thể cập nhật mật khẩu cho tài khoản giáo viên và học sinh." },
      { status: 403 }
    );
  }

  const passwordHash = bcrypt.hashSync(newPassword, 10);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, targetUser.id);

  const roleLabel = targetUser.role === "teacher" ? "giáo viên" : "học sinh";
  return NextResponse.json({
    ok: true,
    message: `Đã cập nhật mật khẩu mới cho ${roleLabel} ${targetUser.name}.`,
  });
}

export async function DELETE(request: Request) {
  const currentUser = await getCurrentUser();
  if (!currentUser || currentUser.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const url = new URL(request.url);
  const targetId = Number(url.searchParams.get("id"));
  if (!targetId || targetId === currentUser.id) {
    return NextResponse.json({ error: "Không thể xóa tài khoản quản trị đang đăng nhập." }, { status: 400 });
  }

  const db = getDb();
  db.prepare("DELETE FROM users WHERE id = ? AND role != 'admin'").run(targetId);
  return NextResponse.json({ ok: true });
}

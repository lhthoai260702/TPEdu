import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { createSession } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const username = String(body.username || body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    // Public registration only creates student accounts
    const role = "student" as const;

    if (!name || !username || password.length < 6) {
      return NextResponse.json(
        { error: "Vui lòng nhập họ tên, tên đăng nhập và mật khẩu tối thiểu 6 ký tự." },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db.prepare("SELECT id FROM users WHERE LOWER(email) = ?").get(username);
    if (existing) {
      return NextResponse.json(
        { error: "Tên đăng nhập này đã tồn tại." },
        { status: 409 }
      );
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const res = db
      .prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)")
      .run(name, username, passwordHash, role);

    const userId = Number(res.lastInsertRowid);
    await createSession(userId);

    return NextResponse.json(
      { user: { id: userId, name, email: username, role } },
      { status: 201 }
    );
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json({ error: "Lỗi hệ thống khi đăng ký." }, { status: 500 });
  }
}

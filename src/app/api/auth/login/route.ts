import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { parseTeacherPermissions } from "@/lib/teacher-permissions";
import { checkRateLimit, getClientIp, resetRateLimit } from "@/lib/rate-limit";

const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = await checkRateLimit(`login:ip:${ip}`, 30, LOGIN_WINDOW_MS);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau ít phút." },
        {
          status: 429,
          headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json();
    const username = String(body.username || body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!username || !password) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu." },
        { status: 400 }
      );
    }

    const accountKey = `login:acct:${ip}:${username}`;
    const userKey = `login:user:${username}`;
    const [acctLimit, userLimit] = await Promise.all([
      checkRateLimit(accountKey, 10, LOGIN_WINDOW_MS),
      checkRateLimit(userKey, 20, LOGIN_WINDOW_MS),
    ]);
    if (!acctLimit.allowed || !userLimit.allowed) {
      const retryAfter = Math.max(acctLimit.retryAfterSeconds, userLimit.retryAfterSeconds);
      return NextResponse.json(
        { error: "Tài khoản tạm thời bị giới hạn đăng nhập. Vui lòng thử lại sau." },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfter) },
        }
      );
    }

    const db = await getDb();
    const user = await db.get<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
      role: "admin" | "teacher" | "student";
      permissions_json: string | null;
    }>(
      "SELECT id, name, email, password_hash, role, permissions_json FROM users WHERE LOWER(email) = ?",
      username
    );

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return NextResponse.json(
        { error: "Tên đăng nhập hoặc mật khẩu không chính xác." },
        { status: 401 }
      );
    }

    await Promise.all([resetRateLimit(accountKey), resetRateLimit(userKey)]);
    await createSession(user.id, request);

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: parseTeacherPermissions(user.permissions_json, user.role),
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Lỗi hệ thống khi đăng nhập." }, { status: 500 });
  }
}

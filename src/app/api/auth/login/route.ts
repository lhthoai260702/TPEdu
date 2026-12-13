import { NextResponse } from "next/server";
import {
  hashPassword,
  needsPasswordRehash,
  verifyPassword,
} from "@/lib/password-hash";
import { getDb } from "@/lib/db";
import { createSession, type UserRole } from "@/lib/auth";
import { parseTeacherPermissions } from "@/lib/teacher-permissions";
import {
  getClientIp,
  getRateLimitStatus,
  recordRateLimitFailure,
  resetRateLimit,
} from "@/lib/rate-limit";

const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_IP_FAILURES = 60; // Friendly for shared school Wi-Fi / computer labs while still blocking brute-force
const MAX_ACCOUNT_IP_FAILURES = 5;

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipFailKey = `login:fail:ip:${ip}`;
    const ipLimit = await getRateLimitStatus(ipFailKey, MAX_IP_FAILURES);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Quá nhiều lần đăng nhập thất bại từ thiết bị này. Vui lòng thử lại sau ít phút." },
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

    const accountFailKey = `login:fail:acct:${ip}:${username}`;
    const acctLimit = await getRateLimitStatus(accountFailKey, MAX_ACCOUNT_IP_FAILURES);
    if (!acctLimit.allowed) {
      return NextResponse.json(
        { error: "Quá nhiều lần nhập sai cho tài khoản này. Vui lòng thử lại sau ít phút." },
        {
          status: 429,
          headers: { "Retry-After": String(acctLimit.retryAfterSeconds) },
        }
      );
    }

    const db = await getDb();
    const user = await db.get<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
      role: UserRole;
      permissions_json: string | null;
    }>(
      "SELECT id, name, email, password_hash, role, permissions_json FROM users WHERE email = ?",
      username
    );

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      await Promise.all([
        recordRateLimitFailure(ipFailKey, LOGIN_WINDOW_MS),
        recordRateLimitFailure(accountFailKey, LOGIN_WINDOW_MS),
      ]);
      return NextResponse.json(
        { error: "Tên đăng nhập hoặc mật khẩu không chính xác." },
        { status: 401 }
      );
    }

    // Transparently upgrade legacy bcrypt hashes to native Web Crypto PBKDF2
    if (needsPasswordRehash(user.password_hash)) {
      try {
        const upgradedHash = await hashPassword(password);
        await db.run("UPDATE users SET password_hash = ? WHERE id = ?", upgradedHash, user.id);
      } catch {
        // non-fatal; user can still log in
      }
    }

    // Only reset the per-account/IP counter on success; keep the IP-wide failure counter
    // so an attacker cannot clear IP failures by logging into their own account.
    await resetRateLimit(accountFailKey);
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

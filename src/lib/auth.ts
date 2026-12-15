import { cookies } from "next/headers";
import crypto from "crypto";
import { getDb } from "./db";
import {
  parseTeacherPermissions,
  type TeacherPermissions,
} from "./teacher-permissions";

export const SESSION_COOKIE = "azota_lite_session";

export type UserRole = "superadmin" | "admin" | "teacher" | "student";

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "superadmin";
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  permissions: TeacherPermissions;
}

const SESSION_CACHE_TTL_MS = 5_000;
const sessionCache = new Map<string, { user: AuthUser; cachedAt: number }>();

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const cached = sessionCache.get(token);
  if (cached && Date.now() - cached.cachedAt < SESSION_CACHE_TTL_MS) {
    return cached.user;
  }

  const db = await getDb();
  const row = await db.get<{
    id: number;
    name: string;
    email: string;
    role: UserRole;
    permissions_json: string | null;
  }>(
    `SELECT u.id, u.name, u.email, u.role, u.permissions_json
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > datetime('now')`,
    token
  );

  if (row) {
    const authUser: AuthUser = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      permissions: parseTeacherPermissions(row.permissions_json, row.role),
    };
    sessionCache.set(token, { user: authUser, cachedAt: Date.now() });
    if (sessionCache.size > 200) {
      const oldestKey = sessionCache.keys().next().value;
      if (oldestKey) sessionCache.delete(oldestKey);
    }
    return authUser;
  }

  sessionCache.delete(token);
  return null;
}

function shouldUseSecureCookie(request?: Request): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  if (request) {
    const cfVisitor = request.headers.get("cf-visitor");
    if (cfVisitor && cfVisitor.includes('"https"')) return true;
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (proto === "https") return true;
    try {
      if (new URL(request.url).protocol === "https:") return true;
    } catch {
      // ignore invalid URL
    }
  }
  return false;
}

export async function createSession(userId: number, request?: Request): Promise<string> {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);

  // Clean up expired sessions opportunistically (~2% of logins) to avoid write spikes when a class logs in together
  if (Math.random() < 0.02) {
    await db.run("DELETE FROM sessions WHERE expires_at <= datetime('now')");
  }

  await db.run(
    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
    token,
    userId,
    expiresAt
  );

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: shouldUseSecureCookie(request),
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });

  return token;
}

export function clearUserSessionCache(userId: number): void {
  for (const [k, v] of sessionCache.entries()) {
    if (v.user.id === userId) sessionCache.delete(k);
  }
}

export async function invalidateUserSessions(
  userId: number,
  exceptCurrent = false
): Promise<void> {
  clearUserSessionCache(userId);
  const db = await getDb();
  if (exceptCurrent) {
    const cookieStore = await cookies();
    const currentToken = cookieStore.get(SESSION_COOKIE)?.value;
    if (currentToken) {
      await db.run(
        "DELETE FROM sessions WHERE user_id = ? AND token != ?",
        userId,
        currentToken
      );
      return;
    }
  }
  await db.run("DELETE FROM sessions WHERE user_id = ?", userId);
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    sessionCache.delete(token);
    const db = await getDb();
    await db.run("DELETE FROM sessions WHERE token = ?", token);
  }
  cookieStore.delete(SESSION_COOKIE);
}

export function generateCode(prefix = "", length = 6): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = prefix;
  for (let i = 0; i < length; i++) {
    result += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return result;
}

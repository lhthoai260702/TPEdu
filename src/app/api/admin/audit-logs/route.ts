import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit-log";

export interface AuditLogRow {
  id: number;
  actor_id: number | null;
  actor_name: string;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  entity_title: string;
  summary: string;
  details_json: string;
  created_at: string;
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "superadmin") {
    return NextResponse.json(
      { error: "Chỉ SuperAdmin mới có quyền xem nhật ký hoạt động." },
      { status: 403 }
    );
  }

  const url = new URL(request.url);
  const q = String(url.searchParams.get("q") || "").trim().toLowerCase();
  const actorId = Number(url.searchParams.get("actor_id") || 0);
  const entityType = String(url.searchParams.get("entity_type") || "").trim();
  const action = String(url.searchParams.get("action") || "").trim();
  const from = String(url.searchParams.get("from") || "").trim();
  const to = String(url.searchParams.get("to") || "").trim();
  const page = Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1)));
  const limit = Math.min(100, Math.max(10, Math.floor(Number(url.searchParams.get("limit") || 50))));
  const offset = (page - 1) * limit;

  const db = await getDb();

  const conditions: string[] = ["1=1"];
  const params: (string | number)[] = [];

  if (actorId > 0) {
    conditions.push("actor_id = ?");
    params.push(actorId);
  }
  if (entityType) {
    conditions.push("entity_type = ?");
    params.push(entityType);
  }
  if (action) {
    conditions.push("action = ?");
    params.push(action);
  }
  if (from) {
    conditions.push("date(created_at) >= date(?)");
    params.push(from);
  }
  if (to) {
    conditions.push("date(created_at) <= date(?)");
    params.push(to);
  }
  if (q) {
    conditions.push(
      "(LOWER(actor_name) LIKE ? OR LOWER(actor_email) LIKE ? OR LOWER(entity_title) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(action) LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  const whereSql = conditions.join(" AND ");

  const [countRow, logs, actors] = await Promise.all([
    db.get<{ total: number }>(
      `SELECT COUNT(*) as total FROM audit_logs WHERE ${whereSql}`,
      ...params
    ),
    db.all<AuditLogRow>(
      `SELECT id, actor_id, actor_name, actor_email, actor_role, action,
              entity_type, entity_id, entity_title, summary, details_json, created_at
       FROM audit_logs
       WHERE ${whereSql}
       ORDER BY id DESC
       LIMIT ? OFFSET ?`,
      ...params,
      limit,
      offset
    ),
    db.all<{ actor_id: number; actor_name: string; actor_role: string }>(
      `SELECT DISTINCT actor_id, actor_name, actor_role
       FROM audit_logs
       WHERE actor_id IS NOT NULL AND actor_name != ''
       ORDER BY actor_name ASC`
    ),
  ]);

  const total = Number(countRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return NextResponse.json({
    logs,
    total,
    page,
    limit,
    total_pages: totalPages,
    actors,
  });
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "superadmin") {
    return NextResponse.json(
      { error: "Chỉ SuperAdmin mới có quyền dọn nhật ký." },
      { status: 403 }
    );
  }

  const url = new URL(request.url);
  const olderThanDays = Number(url.searchParams.get("olderThanDays") || 0);
  const clearAll = url.searchParams.get("all") === "1";

  const db = await getDb();
  let deleted = 0;

  if (clearAll) {
    const res = await db.run("DELETE FROM audit_logs");
    deleted = res.changes;
    await recordAuditLog(db, {
      actor: user,
      action: "system.prune_logs",
      entityType: "system",
      entityTitle: "Toàn bộ nhật ký",
      summary: `Đã xóa toàn bộ ${deleted} bản ghi nhật ký cũ.`,
      details: { deleted, mode: "all" },
    });
  } else if (olderThanDays > 0) {
    const days = Math.max(1, Math.floor(olderThanDays));
    const res = await db.run(
      `DELETE FROM audit_logs WHERE datetime(created_at) < datetime('now', ?)`,
      `-${days} days`
    );
    deleted = res.changes;
    await recordAuditLog(db, {
      actor: user,
      action: "system.prune_logs",
      entityType: "system",
      entityTitle: `Nhật ký cũ hơn ${days} ngày`,
      summary: `Đã dọn ${deleted} bản ghi nhật ký cũ hơn ${days} ngày.`,
      details: { deleted, olderThanDays: days },
    });
  } else {
    return NextResponse.json(
      { error: "Vui lòng truyền olderThanDays hoặc all=1." },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, deleted });
}

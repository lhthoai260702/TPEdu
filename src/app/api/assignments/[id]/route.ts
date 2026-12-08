import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { getCurrentUser } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.assignments) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Bài tập về nhà." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const assignId = Number(id);
  const db = await getDb();

  const assignment = await db.get(
    `SELECT a.*, cl.name as classroom_name
     FROM assignments a
     LEFT JOIN classrooms cl ON cl.id = a.classroom_id
     WHERE a.id = ? AND a.teacher_id = ?`,
    assignId,
    user.id
  );

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập." }, { status: 404 });
  }

  const submissions = await db.all(
    "SELECT * FROM assignment_submissions WHERE assignment_id = ? ORDER BY id DESC",
    assignId
  );

  return NextResponse.json({ assignment, submissions });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.assignments) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Bài tập về nhà." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const db = await getDb();
  const existing = await db.get<{ id: number; title: string }>(
    "SELECT id, title FROM assignments WHERE id = ? AND teacher_id = ?",
    Number(id),
    user.id
  );
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy bài tập." }, { status: 404 });
  }
  await db.run(
    "DELETE FROM assignments WHERE id = ? AND teacher_id = ?",
    Number(id),
    user.id
  );
  await recordAuditLog(db, {
    actor: user,
    action: "assignment.delete",
    entityType: "assignment",
    entityId: existing.id,
    entityTitle: existing.title,
    summary: `Xóa bài tập "${existing.title}".`,
  });

  return NextResponse.json({ ok: true });
}

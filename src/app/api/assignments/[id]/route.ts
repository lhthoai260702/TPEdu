import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const assignId = Number(id);
  const db = getDb();

  const assignment = db
    .prepare(
      `SELECT a.*, cl.name as classroom_name
       FROM assignments a
       LEFT JOIN classrooms cl ON cl.id = a.classroom_id
       WHERE a.id = ? AND a.teacher_id = ?`
    )
    .get(assignId, user.id);

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập." }, { status: 404 });
  }

  const submissions = db
    .prepare("SELECT * FROM assignment_submissions WHERE assignment_id = ? ORDER BY id DESC")
    .all(assignId);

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

  const { id } = await context.params;
  const db = getDb();
  const res = db
    .prepare("DELETE FROM assignments WHERE id = ? AND teacher_id = ?")
    .run(Number(id), user.id);

  if (res.changes === 0) {
    return NextResponse.json({ error: "Không tìm thấy bài tập." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

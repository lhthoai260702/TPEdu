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
  const db = getDb();
  const classroom = db
    .prepare("SELECT * FROM classrooms WHERE id = ? AND teacher_id = ?")
    .get(Number(id), user.id);

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const students = db
    .prepare("SELECT * FROM students WHERE classroom_id = ? ORDER BY id ASC")
    .all(Number(id));

  return NextResponse.json({ classroom, students });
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
    .prepare("DELETE FROM classrooms WHERE id = ? AND teacher_id = ?")
    .run(Number(id), user.id);

  if (res.changes === 0) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

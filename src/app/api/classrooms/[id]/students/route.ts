import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = getDb();

  const classroom = db
    .prepare("SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?")
    .get(classroomId, user.id);

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const body = await request.json();
  const fullName = String(body.full_name || "").trim();
  const studentCode = String(body.student_code || "").trim();
  const email = String(body.email || "").trim();
  const phone = String(body.phone || "").trim();

  if (!fullName) {
    return NextResponse.json({ error: "Vui lòng nhập họ tên học sinh." }, { status: 400 });
  }

  const res = db
    .prepare(
      "INSERT INTO students (classroom_id, student_code, full_name, email, phone) VALUES (?, ?, ?, ?, ?)"
    )
    .run(classroomId, studentCode, fullName, email, phone);

  const student = db.prepare("SELECT * FROM students WHERE id = ?").get(Number(res.lastInsertRowid));
  return NextResponse.json({ student }, { status: 201 });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const studentId = Number(url.searchParams.get("studentId"));

  const db = getDb();
  const classroom = db
    .prepare("SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?")
    .get(Number(id), user.id);

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  db.prepare("DELETE FROM students WHERE id = ? AND classroom_id = ?").run(studentId, Number(id));
  return NextResponse.json({ ok: true });
}

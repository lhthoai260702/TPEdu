import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateCode, getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const classrooms = db
    .prepare(
      `SELECT cl.*,
              (SELECT COUNT(*) FROM students s WHERE s.classroom_id = cl.id) as student_count,
              (SELECT COUNT(*) FROM exams e WHERE e.classroom_id = cl.id) as exam_count,
              (SELECT COUNT(*) FROM assignments a WHERE a.classroom_id = cl.id) as assignment_count
       FROM classrooms cl
       WHERE cl.teacher_id = ?
       ORDER BY cl.id DESC`
    )
    .all(user.id);

  return NextResponse.json({ classrooms });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const name = String(body.name || "").trim();
  const grade = String(body.grade || "").trim();
  const academicYear = String(body.academic_year || "2026-2027").trim();

  if (!name) {
    return NextResponse.json({ error: "Tên lớp học không được để trống." }, { status: 400 });
  }

  const db = getDb();
  let joinCode = generateCode("", 6);
  while (db.prepare("SELECT id FROM classrooms WHERE join_code = ?").get(joinCode)) {
    joinCode = generateCode("", 6);
  }

  const res = db
    .prepare(
      "INSERT INTO classrooms (teacher_id, name, grade, academic_year, join_code) VALUES (?, ?, ?, ?, ?)"
    )
    .run(user.id, name, grade, academicYear, joinCode);

  const classroom = db
    .prepare("SELECT * FROM classrooms WHERE id = ?")
    .get(Number(res.lastInsertRowid));

  return NextResponse.json({ classroom }, { status: 201 });
}

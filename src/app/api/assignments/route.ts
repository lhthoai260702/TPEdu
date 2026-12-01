import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateCode, getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const assignments = db
    .prepare(
      `SELECT a.*,
              cl.name as classroom_name,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as graded_count
       FROM assignments a
       LEFT JOIN classrooms cl ON cl.id = a.classroom_id
       WHERE a.teacher_id = ?
       ORDER BY a.id DESC`
    )
    .all(user.id);

  return NextResponse.json({ assignments });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const classroomId = body.classroom_id ? Number(body.classroom_id) : null;
  const dueDate = String(body.due_date || "").trim();
  const maxScore = Math.max(1, Number(body.max_score || 10));

  if (!title) {
    return NextResponse.json({ error: "Vui lòng nhập tiêu đề bài tập." }, { status: 400 });
  }

  const db = getDb();
  let shareCode = generateCode("BT", 4);
  while (db.prepare("SELECT id FROM assignments WHERE share_code = ?").get(shareCode)) {
    shareCode = generateCode("BT", 4);
  }

  const res = db
    .prepare(
      `INSERT INTO assignments (teacher_id, classroom_id, title, description, due_date, share_code, max_score)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(user.id, classroomId, title, description, dueDate, shareCode, maxScore);

  const assignment = db
    .prepare("SELECT * FROM assignments WHERE id = ?")
    .get(Number(res.lastInsertRowid));

  return NextResponse.json({ assignment }, { status: 201 });
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateCode, getCurrentUser } from "@/lib/auth";

export async function GET() {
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

  const db = await getDb();
  const [assignments, classrooms] = await Promise.all([
    db.all(
      `SELECT a.*,
              cl.name as classroom_name,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as graded_count
       FROM assignments a
       LEFT JOIN classrooms cl ON cl.id = a.classroom_id
       WHERE a.teacher_id = ?
       ORDER BY a.id DESC`,
      user.id
    ),
    db.all(
      `SELECT id, name FROM classrooms WHERE teacher_id = ? ORDER BY LOWER(name) ASC`,
      user.id
    ),
  ]);

  return NextResponse.json({ assignments, classrooms });
}

export async function POST(request: Request) {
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

  const body = await request.json();
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const classroomId = body.classroom_id ? Number(body.classroom_id) : null;
  const dueDate = String(body.due_date || "").trim();
  const maxScore = Math.max(1, Number(body.max_score || 10));

  if (!title) {
    return NextResponse.json({ error: "Vui lòng nhập tiêu đề bài tập." }, { status: 400 });
  }

  const db = await getDb();
  let shareCode = generateCode("BT", 4);
  while (await db.get("SELECT id FROM assignments WHERE share_code = ?", shareCode)) {
    shareCode = generateCode("BT", 4);
  }

  const res = await db.run(
    `INSERT INTO assignments (teacher_id, classroom_id, title, description, due_date, share_code, max_score)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    user.id,
    classroomId,
    title,
    description,
    dueDate,
    shareCode,
    maxScore
  );

  const assignment = await db.get(
    "SELECT * FROM assignments WHERE id = ?",
    Number(res.lastInsertRowid)
  );

  return NextResponse.json({ assignment }, { status: 201 });
}

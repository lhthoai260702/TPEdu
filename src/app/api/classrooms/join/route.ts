import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập để tham gia lớp." }, { status: 401 });
  }

  const body = await request.json();
  const joinCode = String(body.join_code || "").trim().toUpperCase();
  if (!joinCode) {
    return NextResponse.json({ error: "Vui lòng nhập mã lớp." }, { status: 400 });
  }

  const db = getDb();
  const classroom = db
    .prepare("SELECT * FROM classrooms WHERE UPPER(join_code) = ?")
    .get(joinCode) as { id: number; name: string } | undefined;

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học với mã này." }, { status: 404 });
  }

  const existing = db
    .prepare("SELECT id FROM students WHERE classroom_id = ? AND (user_id = ? OR LOWER(email) = LOWER(?))")
    .get(classroom.id, user.id, user.email) as { id: number } | undefined;

  if (existing) {
    db.prepare("UPDATE students SET user_id = ? WHERE id = ?").run(user.id, existing.id);
    return NextResponse.json({ classroom, alreadyJoined: true });
  }

  const count = (
    db.prepare("SELECT COUNT(*) as c FROM students WHERE classroom_id = ?").get(classroom.id) as { c: number }
  ).c;

  db.prepare(
    "INSERT INTO students (classroom_id, user_id, student_code, full_name, email) VALUES (?, ?, ?, ?, ?)"
  ).run(classroom.id, user.id, `HS${String(count + 1).padStart(3, "0")}`, user.name, user.email);

  return NextResponse.json({ classroom, joined: true }, { status: 201 });
}

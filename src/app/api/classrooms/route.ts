import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateCode, getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.classes && !user.permissions.exams && !user.permissions.assignments) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const db = await getDb();
  const now = Date.now();
  await db.run(
    "UPDATE quiz_games SET status = 'finished' WHERE teacher_id = ? AND status = 'active' AND ends_at <= ?",
    user.id,
    now
  );

  const [rawClassrooms, activeQuizGames] = await Promise.all([
    db.all<{
      id: number;
      name: string;
      grade: string;
      academic_year: string;
      join_code: string;
      student_count: number;
      exam_count: number;
      assignment_count: number;
      active_quiz_code?: string | null;
      active_quiz_title?: string | null;
    }>(
      `SELECT cl.*,
              (SELECT COUNT(*) FROM students s WHERE s.classroom_id = cl.id) as student_count,
              (SELECT COUNT(DISTINCT e.id)
               FROM exams e
               LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
               WHERE e.teacher_id = cl.teacher_id
                 AND (e.classroom_id = cl.id OR ec.classroom_id = cl.id)
              ) as exam_count,
              (SELECT COUNT(*) FROM assignments a WHERE a.teacher_id = cl.teacher_id AND a.classroom_id = cl.id) as assignment_count,
              (SELECT g.code FROM quiz_games g WHERE g.classroom_id = cl.id AND g.status = 'active' ORDER BY g.id DESC LIMIT 1) as active_quiz_code,
              (SELECT g.title FROM quiz_games g WHERE g.classroom_id = cl.id AND g.status = 'active' ORDER BY g.id DESC LIMIT 1) as active_quiz_title
       FROM classrooms cl
       WHERE cl.teacher_id = ?
       ORDER BY cl.id DESC`,
      user.id
    ),
    db.all(
      `SELECT g.id, g.classroom_id, g.title, g.code, g.duration_minutes, g.ends_at,
              cl.name as classroom_name,
              (SELECT COUNT(*) FROM quiz_game_participants p WHERE p.game_id = g.id) as participant_count
       FROM quiz_games g
       JOIN classrooms cl ON cl.id = g.classroom_id
       WHERE g.teacher_id = ? AND g.status = 'active'
       ORDER BY g.id DESC`,
      user.id
    ),
  ]);

  const classrooms = await Promise.all(
    rawClassrooms.map(async (cl) => {
      const examStats = await db.get<{
        submission_count: number;
        avg_score: number | null;
      }>(
        `SELECT COUNT(*) as submission_count,
                ROUND(AVG(sub.score), 2) as avg_score
         FROM exam_submissions sub
         JOIN exams e ON e.id = sub.exam_id
         WHERE e.teacher_id = ?
           AND (
             LOWER(TRIM(COALESCE(sub.student_class, ''))) = LOWER(TRIM(?))
             OR sub.student_user_id IN (
               SELECT s.user_id FROM students s WHERE s.classroom_id = ? AND s.user_id IS NOT NULL
             )
           )`,
        user.id,
        cl.name,
        cl.id
      );

      return {
        ...cl,
        exam_submission_count: examStats?.submission_count ?? 0,
        avg_exam_score: examStats?.avg_score ?? null,
      };
    })
  );

  return NextResponse.json({ classrooms, activeQuizGames });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const name = String(body.name || "").trim();
  const grade = String(body.grade || "").trim();
  const academicYear = String(body.academic_year || "2026-2027").trim();

  if (!name) {
    return NextResponse.json({ error: "Tên lớp học không được để trống." }, { status: 400 });
  }

  const db = await getDb();
  let joinCode = generateCode("", 6);
  while (await db.get("SELECT id FROM classrooms WHERE join_code = ?", joinCode)) {
    joinCode = generateCode("", 6);
  }

  const res = await db.run(
    "INSERT INTO classrooms (teacher_id, name, grade, academic_year, join_code) VALUES (?, ?, ?, ?, ?)",
    user.id,
    name,
    grade,
    academicYear,
    joinCode
  );

  const classroom = await db.get(
    "SELECT * FROM classrooms WHERE id = ?",
    Number(res.lastInsertRowid)
  );

  return NextResponse.json({ classroom }, { status: 201 });
}

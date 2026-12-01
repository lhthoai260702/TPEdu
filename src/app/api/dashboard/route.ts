import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Chưa đăng nhập tài khoản giáo viên." }, { status: 401 });
  }

  const db = getDb();

  const classCount = (
    db.prepare("SELECT COUNT(*) as c FROM classrooms WHERE teacher_id = ?").get(user.id) as { c: number }
  ).c;

  const studentCount = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM students s
         JOIN classrooms cl ON cl.id = s.classroom_id
         WHERE cl.teacher_id = ?`
      )
      .get(user.id) as { c: number }
  ).c;

  const examCount = (
    db.prepare("SELECT COUNT(*) as c FROM exams WHERE teacher_id = ?").get(user.id) as { c: number }
  ).c;

  const assignmentCount = (
    db.prepare("SELECT COUNT(*) as c FROM assignments WHERE teacher_id = ?").get(user.id) as { c: number }
  ).c;

  const pendingGradingCount = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM assignment_submissions sub
         JOIN assignments a ON a.id = sub.assignment_id
         WHERE a.teacher_id = ? AND sub.status = 'submitted'`
      )
      .get(user.id) as { c: number }
  ).c;

  const recentExams = db
    .prepare(
      `SELECT e.id, e.title, e.share_code, e.duration_minutes, e.created_at,
              cl.name as classroom_name,
              (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) as question_count,
              (SELECT COUNT(*) FROM exam_submissions s WHERE s.exam_id = e.id) as submission_count
       FROM exams e
       LEFT JOIN classrooms cl ON cl.id = e.classroom_id
       WHERE e.teacher_id = ?
       ORDER BY e.id DESC
       LIMIT 4`
    )
    .all(user.id);

  const recentAssignments = db
    .prepare(
      `SELECT a.id, a.title, a.share_code, a.due_date, a.created_at,
              cl.name as classroom_name,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as graded_count
       FROM assignments a
       LEFT JOIN classrooms cl ON cl.id = a.classroom_id
       WHERE a.teacher_id = ?
       ORDER BY a.id DESC
       LIMIT 4`
    )
    .all(user.id);

  return NextResponse.json({
    stats: {
      classCount,
      studentCount,
      examCount,
      assignmentCount,
      pendingGradingCount,
    },
    recentExams,
    recentAssignments,
  });
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getTeacherAccessibleClassrooms } from "@/lib/classroom-access";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Chưa đăng nhập tài khoản giáo viên." }, { status: 401 });
  }

  const db = await getDb();

  const perms = user.permissions;
  const canClasses = Boolean(perms?.classes);
  const canExams = Boolean(perms?.exams);
  const canAssignments = Boolean(perms?.assignments);

  const accessibleClassrooms = canClasses
    ? await getTeacherAccessibleClassrooms(db, user.id)
    : [];
  const accessibleIds = accessibleClassrooms.map((c) => c.id);

  const [
    studentRow,
    examRow,
    assignmentRow,
    pendingGradingRow,
    recentExams,
    recentAssignments,
  ] = await Promise.all([
    canClasses && accessibleIds.length > 0
      ? db.get<{ c: number }>(
          `SELECT COUNT(*) as c FROM students WHERE classroom_id IN (${accessibleIds.map(() => "?").join(",")})`,
          ...accessibleIds
        )
      : Promise.resolve({ c: 0 }),
    canExams
      ? db.get<{ c: number }>("SELECT COUNT(*) as c FROM exams WHERE teacher_id = ?", user.id)
      : Promise.resolve({ c: 0 }),
    canAssignments
      ? db.get<{ c: number }>("SELECT COUNT(*) as c FROM assignments WHERE teacher_id = ?", user.id)
      : Promise.resolve({ c: 0 }),
    canAssignments
      ? db.get<{ c: number }>(
          `SELECT COUNT(*) as c FROM assignment_submissions sub
           JOIN assignments a ON a.id = sub.assignment_id
           WHERE a.teacher_id = ? AND sub.status = 'submitted'`,
          user.id
        )
      : Promise.resolve({ c: 0 }),
    canExams
      ? db.all(
          `SELECT e.id, e.title, e.share_code, e.duration_minutes, e.created_at, e.subject_name,
                  cl.name as classroom_name,
                  (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) as question_count,
                  (SELECT COUNT(*) FROM exam_submissions s WHERE s.exam_id = e.id) as submission_count
           FROM exams e
           LEFT JOIN classrooms cl ON cl.id = e.classroom_id
           WHERE e.teacher_id = ?
           ORDER BY e.id DESC
           LIMIT 4`,
          user.id
        )
      : Promise.resolve([]),
    canAssignments
      ? db.all(
          `SELECT a.id, a.title, a.share_code, a.due_date, a.created_at, a.subject_name,
                  cl.name as classroom_name,
                  (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
                  (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as graded_count
           FROM assignments a
           LEFT JOIN classrooms cl ON cl.id = a.classroom_id
           WHERE a.teacher_id = ?
           ORDER BY a.id DESC
           LIMIT 4`,
          user.id
        )
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    stats: {
      classCount: accessibleClassrooms.length,
      studentCount: studentRow?.c ?? 0,
      examCount: examRow?.c ?? 0,
      assignmentCount: assignmentRow?.c ?? 0,
      pendingGradingCount: pendingGradingRow?.c ?? 0,
    },
    recentExams,
    recentAssignments,
  });
}

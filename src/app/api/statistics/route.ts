import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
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

  const db = await getDb();

  const classrooms = await db.all<{
    id: number;
    name: string;
    grade: string;
    academic_year: string;
    join_code: string;
    student_count: number;
    exam_count: number;
    assignment_count: number;
  }>(
    `SELECT cl.id, cl.name, cl.grade, cl.academic_year, cl.join_code,
            (SELECT COUNT(*) FROM students s WHERE s.classroom_id = cl.id) as student_count,
            (SELECT COUNT(DISTINCT e.id)
             FROM exams e
             LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
             WHERE e.teacher_id = cl.teacher_id
               AND (e.classroom_id = cl.id OR ec.classroom_id = cl.id)
            ) as exam_count,
            (SELECT COUNT(*)
             FROM assignments a
             WHERE a.teacher_id = cl.teacher_id AND a.classroom_id = cl.id
            ) as assignment_count
     FROM classrooms cl
     WHERE cl.teacher_id = ?
     ORDER BY LOWER(cl.name) ASC`,
    user.id
  );

  const enriched = await Promise.all(
    classrooms.map(async (cl) => {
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

      const assignStats = await db.get<{
        submission_count: number;
        avg_score: number | null;
      }>(
        `SELECT COUNT(*) as submission_count,
                ROUND(AVG(CASE WHEN sub.status = 'graded' THEN sub.score END), 2) as avg_score
         FROM assignment_submissions sub
         JOIN assignments a ON a.id = sub.assignment_id
         WHERE a.teacher_id = ? AND a.classroom_id = ?`,
        user.id,
        cl.id
      );

      return {
        ...cl,
        exam_submission_count: examStats?.submission_count ?? 0,
        avg_exam_score: examStats?.avg_score ?? null,
        assignment_submission_count: assignStats?.submission_count ?? 0,
        avg_assignment_score: assignStats?.avg_score ?? null,
      };
    })
  );

  return NextResponse.json({ classrooms: enriched });
}

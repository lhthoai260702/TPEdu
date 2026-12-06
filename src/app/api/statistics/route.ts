import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  buildTeacherSubjectFilterSql,
  getTeacherAccessibleClassrooms,
} from "@/lib/classroom-access";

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

  const classrooms = (await getTeacherAccessibleClassrooms(db, user.id)).sort((a, b) =>
    a.name.localeCompare(b.name, "vi")
  );

  const enriched = await Promise.all(
    classrooms.map(async (cl) => {
      const examFilter = buildTeacherSubjectFilterSql(
        "e",
        cl.class_type,
        cl.assigned_subjects,
        user.id
      );
      const assignFilter = buildTeacherSubjectFilterSql(
        "a",
        cl.class_type,
        cl.assigned_subjects,
        user.id
      );

      const [studentCountRow, examCountRow, assignCountRow, examStats, assignStats] =
        await Promise.all([
          db.get<{ cnt: number }>(
            "SELECT COUNT(*) as cnt FROM students WHERE classroom_id = ?",
            cl.id
          ),
          db.get<{ cnt: number }>(
            `SELECT COUNT(DISTINCT e.id) as cnt
             FROM exams e
             LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
             WHERE (e.classroom_id = ? OR ec.classroom_id = ?)
               AND ${examFilter.clause}`,
            cl.id,
            cl.id,
            ...examFilter.params
          ),
          db.get<{ cnt: number }>(
            `SELECT COUNT(*) as cnt
             FROM assignments a
             WHERE a.classroom_id = ?
               AND ${assignFilter.clause}`,
            cl.id,
            ...assignFilter.params
          ),
          db.get<{ submission_count: number; avg_score: number | null }>(
            `SELECT COUNT(*) as submission_count,
                    ROUND(AVG(sub.score), 2) as avg_score
             FROM exam_submissions sub
             JOIN exams e ON e.id = sub.exam_id
             LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id AND ec.classroom_id = ?
             WHERE (e.classroom_id = ? OR ec.classroom_id IS NOT NULL)
               AND ${examFilter.clause}
               AND (
                 LOWER(TRIM(COALESCE(sub.student_class, ''))) = LOWER(TRIM(?))
                 OR sub.student_user_id IN (
                   SELECT s.user_id FROM students s WHERE s.classroom_id = ? AND s.user_id IS NOT NULL
                 )
               )`,
            cl.id,
            cl.id,
            ...examFilter.params,
            cl.name,
            cl.id
          ),
          db.get<{ submission_count: number; avg_score: number | null }>(
            `SELECT COUNT(*) as submission_count,
                    ROUND(AVG(CASE WHEN sub.status = 'graded' THEN sub.score END), 2) as avg_score
             FROM assignment_submissions sub
             JOIN assignments a ON a.id = sub.assignment_id
             WHERE a.classroom_id = ?
               AND ${assignFilter.clause}`,
            cl.id,
            ...assignFilter.params
          ),
        ]);

      return {
        id: cl.id,
        name: cl.name,
        grade: cl.grade,
        academic_year: cl.academic_year,
        join_code: cl.join_code,
        class_type: cl.class_type,
        assigned_subjects: cl.assigned_subjects,
        student_count: studentCountRow?.cnt ?? 0,
        exam_count: examCountRow?.cnt ?? 0,
        assignment_count: assignCountRow?.cnt ?? 0,
        exam_submission_count: examStats?.submission_count ?? 0,
        avg_exam_score: examStats?.avg_score ?? null,
        assignment_submission_count: assignStats?.submission_count ?? 0,
        avg_assignment_score: assignStats?.avg_score ?? null,
      };
    })
  );

  return NextResponse.json({ classrooms: enriched });
}

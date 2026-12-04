import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && user.role !== "superadmin")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const isSuperAdmin = user.role === "superadmin";
  if (!isSuperAdmin && !user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  const classroom = isSuperAdmin
    ? await db.get<{
        id: number;
        teacher_id: number;
        name: string;
        grade: string;
        academic_year: string;
        join_code: string;
        student_count: number;
      }>(
        `SELECT cl.id, cl.teacher_id, cl.name, cl.grade, cl.academic_year, cl.join_code,
                (SELECT COUNT(*) FROM students s WHERE s.classroom_id = cl.id) as student_count
         FROM classrooms cl
         WHERE cl.id = ?`,
        classroomId
      )
    : await db.get<{
        id: number;
        teacher_id: number;
        name: string;
        grade: string;
        academic_year: string;
        join_code: string;
        student_count: number;
      }>(
        `SELECT cl.id, cl.teacher_id, cl.name, cl.grade, cl.academic_year, cl.join_code,
                (SELECT COUNT(*) FROM students s WHERE s.classroom_id = cl.id) as student_count
         FROM classrooms cl
         WHERE cl.id = ? AND cl.teacher_id = ?`,
        classroomId,
        user.id
      );

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const ownerTeacherId = classroom.teacher_id;

  const rawExams = await db.all<{
    id: number;
    title: string;
    share_code: string;
    duration_minutes: number;
    max_attempts: number;
    shuffle_questions: number;
    question_count: number;
  }>(
    `SELECT DISTINCT e.id, e.title, e.share_code, e.duration_minutes, e.max_attempts, e.shuffle_questions,
            (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) as question_count
     FROM exams e
     LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
     WHERE e.teacher_id = ?
       AND (e.classroom_id = ? OR ec.classroom_id = ?)
     ORDER BY e.id DESC`,
    ownerTeacherId,
    classroomId,
    classroomId
  );

  const exams = await Promise.all(
    rawExams.map(async (e) => {
      const subs = await db.all<{
        student_user_id: number | null;
        student_name: string;
        score: number;
      }>(
        `SELECT student_user_id, student_name, score
         FROM exam_submissions
         WHERE exam_id = ?
           AND (
             LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))
             OR student_user_id IN (
               SELECT s.user_id FROM students s WHERE s.classroom_id = ? AND s.user_id IS NOT NULL
             )
           )`,
        e.id,
        classroom.name,
        classroomId
      );

      const studentKeys = new Set<string>();
      for (const s of subs) {
        studentKeys.add(
          s.student_user_id
            ? `u:${s.student_user_id}`
            : `n:${(s.student_name || "").trim().toLowerCase()}`
        );
      }

      const avgScore =
        subs.length > 0
          ? Math.round((subs.reduce((sum, s) => sum + s.score, 0) / subs.length) * 100) / 100
          : null;
      const maxScore = subs.length > 0 ? Math.max(...subs.map((s) => s.score)) : null;
      const minScore = subs.length > 0 ? Math.min(...subs.map((s) => s.score)) : null;

      return {
        ...e,
        submission_count: subs.length,
        unique_students: studentKeys.size,
        avg_score: avgScore,
        max_score: maxScore,
        min_score: minScore,
      };
    })
  );

  const assignments = await db.all(
    `SELECT a.id, a.title, a.share_code, a.due_date, a.max_score,
            (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
            (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as graded_count,
            (SELECT ROUND(AVG(s.score), 2) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as avg_score
     FROM assignments a
     WHERE a.teacher_id = ? AND a.classroom_id = ?
     ORDER BY a.id DESC`,
    ownerTeacherId,
    classroomId
  );

  return NextResponse.json({
    classroom,
    exams,
    assignments,
  });
}

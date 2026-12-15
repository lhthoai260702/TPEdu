import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import {
  buildTeacherSubjectFilterSql,
  getTeacherClassroomAccess,
} from "@/lib/classroom-access";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const isAdmin = isAdminRole(user.role);
  if (!isAdmin && !user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const url = new URL(request.url);
  const requestedSubject = url.searchParams.get("subject")?.trim() || null;
  const db = await getDb();

  let classroom: {
    id: number;
    teacher_id: number;
    name: string;
    grade: string;
    academic_year: string;
    join_code: string;
    class_type: string;
    student_count: number;
  } | null = null;

  let examFilter: { clause: string; params: (string | number)[] } = {
    clause: "1 = 1",
    params: [],
  };
  let assignFilter: { clause: string; params: (string | number)[] } = {
    clause: "1 = 1",
    params: [],
  };
  let visibleSubjects: Array<{ id: number; name: string }> = [];

  if (isAdmin) {
    const row = await db.get<{
      id: number;
      teacher_id: number;
      name: string;
      grade: string;
      academic_year: string;
      join_code: string;
      class_type: string;
      student_count: number;
    }>(
      `SELECT cl.id, cl.teacher_id, cl.name, cl.grade, cl.academic_year, cl.join_code,
              COALESCE(cl.class_type, 'regular') as class_type,
              (SELECT COUNT(*) FROM students s WHERE s.classroom_id = cl.id) as student_count
       FROM classrooms cl
       WHERE cl.id = ?`,
      classroomId
    );
    if (row) {
      classroom = row;
      visibleSubjects = await db.all<{ id: number; name: string }>(
        "SELECT id, name FROM classroom_subjects WHERE classroom_id = ? ORDER BY id ASC",
        classroomId
      );
      if (requestedSubject) {
        examFilter = {
          clause: "LOWER(TRIM(COALESCE(e.subject_name, ''))) = LOWER(TRIM(?))",
          params: [requestedSubject],
        };
        assignFilter = {
          clause: "LOWER(TRIM(COALESCE(a.subject_name, ''))) = LOWER(TRIM(?))",
          params: [requestedSubject],
        };
      }
    }
  } else {
    const access = await getTeacherClassroomAccess(db, classroomId, user.id);
    if (access) {
      const cntRow = await db.get<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM students WHERE classroom_id = ?",
        classroomId
      );
      classroom = {
        id: access.id,
        teacher_id: access.teacher_id,
        name: access.name,
        grade: access.grade,
        academic_year: access.academic_year,
        join_code: access.join_code,
        class_type: access.class_type,
        student_count: cntRow?.cnt ?? 0,
      };
      visibleSubjects = access.assigned_subjects.map((s) => ({ id: s.id, name: s.name }));
      examFilter = buildTeacherSubjectFilterSql(
        "e",
        access.class_type,
        access.assigned_subjects,
        user.id,
        requestedSubject
      );
      assignFilter = buildTeacherSubjectFilterSql(
        "a",
        access.class_type,
        access.assigned_subjects,
        user.id,
        requestedSubject
      );
    }
  }

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const rawExams = await db.all<{
    id: number;
    title: string;
    share_code: string;
    subject_name: string;
    duration_minutes: number;
    max_attempts: number;
    shuffle_questions: number;
    question_count: number;
  }>(
    `SELECT DISTINCT e.id, e.title, e.share_code, COALESCE(e.subject_name, '') as subject_name,
            e.duration_minutes, e.max_attempts, e.shuffle_questions,
            (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) as question_count
     FROM exams e
     LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
     WHERE (e.classroom_id = ? OR ec.classroom_id = ?)
       AND ${examFilter.clause}
     ORDER BY e.id DESC`,
    classroomId,
    classroomId,
    ...examFilter.params
  );

  const rawExamIds = rawExams.map((e) => e.id);
  const allExamSubs =
    rawExamIds.length > 0
      ? await db.all<{
          exam_id: number;
          student_user_id: number | null;
          student_name: string;
          score: number;
        }>(
          `SELECT exam_id, student_user_id, student_name, score
           FROM exam_submissions
           WHERE exam_id IN (${rawExamIds.map(() => "?").join(",")})
             AND (
               LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))
               OR student_user_id IN (
                 SELECT s.user_id FROM students s WHERE s.classroom_id = ? AND s.user_id IS NOT NULL
               )
             )`,
          ...rawExamIds,
          classroom!.name,
          classroomId
        )
      : [];

  const subsByExamId = new Map<
    number,
    Array<{ student_user_id: number | null; student_name: string; score: number }>
  >();
  for (const s of allExamSubs) {
    let arr = subsByExamId.get(s.exam_id);
    if (!arr) {
      arr = [];
      subsByExamId.set(s.exam_id, arr);
    }
    arr.push(s);
  }

  const exams = rawExams.map((e) => {
    const subs = subsByExamId.get(e.id) || [];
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
  });

  const assignments = await db.all(
    `SELECT a.id, a.title, a.share_code, COALESCE(a.subject_name, '') as subject_name,
            a.due_date, a.max_score,
            (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
            (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as graded_count,
            (SELECT ROUND(AVG(s.score), 2) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as avg_score
     FROM assignments a
     WHERE a.classroom_id = ?
       AND ${assignFilter.clause}
     ORDER BY a.id DESC`,
    classroomId,
    ...assignFilter.params
  );

  return NextResponse.json({
    classroom,
    subjects: visibleSubjects,
    exams,
    assignments,
  });
}

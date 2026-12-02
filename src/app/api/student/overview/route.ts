import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();

  const classrooms = db
    .prepare(
      `SELECT DISTINCT cl.id, cl.name, cl.grade, cl.academic_year, cl.join_code, u.name as teacher_name
       FROM students s
       JOIN classrooms cl ON cl.id = s.classroom_id
       JOIN users u ON u.id = cl.teacher_id
       WHERE s.user_id = ? OR LOWER(s.email) = LOWER(?)
       ORDER BY cl.id DESC`
    )
    .all(user.id, user.email) as Array<{ id: number }>;

  const classIds = classrooms.map((c) => c.id);

  const examHistoryRows = db
    .prepare(
      `SELECT sub.id, sub.exam_id, sub.student_name, sub.correct_count, sub.total_questions,
              sub.score, sub.duration_seconds, sub.submitted_at,
              e.title as exam_title, e.share_code, e.show_answers
       FROM exam_submissions sub
       JOIN exams e ON e.id = sub.exam_id
       WHERE sub.student_user_id = ? OR LOWER(sub.student_name) = LOWER(?)
       ORDER BY sub.id DESC`
    )
    .all(user.id, user.name) as Array<{
    id: number;
    exam_id: number;
    student_name: string;
    correct_count: number;
    total_questions: number;
    score: number;
    duration_seconds: number;
    submitted_at: string;
    exam_title: string;
    share_code: string;
    show_answers: number;
  }>;

  const submissionByExamId = new Map<
    number,
    { id: number; show_answers: boolean; score: number | null; count: number }
  >();
  for (const row of examHistoryRows) {
    const existing = submissionByExamId.get(row.exam_id);
    if (!existing) {
      submissionByExamId.set(row.exam_id, {
        id: row.id,
        show_answers: Boolean(row.show_answers),
        score: row.show_answers ? row.score : null,
        count: 1,
      });
    } else {
      existing.count += 1;
    }
  }

  const assignmentHistory = db
    .prepare(
      `SELECT sub.*, a.title as assignment_title, a.share_code, a.max_score
       FROM assignment_submissions sub
       JOIN assignments a ON a.id = sub.assignment_id
       WHERE sub.student_user_id = ? OR LOWER(sub.student_name) = LOWER(?)
       ORDER BY sub.id DESC`
    )
    .all(user.id, user.name) as Array<{
    id: number;
    assignment_id: number;
    status: "submitted" | "graded";
    score: number | null;
    max_score: number;
  }>;

  const submissionByAssignmentId = new Map<
    number,
    { status: "submitted" | "graded"; score: number | null }
  >();
  for (const row of assignmentHistory) {
    if (!submissionByAssignmentId.has(row.assignment_id)) {
      submissionByAssignmentId.set(row.assignment_id, {
        status: row.status,
        score: row.score,
      });
    }
  }

  let exams: unknown[] = [];
  let assignments: unknown[] = [];

  if (classIds.length > 0) {
    const placeholders = classIds.map(() => "?").join(",");
    const rawExams = db
      .prepare(
        `SELECT DISTINCT e.id, e.title, e.description, e.duration_minutes, e.share_code, e.show_answers, e.max_attempts,
                COALESCE(
                  (SELECT cl2.name
                   FROM exam_classrooms ec2
                   JOIN classrooms cl2 ON cl2.id = ec2.classroom_id
                   WHERE ec2.exam_id = e.id AND ec2.classroom_id IN (${placeholders})
                   LIMIT 1),
                  cl.name
                ) as classroom_name,
                (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) as question_count
         FROM exams e
         LEFT JOIN classrooms cl ON cl.id = e.classroom_id
         LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
         WHERE (e.classroom_id IN (${placeholders}) OR ec.classroom_id IN (${placeholders}))
           AND e.is_published = 1
         ORDER BY e.id DESC`
      )
      .all(...classIds, ...classIds, ...classIds) as Array<{
      id: number;
      title: string;
      description: string;
      duration_minutes: number;
      share_code: string;
      show_answers: number;
      max_attempts: number;
      classroom_name: string;
      question_count: number;
    }>;

    exams = rawExams.map((e) => {
      const sub = submissionByExamId.get(e.id);
      const attemptsUsed = sub?.count ?? 0;
      const maxAttempts = Number(e.max_attempts ?? 1);
      const isLocked = maxAttempts > 0 && attemptsUsed >= maxAttempts;
      const remainingAttempts =
        maxAttempts > 0 ? Math.max(0, maxAttempts - attemptsUsed) : null;
      return {
        ...e,
        show_answers: Boolean(e.show_answers),
        max_attempts: maxAttempts,
        attempts_used: attemptsUsed,
        remaining_attempts: remainingAttempts,
        is_locked: isLocked,
        completed: Boolean(sub),
        submission_id: sub?.id ?? null,
        score: sub?.score ?? null,
      };
    });

    const rawAssignments = db
      .prepare(
        `SELECT a.id, a.title, a.description, a.due_date, a.share_code, a.max_score, cl.name as classroom_name
         FROM assignments a
         LEFT JOIN classrooms cl ON cl.id = a.classroom_id
         WHERE a.classroom_id IN (${placeholders})
         ORDER BY a.id DESC`
      )
      .all(...classIds) as Array<{
      id: number;
      title: string;
      description: string;
      due_date: string;
      share_code: string;
      max_score: number;
      classroom_name: string;
    }>;

    assignments = rawAssignments.map((a) => {
      const sub = submissionByAssignmentId.get(a.id);
      return {
        ...a,
        completed: Boolean(sub),
        submission_status: sub?.status ?? null,
        score: sub?.score ?? null,
      };
    });
  }

  const examHistory = examHistoryRows.map((row) => ({
    id: row.id,
    exam_id: row.exam_id,
    exam_title: row.exam_title,
    share_code: row.share_code,
    total_questions: row.total_questions,
    submitted_at: row.submitted_at,
    show_answers: Boolean(row.show_answers),
    score: row.show_answers ? row.score : null,
    correct_count: row.show_answers ? row.correct_count : null,
  }));

  return NextResponse.json({
    classrooms,
    exams,
    assignments,
    examHistory,
    assignmentHistory,
  });
}

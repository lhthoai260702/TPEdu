import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canShowExamAnswers, canShowExamScore, parseDueDateMs, parseStartTimeMs } from "@/lib/utils";
import { finalizeExpiredAttemptsForUser } from "@/lib/exam-attempt-finalize";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  await finalizeExpiredAttemptsForUser(db, user.id);

  const [classrooms, examHistoryRows, assignmentHistory] = await Promise.all([
    db.all<{ id: number }>(
      `SELECT DISTINCT cl.id, cl.name, cl.grade, cl.academic_year, cl.join_code, u.name as teacher_name
       FROM students s
       JOIN classrooms cl ON cl.id = s.classroom_id
       JOIN users u ON u.id = cl.teacher_id
       WHERE s.user_id = ? OR (s.user_id IS NULL AND LOWER(s.email) = LOWER(?))
       ORDER BY cl.id DESC`,
      user.id,
      user.email
    ),
    db.all<{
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
      due_date: string;
    }>(
      `SELECT sub.id, sub.exam_id, sub.student_name, sub.correct_count, sub.total_questions,
              sub.score, sub.duration_seconds, sub.submitted_at,
              e.title as exam_title, e.share_code, e.show_answers, e.due_date
       FROM exam_submissions sub
       JOIN exams e ON e.id = sub.exam_id
       WHERE sub.student_user_id = ?
       ORDER BY sub.id DESC`,
      user.id
    ),
    db.all<{
      id: number;
      assignment_id: number;
      status: "submitted" | "graded";
      score: number | null;
      max_score: number;
    }>(
      `SELECT sub.*, a.title as assignment_title, a.share_code, a.max_score
       FROM assignment_submissions sub
       JOIN assignments a ON a.id = sub.assignment_id
       WHERE sub.student_user_id = ?
       ORDER BY sub.id DESC`,
      user.id
    ),
  ]);

  const classIds = classrooms.map((c) => c.id);

  const submissionByExamId = new Map<
    number,
    { id: number; show_score: boolean; show_answers: boolean; score: number | null; count: number }
  >();
  for (const row of examHistoryRows) {
    const existing = submissionByExamId.get(row.exam_id);
    if (!existing) {
      const showScore = canShowExamScore(row.show_answers);
      submissionByExamId.set(row.exam_id, {
        id: row.id,
        show_score: showScore,
        show_answers: canShowExamAnswers(row.show_answers, row.due_date),
        score: showScore ? row.score : null,
        count: 1,
      });
    } else {
      existing.count += 1;
    }
  }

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
  let quizGames: unknown[] = [];

  if (classIds.length > 0) {
    const placeholders = classIds.map(() => "?").join(",");
    const nowMs = Date.now();

    const [rawExams, rawAssignments, rawGames] = await Promise.all([
      db.all<{
        id: number;
        title: string;
        description: string;
        duration_minutes: number;
        share_code: string;
        show_answers: number;
        max_attempts: number;
        start_time: string;
        due_date: string;
        classroom_name: string;
        question_count: number;
      }>(
        `SELECT DISTINCT e.id, e.title, e.description, e.duration_minutes, e.share_code, e.show_answers, e.max_attempts, e.start_time, e.due_date,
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
         ORDER BY e.id DESC`,
        ...classIds,
        ...classIds,
        ...classIds
      ),
      db.all<{
        id: number;
        title: string;
        description: string;
        due_date: string;
        share_code: string;
        max_score: number;
        classroom_name: string;
      }>(
        `SELECT a.id, a.title, a.description, a.due_date, a.share_code, a.max_score, cl.name as classroom_name
         FROM assignments a
         LEFT JOIN classrooms cl ON cl.id = a.classroom_id
         WHERE a.classroom_id IN (${placeholders})
         ORDER BY a.id DESC`,
        ...classIds
      ),
      (async () => {
        const rows = await db.all<{
          id: number;
          title: string;
          code: string;
          status: string;
          control_mode?: string;
          duration_minutes: number;
          ends_at: number;
          classroom_name: string;
          question_count: number;
          answered_count: number | null;
          correct_count: number | null;
          speed_score: number | null;
          grade_score: number | null;
          finished_at: number | null;
        }>(
          `SELECT g.id, g.title, g.code, g.status, COALESCE(g.control_mode, 'auto') as control_mode, g.duration_minutes, g.ends_at,
                  cl.name as classroom_name,
                  (SELECT COUNT(*) FROM quiz_game_questions q WHERE q.game_id = g.id) as question_count,
                  p.answered_count, p.correct_count, p.speed_score, p.grade_score, p.finished_at
           FROM quiz_games g
           JOIN classrooms cl ON cl.id = g.classroom_id
           LEFT JOIN quiz_game_participants p ON p.game_id = g.id AND p.student_user_id = ?
           WHERE g.classroom_id IN (${placeholders}) AND COALESCE(g.is_published, 1) = 1
           ORDER BY CASE WHEN g.status = 'active' THEN 0 WHEN g.status = 'waiting' THEN 1 ELSE 2 END, g.id DESC
           LIMIT 10`,
          user.id,
          ...classIds
        );

        // Only write UPDATE when an active auto-timed game has actually expired (avoids 30+ useless writes on page load)
        const expiredGameIds = rows
          .filter((g) => g.status === "active" && g.control_mode !== "teacher" && g.ends_at <= nowMs)
          .map((g) => g.id);
        if (expiredGameIds.length > 0) {
          const expPlaceholders = expiredGameIds.map(() => "?").join(",");
          await db.run(
            `UPDATE quiz_games SET status = 'finished' WHERE id IN (${expPlaceholders}) AND status = 'active'`,
            ...expiredGameIds
          );
          for (const g of rows) {
            if (expiredGameIds.includes(g.id)) g.status = "finished";
          }
        }
        return rows;
      })(),
    ]);

    exams = rawExams.map((e) => {
      const sub = submissionByExamId.get(e.id);
      const attemptsUsed = sub?.count ?? 0;
      const maxAttempts = Number(e.max_attempts ?? 1);
      const isLocked = maxAttempts > 0 && attemptsUsed >= maxAttempts;
      const remainingAttempts =
        maxAttempts > 0 ? Math.max(0, maxAttempts - attemptsUsed) : null;
      const startTimeMs = parseStartTimeMs(e.start_time);
      const isNotStarted = startTimeMs !== null && nowMs < startTimeMs;
      const dueDateMs = parseDueDateMs(e.due_date);
      const isExpired = dueDateMs !== null && nowMs > dueDateMs;
      return {
        ...e,
        start_time: e.start_time || "",
        is_not_started: isNotStarted,
        due_date: e.due_date || "",
        is_expired: isExpired,
        show_score: canShowExamScore(e.show_answers),
        show_answers: canShowExamAnswers(e.show_answers, e.due_date, nowMs),
        max_attempts: maxAttempts,
        attempts_used: attemptsUsed,
        remaining_attempts: remainingAttempts,
        is_locked: isLocked,
        completed: Boolean(sub),
        submission_id: sub?.id ?? null,
        score: sub?.score ?? null,
      };
    });

    assignments = rawAssignments.map((a) => {
      const sub = submissionByAssignmentId.get(a.id);
      return {
        ...a,
        completed: Boolean(sub),
        submission_status: sub?.status ?? null,
        score: sub?.score ?? null,
      };
    });

    quizGames = rawGames.map((g) => ({
      ...g,
      remaining_ms: Math.max(0, g.ends_at - nowMs),
    }));
  }

  const examHistory = examHistoryRows.map((row) => {
    const showScore = canShowExamScore(row.show_answers);
    return {
      id: row.id,
      exam_id: row.exam_id,
      exam_title: row.exam_title,
      share_code: row.share_code,
      total_questions: row.total_questions,
      submitted_at: row.submitted_at,
      show_score: showScore,
      show_answers: canShowExamAnswers(row.show_answers, row.due_date),
      score: showScore ? row.score : null,
      correct_count: showScore ? row.correct_count : null,
    };
  });

  return NextResponse.json({
    classrooms,
    exams,
    assignments,
    quizGames,
    examHistory,
    assignmentHistory,
  });
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import { getTeacherClassroomAccess } from "@/lib/classroom-access";
import { finalizeExpiredAttemptsForExam } from "@/lib/exam-attempt-finalize";

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const isAdmin = isAdminRole(user.role);
  if (!isAdmin && !user.permissions.exams && !user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền xem thống kê đề thi." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const examId = Number(id);
  const url = new URL(request.url);
  const classroomIdParam = url.searchParams.get("classroomId");
  const classroomId = classroomIdParam ? Number(classroomIdParam) : null;

  const db = await getDb();
  if (Number.isInteger(examId) && examId > 0) {
    await finalizeExpiredAttemptsForExam(db, examId);
  }

  let classroom: { id: number; name: string } | null = null;
  let teacherAssignedSubjects: string[] = [];
  if (classroomId) {
    if (isAdmin) {
      const cl = await db.get<{ id: number; name: string }>(
        "SELECT id, name FROM classrooms WHERE id = ?",
        classroomId
      );
      if (cl) classroom = cl;
    } else {
      const access = await getTeacherClassroomAccess(db, classroomId, user.id);
      if (access) {
        classroom = { id: access.id, name: access.name };
        teacherAssignedSubjects = access.assigned_subjects.map((s) =>
          s.name.trim().toLowerCase()
        );
      }
    }
  }

  const examRow = await db.get<{
    id: number;
    teacher_id: number;
    classroom_id: number | null;
    subject_name: string;
    title: string;
    share_code: string;
    duration_minutes: number;
    assets_json: string;
  }>(
    `SELECT id, teacher_id, classroom_id, COALESCE(subject_name, '') as subject_name, title, share_code, duration_minutes, assets_json
     FROM exams
     WHERE id = ?`,
    examId
  );

  let isExamAssignedToClassroom = false;
  if (examRow && classroom) {
    if (examRow.classroom_id === classroom.id) {
      isExamAssignedToClassroom = true;
    } else {
      const link = await db.get<{ exam_id: number }>(
        "SELECT exam_id FROM exam_classrooms WHERE exam_id = ? AND classroom_id = ? LIMIT 1",
        examId,
        classroom.id
      );
      isExamAssignedToClassroom = Boolean(link);
    }
  }

  const canAccessExam =
    examRow &&
    (isAdmin ||
      examRow.teacher_id === user.id ||
      (classroom &&
        isExamAssignedToClassroom &&
        teacherAssignedSubjects.includes(examRow.subject_name.trim().toLowerCase())));

  if (!canAccessExam || !examRow) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const exam = examRow;

  const questions = await db.all<{
    id: number;
    order_index: number;
    part: string;
    question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
    content: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: string;
    points: number;
  }>(
    `SELECT id, order_index, part, question_type, content, option_a, option_b, option_c, option_d, correct_option, points
     FROM exam_questions
     WHERE exam_id = ?
     ORDER BY order_index ASC`,
    examId
  );

  const submissions = classroom
    ? await db.all<{
        id: number;
        student_user_id: number | null;
        student_name: string;
        score: number;
        answers_json: string;
        duration_seconds: number;
      }>(
        `SELECT id, student_user_id, student_name, score, answers_json, duration_seconds
         FROM exam_submissions
         WHERE exam_id = ?
           AND (
             LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))
             OR student_user_id IN (
               SELECT s.user_id FROM students s WHERE s.classroom_id = ? AND s.user_id IS NOT NULL
             )
           )
         ORDER BY id ASC`,
        examId,
        classroom.name,
        classroom.id
      )
    : await db.all<{
        id: number;
        student_user_id: number | null;
        student_name: string;
        score: number;
        answers_json: string;
        duration_seconds: number;
      }>(
        `SELECT id, student_user_id, student_name, score, answers_json, duration_seconds
         FROM exam_submissions
         WHERE exam_id = ?
         ORDER BY id ASC`,
        examId
      );

  // Assign chronological attempt_number per student
  const attemptCounter = new Map<string, number>();
  const enrichedSubmissions = submissions.map((s) => {
    const sKey = s.student_user_id
      ? `u:${s.student_user_id}`
      : `n:${(s.student_name || "").trim().toLowerCase()}`;
    const attemptNumber = (attemptCounter.get(sKey) ?? 0) + 1;
    attemptCounter.set(sKey, attemptNumber);

    let answersMap: Record<string, string> = {};
    try {
      const obj = JSON.parse(s.answers_json || "{}");
      if (obj && typeof obj === "object") answersMap = obj as Record<string, string>;
    } catch {
      answersMap = {};
    }

    return {
      ...s,
      attempt_number: attemptNumber,
      answersMap,
    };
  });

  const uniqueStudents = new Set(
    submissions.map((s) =>
      s.student_user_id
        ? `u:${s.student_user_id}`
        : `n:${(s.student_name || "").trim().toLowerCase()}`
    )
  ).size;

  const totalSubmissions = submissions.length;
  const avgScore =
    totalSubmissions > 0
      ? Math.round((submissions.reduce((sum, s) => sum + s.score, 0) / totalSubmissions) * 100) /
        100
      : null;
  const maxScore = totalSubmissions > 0 ? Math.max(...submissions.map((s) => s.score)) : null;
  const minScore = totalSubmissions > 0 ? Math.min(...submissions.map((s) => s.score)) : null;

  const scoreDistribution = {
    excellent: submissions.filter((s) => s.score >= 8).length,
    good: submissions.filter((s) => s.score >= 6.5 && s.score < 8).length,
    average: submissions.filter((s) => s.score >= 5 && s.score < 6.5).length,
    weak: submissions.filter((s) => s.score < 5).length,
  };

  const questionStats = questions.map((q) => {
    const qType = q.question_type || "multiple_choice";
    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;
    const optionCounts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };
    const wrongStudents: Array<{
      submission_id: number;
      student_name: string;
      attempt_number: number;
      selected: string;
      is_blank: boolean;
    }> = [];
    const correctStudents: Array<{
      submission_id: number;
      student_name: string;
      attempt_number: number;
      selected: string;
    }> = [];

    for (const sub of enrichedSubmissions) {
      const raw = String(sub.answersMap[String(q.id)] || "").trim();

      if (!raw || (qType === "true_false" && raw.replace(/,/g, "").trim() === "")) {
        blankCount++;
        wrongStudents.push({
          submission_id: sub.id,
          student_name: sub.student_name,
          attempt_number: sub.attempt_number,
          selected: "",
          is_blank: true,
        });
        continue;
      }

      if (qType === "multiple_choice") {
        const chosen = raw.toUpperCase();
        if (chosen in optionCounts) {
          optionCounts[chosen] += 1;
        }
        if (chosen === q.correct_option.trim().toUpperCase()) {
          correctCount++;
          correctStudents.push({
            submission_id: sub.id,
            student_name: sub.student_name,
            attempt_number: sub.attempt_number,
            selected: chosen,
          });
        } else {
          wrongCount++;
          wrongStudents.push({
            submission_id: sub.id,
            student_name: sub.student_name,
            attempt_number: sub.attempt_number,
            selected: chosen,
            is_blank: false,
          });
        }
      } else if (qType === "true_false") {
        const expected = q.correct_option.split(",").map((s) => s.trim().toUpperCase());
        const student = raw.split(",").map((s) => s.trim().toUpperCase());
        let matched = 0;
        for (let i = 0; i < 4; i++) {
          if (student[i] && expected[i] && student[i] === expected[i]) {
            matched++;
          }
        }
        if (matched === 4) {
          correctCount++;
          correctStudents.push({
            submission_id: sub.id,
            student_name: sub.student_name,
            attempt_number: sub.attempt_number,
            selected: raw,
          });
        } else {
          wrongCount++;
          wrongStudents.push({
            submission_id: sub.id,
            student_name: sub.student_name,
            attempt_number: sub.attempt_number,
            selected: raw,
            is_blank: false,
          });
        }
      } else if (qType === "short_answer") {
        if (normalizeShortAnswer(raw) === normalizeShortAnswer(q.correct_option)) {
          correctCount++;
          correctStudents.push({
            submission_id: sub.id,
            student_name: sub.student_name,
            attempt_number: sub.attempt_number,
            selected: raw,
          });
        } else {
          wrongCount++;
          wrongStudents.push({
            submission_id: sub.id,
            student_name: sub.student_name,
            attempt_number: sub.attempt_number,
            selected: raw,
            is_blank: false,
          });
        }
      }
    }

    const totalWrongOrBlank = wrongCount + blankCount;
    const correctRate =
      totalSubmissions > 0 ? Math.round((correctCount / totalSubmissions) * 1000) / 10 : 0;
    const wrongRate =
      totalSubmissions > 0 ? Math.round((totalWrongOrBlank / totalSubmissions) * 1000) / 10 : 0;

    return {
      id: q.id,
      order_index: q.order_index,
      part: q.part || "I",
      question_type: qType,
      content: q.content,
      correct_option: q.correct_option,
      correct_count: correctCount,
      wrong_count: wrongCount,
      blank_count: blankCount,
      total_attempts: totalSubmissions,
      correct_rate: correctRate,
      wrong_rate: wrongRate,
      option_counts: qType === "multiple_choice" ? optionCounts : null,
      wrong_students: wrongStudents,
      correct_students: correctStudents,
    };
  });

  const mostWrong =
    totalSubmissions > 0
      ? [...questionStats]
          .filter((q) => q.wrong_count + q.blank_count > 0)
          .sort(
            (a, b) =>
              b.wrong_rate - a.wrong_rate ||
              b.wrong_count + b.blank_count - (a.wrong_count + a.blank_count) ||
              a.order_index - b.order_index
          )
          .slice(0, 5)
      : [];

  const mostCorrect =
    totalSubmissions > 0
      ? [...questionStats]
          .filter((q) => q.correct_count > 0)
          .sort(
            (a, b) =>
              b.correct_rate - a.correct_rate ||
              b.correct_count - a.correct_count ||
              a.order_index - b.order_index
          )
          .slice(0, 5)
      : [];

  return NextResponse.json({
    exam,
    classroom,
    summary: {
      total_submissions: totalSubmissions,
      unique_students: uniqueStudents,
      question_count: questions.length,
      avg_score: avgScore,
      max_score: maxScore,
      min_score: minScore,
    },
    scoreDistribution,
    questions: questionStats,
    mostWrong,
    mostCorrect,
  });
}

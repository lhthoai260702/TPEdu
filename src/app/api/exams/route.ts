import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { generateCode, getCurrentUser } from "@/lib/auth";
import { normalizeExamResultMode, parseDueDateMs, parseStartTimeMs } from "@/lib/utils";
import { parseShuffleParts } from "@/lib/exam-shuffle";
import {
  getSchoolRegularClassrooms,
  getTeacherAccessibleClassrooms,
} from "@/lib/classroom-access";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.exams) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Đề thi Trắc nghiệm Online." },
      { status: 403 }
    );
  }

  const db = await getDb();
  const canCreateSchoolExam = Boolean(user.permissions.school_exams);
  const [rawExams, accessibleClassrooms, schoolClassrooms] = await Promise.all([
    db.all<
      Record<string, unknown> & {
        classroom_id: number | null;
        classroom_ids_csv: string | null;
      }
    >(
      `SELECT e.id, e.teacher_id, e.classroom_id, e.subject_id, e.subject_name, e.title, e.description,
              e.duration_minutes, e.share_code, e.is_published, e.show_answers,
              e.shuffle_questions, e.shuffle_parts_json, e.max_attempts, e.start_time, e.due_date, e.scope, e.target_grade, e.created_at,
              COALESCE(
                (SELECT GROUP_CONCAT(cl2.name, ', ')
                 FROM exam_classrooms ec
                 JOIN classrooms cl2 ON cl2.id = ec.classroom_id
                 WHERE ec.exam_id = e.id),
                cl.name
              ) as classroom_name,
              (SELECT GROUP_CONCAT(ec.classroom_id, ',')
               FROM exam_classrooms ec
               WHERE ec.exam_id = e.id) as classroom_ids_csv,
              (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) as question_count,
              (SELECT COUNT(*) FROM exam_submissions s WHERE s.exam_id = e.id) as submission_count,
              (SELECT ROUND(AVG(s.score), 2) FROM exam_submissions s WHERE s.exam_id = e.id) as avg_score
       FROM exams e
       LEFT JOIN classrooms cl ON cl.id = e.classroom_id
       WHERE e.teacher_id = ?
       ORDER BY e.id DESC`,
      user.id
    ),
    getTeacherAccessibleClassrooms(db, user.id),
    canCreateSchoolExam ? getSchoolRegularClassrooms(db) : Promise.resolve([]),
  ]);

  const classrooms = accessibleClassrooms
    .map((c) => ({
      id: c.id,
      name: c.name,
      grade: c.grade,
      academic_year: c.academic_year,
      class_type: c.class_type,
      assigned_subjects: c.assigned_subjects,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));

  const exams = rawExams.map((row) => {
    const idSet = new Set<number>();
    if (row.classroom_ids_csv) {
      for (const part of String(row.classroom_ids_csv).split(",")) {
        const n = Number(part.trim());
        if (!Number.isNaN(n) && n > 0) idSet.add(n);
      }
    }
    if (idSet.size === 0 && row.classroom_id) {
      idSet.add(Number(row.classroom_id));
    }
    const { classroom_ids_csv: _omit, ...rest } = row;
    void _omit;
    return {
      ...rest,
      classroom_ids: [...idSet],
    };
  });

  return NextResponse.json({
    exams,
    classrooms,
    can_create_school_exam: canCreateSchoolExam,
    school_classrooms: schoolClassrooms,
  });
}

interface QuestionInput {
  part?: string;
  question_type?: "multiple_choice" | "true_false" | "short_answer" | "essay";
  content: string;
  option_a?: string;
  option_b?: string;
  option_c?: string;
  option_d?: string;
  correct_option: string;
  explanation?: string;
  points?: number;
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.exams) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Đề thi Trắc nghiệm Online." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const rawClassroomIds: number[] = Array.isArray(body.classroom_ids)
    ? body.classroom_ids.map(Number).filter((n: number) => !Number.isNaN(n) && n > 0)
    : body.classroom_id
    ? [Number(body.classroom_id)].filter((n) => !Number.isNaN(n) && n > 0)
    : [];
  const classroomId = rawClassroomIds.length > 0 ? rawClassroomIds[0] : null;
  const durationMinutes = Math.max(1, Number(body.duration_minutes || 15));
  const isPublished =
    body.is_published === undefined ? 1 : body.is_published ? 1 : 0;
  const showAnswers = normalizeExamResultMode(body.show_answers);
  let shuffleQuestions = body.shuffle_questions === true ? 1 : 0;
  let shufflePartsJson = "";
  if (shuffleQuestions && body.shuffle_parts !== undefined) {
    const parsedParts = parseShuffleParts(body.shuffle_parts);
    if (parsedParts && parsedParts.length > 0) {
      shufflePartsJson = JSON.stringify(parsedParts);
    } else {
      shuffleQuestions = 0;
      shufflePartsJson = "";
    }
  }
  const rawMaxAttempts =
    body.max_attempts !== undefined && body.max_attempts !== null
      ? Number(body.max_attempts)
      : 1;
  const maxAttempts =
    Number.isFinite(rawMaxAttempts) && rawMaxAttempts >= 0 ? Math.floor(rawMaxAttempts) : 1;
  const startTime = String(body.start_time || "").trim();
  if (startTime && parseStartTimeMs(startTime) === null) {
    return NextResponse.json(
      { error: "Thời gian bắt đầu không đúng định dạng ngày giờ." },
      { status: 400 }
    );
  }
  const dueDate = String(body.due_date || "").trim();
  if (dueDate && parseDueDateMs(dueDate) === null) {
    return NextResponse.json(
      { error: "Hạn thực hiện không đúng định dạng ngày giờ." },
      { status: 400 }
    );
  }
  if (startTime && dueDate) {
    const sMs = parseStartTimeMs(startTime);
    const dMs = parseDueDateMs(dueDate);
    if (sMs !== null && dMs !== null && dMs <= sMs) {
      return NextResponse.json(
        { error: "Hạn kết thúc phải sau thời gian bắt đầu." },
        { status: 400 }
      );
    }
  }
  const rawMarkup = String(body.raw_markup || "");
  const assetsJson =
    typeof body.assets === "object" && body.assets !== null
      ? JSON.stringify(body.assets)
      : typeof body.assets_json === "string"
      ? body.assets_json
      : "{}";
  const questions: QuestionInput[] = Array.isArray(body.questions) ? body.questions : [];

  if (!title) {
    return NextResponse.json({ error: "Vui lòng nhập tiêu đề đề thi." }, { status: 400 });
  }
  if (questions.length === 0) {
    return NextResponse.json({ error: "Đề thi cần ít nhất 1 câu hỏi." }, { status: 400 });
  }

  const db = await getDb();
  const canCreateSchoolExam = Boolean(user.permissions.school_exams);
  const rawScope = String(body.scope || "class").trim();
  const scope: "class" | "grade" | "school" =
    rawScope === "grade" || rawScope === "school" ? rawScope : "class";
  const targetGrade = scope === "grade" ? String(body.target_grade || "").trim() : "";

  if (scope !== "class" && !canCreateSchoolExam) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền tạo đề thi cấp Khối / Toàn trường." },
      { status: 403 }
    );
  }

  const [accessible, schoolRegular] = await Promise.all([
    getTeacherAccessibleClassrooms(db, user.id),
    canCreateSchoolExam ? getSchoolRegularClassrooms(db) : Promise.resolve([]),
  ]);
  const accessibleById = new Map(accessible.map((c) => [c.id, c]));
  const schoolRegularById = new Map(schoolRegular.map((c) => [c.id, c]));

  // Verify teacher has access to every selected classroom & auto-resolve subject
  let resolvedSubjectName = String(body.subject_name || "").trim();
  let resolvedSubjectId: number | null = body.subject_id ? Number(body.subject_id) : null;

  for (const cid of rawClassroomIds) {
    const access = accessibleById.get(cid);
    const regularClass = canCreateSchoolExam ? schoolRegularById.get(cid) : undefined;
    if (!access && !regularClass) {
      return NextResponse.json(
        { error: "Bạn không được phân công giảng dạy một trong các lớp đã chọn." },
        { status: 403 }
      );
    }
    if (!resolvedSubjectName && access && access.class_type === "regular" && access.assigned_subjects.length > 0) {
      resolvedSubjectName = access.assigned_subjects[0].name;
      resolvedSubjectId = access.assigned_subjects[0].id;
    }
  }

  let shareCode = generateCode("DE", 4);
  while (await db.get("SELECT id FROM exams WHERE share_code = ?", shareCode)) {
    shareCode = generateCode("DE", 4);
  }

  const examId = await db.transaction(async (tx) => {
    const examRes = await tx.run(
      `INSERT INTO exams (teacher_id, classroom_id, subject_id, subject_name, title, description, duration_minutes, share_code, is_published, show_answers, shuffle_questions, shuffle_parts_json, max_attempts, start_time, due_date, scope, target_grade, raw_markup, assets_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      user.id,
      classroomId,
      resolvedSubjectId,
      resolvedSubjectName,
      title,
      description,
      durationMinutes,
      shareCode,
      isPublished,
      showAnswers,
      shuffleQuestions,
      shufflePartsJson,
      maxAttempts,
      startTime,
      dueDate,
      scope,
      targetGrade,
      rawMarkup,
      assetsJson
    );

    const createdExamId = Number(examRes.lastInsertRowid);

    if (rawClassroomIds.length > 0) {
      for (const cid of rawClassroomIds) {
        await tx.run(
          "INSERT OR IGNORE INTO exam_classrooms (exam_id, classroom_id) VALUES (?, ?)",
          createdExamId,
          cid
        );
      }
    }

    const defaultPoint = Number((10 / questions.length).toFixed(2));
    for (let idx = 0; idx < questions.length; idx++) {
      const q = questions[idx];
      const qType =
        q.question_type === "true_false" ||
        q.question_type === "short_answer" ||
        q.question_type === "essay"
          ? q.question_type
          : "multiple_choice";
      const part =
        q.part ||
        (qType === "true_false"
          ? "II"
          : qType === "short_answer"
          ? "III"
          : qType === "essay"
          ? "IV"
          : "I");
      await tx.run(
        `INSERT INTO exam_questions (exam_id, order_index, part, question_type, content, option_a, option_b, option_c, option_d, correct_option, explanation, points)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        createdExamId,
        idx + 1,
        part,
        qType,
        String(q.content || "").trim(),
        String(q.option_a || "").trim(),
        String(q.option_b || "").trim(),
        String(q.option_c || "").trim(),
        String(q.option_d || "").trim(),
        String(q.correct_option || "").trim(),
        String(q.explanation || "").trim(),
        q.points ? Number(q.points) : defaultPoint
      );
    }

    return createdExamId;
  });

  const exam = await db.get("SELECT * FROM exams WHERE id = ?", examId);
  await recordAuditLog(db, {
    actor: user,
    action: "exam.create",
    entityType: "exam",
    entityId: examId,
    entityTitle: title,
    summary: `Tạo đề thi "${title}" (${questions.length} câu, ${durationMinutes} phút).`,
    details: { question_count: questions.length, duration_minutes: durationMinutes },
  });
  return NextResponse.json({ exam }, { status: 201 });
}

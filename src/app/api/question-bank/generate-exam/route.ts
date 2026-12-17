import { NextResponse } from "next/server";
import { getDb, type BatchStatement } from "@/lib/db/db";
import { recordAuditLog } from "@/lib/db/audit-log";
import { generateCode } from "@/lib/auth/auth";
import {
  getSchoolRegularClassrooms,
  getTeacherAccessibleClassrooms,
} from "@/lib/classroom/classroom-access";
import {
  getQuestionBankActor,
  isValidBankSubject,
  type QuestionBankQuestionRow,
} from "@/lib/exam/question-bank-access";
import {
  namespaceQuestionAssets,
  parseQuestionAssetsJson,
} from "@/lib/exam/question-bank-assets";
import { parseShuffleParts } from "@/lib/exam/exam-shuffle";
import {
  normalizeExamResultMode,
  parseDueDateMs,
  parseStartTimeMs,
} from "@/lib/shared/utils";

interface HydratedBankQuestionRow extends QuestionBankQuestionRow {
  folder_subject_name: string;
  folder_teacher_id: number;
}

interface ParsedGenerateItem {
  bank_question_id: number;
  points: number;
}

export async function POST(request: Request) {
  const actor = await getQuestionBankActor("write");
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }
  const user = actor.user;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu đề thi không hợp lệ." }, { status: 400 });
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "Dữ liệu đề thi không hợp lệ." }, { status: 400 });
  }
  const body = raw as Record<string, unknown>;

  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const subjectName = String(body.subject_name || "").trim();

  if (!title) {
    return NextResponse.json({ error: "Vui lòng nhập tiêu đề đề thi." }, { status: 400 });
  }
  if (title.length > 250) {
    return NextResponse.json(
      { error: "Tiêu đề đề thi tối đa 250 ký tự." },
      { status: 400 }
    );
  }
  if (!subjectName || !isValidBankSubject(subjectName)) {
    return NextResponse.json(
      { error: "Vui lòng chọn 1 môn học hợp lệ." },
      { status: 400 }
    );
  }

  // Validate items & reject duplicates (INV-3)
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json(
      { error: "Đề thi cần ít nhất 1 câu hỏi từ kho đề." },
      { status: 400 }
    );
  }
  if (body.items.length > 200) {
    return NextResponse.json(
      { error: "Mỗi đề thi hỗ trợ tối đa 200 câu hỏi." },
      { status: 400 }
    );
  }

  const parsedItems: ParsedGenerateItem[] = [];
  const seenQuestionIds = new Set<number>();

  for (const rawItem of body.items) {
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
      return NextResponse.json(
        { error: "Danh sách câu hỏi không hợp lệ." },
        { status: 400 }
      );
    }
    const rec = rawItem as Record<string, unknown>;
    const qId = Number(rec.bank_question_id);
    if (!Number.isInteger(qId) || qId <= 0) {
      return NextResponse.json(
        { error: "Mã câu hỏi kho đề (bank_question_id) không hợp lệ." },
        { status: 400 }
      );
    }
    if (seenQuestionIds.has(qId)) {
      return NextResponse.json(
        {
          error:
            "Danh sách câu hỏi bị trùng lặp. Mỗi câu hỏi trong kho chỉ được xuất hiện tối đa 1 lần trong một đề thi.",
        },
        { status: 400 }
      );
    }
    seenQuestionIds.add(qId);

    const pts = Number(rec.points);
    if (!Number.isFinite(pts) || pts <= 0 || pts > 100) {
      return NextResponse.json(
        { error: "Điểm số của mỗi câu hỏi phải lớn hơn 0 và không vượt quá 100." },
        { status: 400 }
      );
    }
    parsedItems.push({
      bank_question_id: qId,
      points: Math.round(pts * 100) / 100,
    });
  }

  // Parse classroom IDs
  const rawClassroomIds: number[] = Array.isArray(body.classroom_ids)
    ? [
        ...new Set(
          body.classroom_ids
            .map((v) => Number(v))
            .filter((n) => Number.isInteger(n) && n > 0)
        ),
      ]
    : [];
  if (rawClassroomIds.length > 50) {
    return NextResponse.json(
      { error: "Tối đa 50 lớp học cho một đề thi." },
      { status: 400 }
    );
  }
  const classroomId = rawClassroomIds.length > 0 ? rawClassroomIds[0] : null;

  // Exam config fields (aligned with POST /api/exams)
  const rawDuration = Number(body.duration_minutes ?? 45);
  const durationMinutes =
    Number.isFinite(rawDuration) && rawDuration >= 1
      ? Math.min(300, Math.floor(rawDuration))
      : 45;
  const isPublished =
    body.is_published === undefined ? 1 : body.is_published ? 1 : 0;
  const showAnswers = normalizeExamResultMode(body.show_answers);

  let shuffleQuestions = body.shuffle_questions === true ? 1 : 0;
  let shufflePartsJson = "";
  if (shuffleQuestions && body.shuffle_parts !== undefined) {
    const rawShuffleParts =
      typeof body.shuffle_parts === "string" || Array.isArray(body.shuffle_parts)
        ? (body.shuffle_parts as string | string[])
        : null;
    const parsedParts = parseShuffleParts(rawShuffleParts);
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
    Number.isFinite(rawMaxAttempts) && rawMaxAttempts >= 0
      ? Math.floor(rawMaxAttempts)
      : 1;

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

  const db = await getDb();

  // Classroom & scope ACL check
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

  for (const cid of rawClassroomIds) {
    const access = accessibleById.get(cid);
    const regularClass = canCreateSchoolExam ? schoolRegularById.get(cid) : undefined;
    if (!access && !regularClass) {
      return NextResponse.json(
        { error: "Bạn không được phân công giảng dạy một trong các lớp đã chọn." },
        { status: 403 }
      );
    }
  }

  // Server-side hydration of bank questions + ownership & Subject checks (AD-4, INV-1, INV-4)
  const questionIds = parsedItems.map((item) => item.bank_question_id);
  const placeholders = questionIds.map(() => "?").join(", ");
  const hydratedRows = await db.all<HydratedBankQuestionRow>(
    `SELECT q.id, q.folder_id, q.teacher_id, q.part, q.question_type,
            q.context_group_key, q.context_order,
            q.content, q.option_a, q.option_b, q.option_c, q.option_d,
            q.correct_option, q.explanation, q.points, q.assets_json,
            q.created_at, q.updated_at,
            f.subject_name AS folder_subject_name,
            f.teacher_id AS folder_teacher_id
     FROM question_bank_questions q
     JOIN question_bank_folders f ON f.id = q.folder_id
     WHERE q.id IN (${placeholders})`,
    ...questionIds
  );

  if (hydratedRows.length !== questionIds.length) {
    return NextResponse.json(
      { error: "Một hoặc nhiều câu hỏi đã chọn không còn tồn tại trong kho đề." },
      { status: 404 }
    );
  }

  const rowById = new Map<number, HydratedBankQuestionRow>();
  const usedFolderIds = new Set<number>();
  const ctxGroupStats = new Map<
    string,
    { folderId: number; ctxKey: string; submittedCount: number; minQuestionId: number }
  >();

  for (const row of hydratedRows) {
    if (row.teacher_id !== user.id || row.folder_teacher_id !== user.id) {
      return NextResponse.json(
        { error: "Bạn không có quyền sử dụng câu hỏi của giáo viên khác." },
        { status: 403 }
      );
    }
    if (row.folder_subject_name !== subjectName) {
      return NextResponse.json(
        {
          error: `Câu hỏi #${row.id} thuộc môn ${row.folder_subject_name}, không khớp với môn ${subjectName}.`,
        },
        { status: 400 }
      );
    }
    rowById.set(row.id, row);
    usedFolderIds.add(row.folder_id);

    const trimmedCtxKey = (row.context_group_key || "").trim();
    if (trimmedCtxKey) {
      const compositeKey = `${row.folder_id}::${trimmedCtxKey}`;
      const existing = ctxGroupStats.get(compositeKey);
      if (existing) {
        existing.submittedCount += 1;
        if (row.id < existing.minQuestionId) {
          existing.minQuestionId = row.id;
        }
      } else {
        ctxGroupStats.set(compositeKey, {
          folderId: row.folder_id,
          ctxKey: trimmedCtxKey,
          submittedCount: 1,
          minQuestionId: row.id,
        });
      }
    }
  }

  // Enforce INV-5: every submitted [[CTX]] group must include all sibling questions in that group
  if (ctxGroupStats.size > 0) {
    const groupEntries = [...ctxGroupStats.values()];
    const pairClauses = groupEntries
      .map(() => "(folder_id = ? AND context_group_key = ?)")
      .join(" OR ");
    const pairArgs: Array<number | string> = [user.id];
    for (const g of groupEntries) {
      pairArgs.push(g.folderId, g.ctxKey);
    }
    const dbGroupCounts = await db.all<{
      folder_id: number;
      context_group_key: string;
      total: number;
    }>(
      `SELECT folder_id, context_group_key, COUNT(*) AS total
       FROM question_bank_questions
       WHERE teacher_id = ? AND (${pairClauses})
       GROUP BY folder_id, context_group_key`,
      ...pairArgs
    );

    const dbCountByKey = new Map<string, number>();
    for (const row of dbGroupCounts) {
      dbCountByKey.set(
        `${row.folder_id}::${(row.context_group_key || "").trim()}`,
        Number(row.total || 0)
      );
    }

    for (const [compositeKey, stat] of ctxGroupStats.entries()) {
      const expectedTotal = dbCountByKey.get(compositeKey) ?? 0;
      if (expectedTotal !== stat.submittedCount) {
        return NextResponse.json(
          {
            error:
              "Một nhóm câu hỏi ngữ cảnh chung ([[CTX]]) chưa đầy đủ. Vui lòng giữ nguyên toàn bộ nhóm câu hỏi liên kết.",
          },
          { status: 400 }
        );
      }
    }
  }

  // Namespace assets into exams.assets_json (AD-1, INV-2, INV-5):
  // - Questions sharing a non-empty (folder_id, context_group_key) share `qb_ctx_<minId>_`
  //   so embedded [img:$...$] / [!m:$...$] inside [[CTX]] passages stay byte-for-byte identical.
  // - Standalone questions use `qb_<questionId>_`.
  const mergedAssets: Record<string, unknown> = {};
  const snapshotQuestions: Array<{
    part: "I" | "II" | "III" | "IV";
    question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
    content: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: string;
    explanation: string;
    points: number;
  }> = [];

  for (const item of parsedItems) {
    const row = rowById.get(item.bank_question_id)!;
    const parsedAssets = parseQuestionAssetsJson(row.assets_json);
    const trimmedCtxKey = (row.context_group_key || "").trim();
    const groupStat = trimmedCtxKey
      ? ctxGroupStats.get(`${row.folder_id}::${trimmedCtxKey}`)
      : undefined;
    const assetPrefix = groupStat
      ? `qb_ctx_${groupStat.minQuestionId}_`
      : `qb_${row.id}_`;

    const { question: namespaced, assets: nsAssets } = namespaceQuestionAssets(
      {
        content: row.content,
        option_a: row.option_a,
        option_b: row.option_b,
        option_c: row.option_c,
        option_d: row.option_d,
        correct_option: row.correct_option,
        explanation: row.explanation,
      },
      parsedAssets,
      assetPrefix
    );

    for (const [key, val] of Object.entries(nsAssets)) {
      mergedAssets[key] = val;
    }

    snapshotQuestions.push({
      part: row.part,
      question_type: row.question_type,
      content: String(namespaced.content || "").trim(),
      option_a: String(namespaced.option_a || "").trim(),
      option_b: String(namespaced.option_b || "").trim(),
      option_c: String(namespaced.option_c || "").trim(),
      option_d: String(namespaced.option_d || "").trim(),
      correct_option: String(namespaced.correct_option || "").trim(),
      explanation: String(namespaced.explanation || "").trim(),
      points: item.points,
    });
  }

  const assetsJson = JSON.stringify(mergedAssets);
  if (assetsJson.length > 3_000_000) {
    return NextResponse.json(
      { error: "Tổng dung lượng ảnh/công thức nhúng của đề thi vượt quá giới hạn (3MB)." },
      { status: 413 }
    );
  }

  let shareCode = generateCode("DE", 4);
  for (let tries = 0; tries < 10; tries++) {
    const exists = await db.get("SELECT id FROM exams WHERE share_code = ?", shareCode);
    if (!exists) break;
    shareCode = generateCode("DE", 4);
  }

  const writeStatements: BatchStatement[] = [
    {
      sql: `INSERT INTO exams (teacher_id, classroom_id, subject_id, subject_name, title, description, duration_minutes, share_code, is_published, show_answers, shuffle_questions, shuffle_parts_json, max_attempts, start_time, due_date, scope, target_grade, raw_markup, assets_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        user.id,
        classroomId,
        null,
        subjectName,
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
        "",
        assetsJson,
      ],
    },
  ];

  for (const cid of rawClassroomIds) {
    writeStatements.push({
      sql: "INSERT OR IGNORE INTO exam_classrooms (exam_id, classroom_id) VALUES ((SELECT id FROM exams WHERE share_code = ?), ?)",
      args: [shareCode, cid],
    });
  }

  for (let idx = 0; idx < snapshotQuestions.length; idx++) {
    const q = snapshotQuestions[idx];
    writeStatements.push({
      sql: `INSERT INTO exam_questions (exam_id, order_index, part, question_type, content, option_a, option_b, option_c, option_d, correct_option, explanation, points)
            VALUES ((SELECT id FROM exams WHERE share_code = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        shareCode,
        idx + 1,
        q.part,
        q.question_type,
        q.content,
        q.option_a,
        q.option_b,
        q.option_c,
        q.option_d,
        q.correct_option,
        q.explanation,
        q.points,
      ],
    });
  }

  const WRITE_BATCH_SIZE = 200;
  let examId = 0;
  try {
    for (let i = 0; i < writeStatements.length; i += WRITE_BATCH_SIZE) {
      const results = await db.batch(
        writeStatements.slice(i, i + WRITE_BATCH_SIZE),
        "write"
      );
      if (i === 0) {
        examId = Number(results[0].lastInsertRowid);
      }
    }
  } catch (err) {
    if (examId > 0) {
      try {
        await db.run("DELETE FROM exams WHERE id = ?", examId);
      } catch {
        // ignore cleanup failure
      }
    }
    try {
      await recordAuditLog(db, {
        actor: user,
        action: "question_bank.generate_exam",
        entityType: "question_bank",
        entityId: examId || null,
        entityTitle: title,
        summary: `Tạo đề thi "${title}" từ Kho đề môn ${subjectName} thất bại.`,
        details: {
          exam_id: examId || null,
          teacher_id: user.id,
          subject: subjectName,
          folder_count: usedFolderIds.size,
          total_questions: snapshotQuestions.length,
          status: "failed",
        },
      });
    } catch {
      // non-blocking audit log
    }
    throw err;
  }

  try {
    await recordAuditLog(db, {
      actor: user,
      action: "question_bank.generate_exam",
      entityType: "question_bank",
      entityId: examId,
      entityTitle: title,
      summary: `Tạo đề thi "${title}" từ Kho đề môn ${subjectName} (${snapshotQuestions.length} câu hỏi từ ${usedFolderIds.size} thư mục).`,
      details: {
        exam_id: examId,
        teacher_id: user.id,
        subject: subjectName,
        folder_count: usedFolderIds.size,
        total_questions: snapshotQuestions.length,
        status: "success",
      },
    });
  } catch {
    // non-blocking audit log (REQ-25 seam contract)
  }

  return NextResponse.json(
    {
      exam: {
        id: examId,
        share_code: shareCode,
        title,
        subject_name: subjectName,
        total_questions: snapshotQuestions.length,
      },
    },
    { status: 201 }
  );
}

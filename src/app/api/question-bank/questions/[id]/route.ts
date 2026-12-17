import { NextResponse } from "next/server";
import { getDb, type DbClient } from "@/lib/db/db";
import { splitQuestionContext } from "@/lib/exam/azota-markup";
import {
  assertQuestionOwner,
  getQuestionBankActor,
  type QuestionBankQuestionRow,
} from "@/lib/exam/question-bank-access";
import {
  parseQuestionAssetsJson,
  sliceQuestionAssets,
} from "@/lib/exam/question-bank-assets";

const VALID_PARTS = new Set(["I", "II", "III", "IV"]);
const VALID_TYPES = new Set(["multiple_choice", "true_false", "short_answer", "essay"]);

function parseQuestionId(rawId: string): number | null {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return id;
}

async function clearSingletonContextGroup(
  db: DbClient,
  folderId: number,
  contextGroupKey: string
): Promise<void> {
  if (!contextGroupKey) return;
  const countRow = await db.get<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt
     FROM question_bank_questions
     WHERE folder_id = ? AND context_group_key = ?`,
    folderId,
    contextGroupKey
  );
  if (Number(countRow?.cnt || 0) <= 1) {
    await db.run(
      `UPDATE question_bank_questions
       SET context_group_key = '', context_order = 0, updated_at = datetime('now')
       WHERE folder_id = ? AND context_group_key = ?`,
      folderId,
      contextGroupKey
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getQuestionBankActor("write");
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  const { id: rawId } = await context.params;
  const questionId = parseQuestionId(rawId);
  if (!questionId) {
    return NextResponse.json({ error: "ID câu hỏi không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();
  const access = await assertQuestionOwner(db, questionId, actor.user);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu cập nhật không hợp lệ." }, { status: 400 });
  }
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return NextResponse.json({ error: "Dữ liệu cập nhật không hợp lệ." }, { status: 400 });
  }
  const body = rawBody as Record<string, unknown>;
  const existing = access.question;

  const nextContent =
    body.content !== undefined ? String(body.content || "").trim() : existing.content;
  if (!nextContent) {
    return NextResponse.json(
      { error: "Nội dung câu hỏi không được để trống." },
      { status: 400 }
    );
  }

  let nextPart = existing.part;
  if (body.part !== undefined) {
    const candidate = String(body.part || "").trim().toUpperCase();
    if (!VALID_PARTS.has(candidate)) {
      return NextResponse.json(
        { error: "Phần câu hỏi không hợp lệ (chỉ chấp nhận I, II, III, IV)." },
        { status: 400 }
      );
    }
    nextPart = candidate as QuestionBankQuestionRow["part"];
  }

  let nextType = existing.question_type;
  if (body.question_type !== undefined) {
    const candidate = String(body.question_type || "").trim();
    if (!VALID_TYPES.has(candidate)) {
      return NextResponse.json(
        { error: "Loại câu hỏi không hợp lệ." },
        { status: 400 }
      );
    }
    nextType = candidate as QuestionBankQuestionRow["question_type"];
  }

  let nextPoints = existing.points;
  if (body.points !== undefined) {
    const rawPts = body.points;
    if (
      rawPts === null ||
      typeof rawPts === "boolean" ||
      (typeof rawPts === "string" && rawPts.trim() === "")
    ) {
      return NextResponse.json(
        { error: "Điểm số phải là số không âm hợp lệ." },
        { status: 400 }
      );
    }
    const num = Number(rawPts);
    if (!Number.isFinite(num) || num < 0) {
      return NextResponse.json(
        { error: "Điểm số phải là số không âm hợp lệ." },
        { status: 400 }
      );
    }
    nextPoints = Math.round(num * 100) / 100;
  }

  const nextOptionA =
    body.option_a !== undefined ? String(body.option_a || "").trim() : existing.option_a;
  const nextOptionB =
    body.option_b !== undefined ? String(body.option_b || "").trim() : existing.option_b;
  const nextOptionC =
    body.option_c !== undefined ? String(body.option_c || "").trim() : existing.option_c;
  const nextOptionD =
    body.option_d !== undefined ? String(body.option_d || "").trim() : existing.option_d;
  const nextCorrectOption =
    body.correct_option !== undefined
      ? String(body.correct_option || "").trim()
      : existing.correct_option;
  const nextExplanation =
    body.explanation !== undefined
      ? String(body.explanation || "").trim()
      : existing.explanation;

  const shouldDetachContext =
    Boolean(existing.context_group_key) &&
    (nextPart !== existing.part || !splitQuestionContext(nextContent).context);
  const nextContextGroupKey = shouldDetachContext ? "" : existing.context_group_key;
  const nextContextOrder = shouldDetachContext ? 0 : existing.context_order;

  // Prune existing assets_json to still-referenced keys so attached images/formulas are preserved
  const existingAssets = parseQuestionAssetsJson(existing.assets_json);
  const prunedAssets = sliceQuestionAssets(
    {
      content: nextContent,
      option_a: nextOptionA,
      option_b: nextOptionB,
      option_c: nextOptionC,
      option_d: nextOptionD,
      correct_option: nextCorrectOption,
      explanation: nextExplanation,
    },
    existingAssets
  );
  const nextAssetsJson =
    Object.keys(prunedAssets).length > 0 ? JSON.stringify(prunedAssets) : "{}";

  await db.batch(
    [
      {
        sql: `UPDATE question_bank_questions
              SET part = ?,
                  question_type = ?,
                  context_group_key = ?,
                  context_order = ?,
                  content = ?,
                  option_a = ?,
                  option_b = ?,
                  option_c = ?,
                  option_d = ?,
                  correct_option = ?,
                  explanation = ?,
                  points = ?,
                  assets_json = ?,
                  updated_at = datetime('now')
              WHERE id = ? AND teacher_id = ?`,
        args: [
          nextPart,
          nextType,
          nextContextGroupKey,
          nextContextOrder,
          nextContent,
          nextOptionA,
          nextOptionB,
          nextOptionC,
          nextOptionD,
          nextCorrectOption,
          nextExplanation,
          nextPoints,
          nextAssetsJson,
          questionId,
          actor.user.id,
        ],
      },
      {
        sql: `UPDATE question_bank_folders
              SET updated_at = datetime('now')
              WHERE id = ? AND teacher_id = ?`,
        args: [existing.folder_id, actor.user.id],
      },
    ],
    "write"
  );

  if (shouldDetachContext) {
    await clearSingletonContextGroup(db, existing.folder_id, existing.context_group_key);
  }

  const updated = await db.get<QuestionBankQuestionRow>(
    `SELECT id, folder_id, teacher_id, part, question_type, context_group_key, context_order,
            content, option_a, option_b, option_c, option_d, correct_option, explanation,
            points, assets_json, created_at, updated_at
     FROM question_bank_questions
     WHERE id = ?`,
    questionId
  );

  return NextResponse.json({
    question: updated
      ? {
          ...updated,
          assets: prunedAssets,
        }
      : null,
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getQuestionBankActor("write");
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  const { id: rawId } = await context.params;
  const questionId = parseQuestionId(rawId);
  if (!questionId) {
    return NextResponse.json({ error: "ID câu hỏi không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();
  const access = await assertQuestionOwner(db, questionId, actor.user);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  await db.batch(
    [
      {
        sql: `DELETE FROM question_bank_questions WHERE id = ? AND teacher_id = ?`,
        args: [questionId, actor.user.id],
      },
      {
        sql: `UPDATE question_bank_folders
              SET updated_at = datetime('now')
              WHERE id = ? AND teacher_id = ?`,
        args: [access.question.folder_id, actor.user.id],
      },
    ],
    "write"
  );

  if (access.question.context_group_key) {
    await clearSingletonContextGroup(
      db,
      access.question.folder_id,
      access.question.context_group_key
    );
  }

  return NextResponse.json({
    success: true,
    deleted_question_id: questionId,
    folder_id: access.question.folder_id,
  });
}

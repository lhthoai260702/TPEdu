import { NextResponse } from "next/server";
import { getDb, type BatchStatement } from "@/lib/db/db";
import { recordAuditLog } from "@/lib/db/audit-log";
import { groupQuestionsByContext, type QuestionType } from "@/lib/exam/azota-markup";
import { assertFolderOwner, getQuestionBankActor } from "@/lib/exam/question-bank-access";
import { sliceQuestionAssets } from "@/lib/exam/question-bank-assets";

type BankPart = "I" | "II" | "III" | "IV";

interface RawImportQuestion {
  part?: unknown;
  question_type?: unknown;
  content?: unknown;
  option_a?: unknown;
  option_b?: unknown;
  option_c?: unknown;
  option_d?: unknown;
  correct_option?: unknown;
  explanation?: unknown;
  points?: unknown;
}

interface NormalizedImportQuestion {
  part: BankPart;
  question_type: QuestionType;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
}

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_IMPORT_QUESTIONS = 500;
const WRITE_BATCH_SIZE = 200;

function parseFolderId(rawId: string): number | null {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return id;
}

function normalizeQuestionType(raw: unknown): QuestionType {
  if (raw === "true_false" || raw === "short_answer" || raw === "essay") {
    return raw;
  }
  return "multiple_choice";
}

function normalizePart(raw: unknown, qType: QuestionType): BankPart {
  const upper = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (upper === "I" || upper === "II" || upper === "III" || upper === "IV") {
    return upper;
  }
  if (qType === "true_false") return "II";
  if (qType === "short_answer") return "III";
  if (qType === "essay") return "IV";
  return "I";
}

function normalizePoints(raw: unknown): number {
  if (raw === undefined || raw === null || raw === "") return 1.0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 1.0;
  return Math.round(n * 100) / 100;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Nội dung nhập kho đề quá lớn (tối đa 8MB). Vui lòng chia nhỏ hoặc nén ảnh nhúng." },
      { status: 413 }
    );
  }

  const actor = await getQuestionBankActor("write");
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  const { id: rawId } = await context.params;
  const folderId = parseFolderId(rawId);
  if (!folderId) {
    return NextResponse.json({ error: "ID thư mục không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();
  const access = await assertFolderOwner(db, folderId, actor.user);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const logImportOutcome = async (status: "success" | "failed", questionCount: number, reason?: string) => {
    await recordAuditLog(db, {
      actor: actor.user,
      action: "question_bank.import",
      entityType: "question_bank",
      entityId: folderId,
      entityTitle: access.folder.name,
      summary:
        status === "success"
          ? `Nhập ${questionCount} câu hỏi vào thư mục kho đề "${access.folder.name}" (${access.folder.subject_name}).`
          : `Nhập câu hỏi vào thư mục kho đề "${access.folder.name}" thất bại${reason ? `: ${reason}` : "."}`,
      details: {
        teacher_id: actor.user.id,
        folder_id: folderId,
        question_count: questionCount,
        status,
      },
    });
  };

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    await logImportOutcome("failed", 0, "Không thể đọc dữ liệu yêu cầu");
    return NextResponse.json(
      { error: "Dữ liệu nhập câu hỏi không hợp lệ." },
      { status: 400 }
    );
  }

  if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Nội dung nhập kho đề quá lớn (tối đa 8MB). Vui lòng chia nhỏ hoặc nén ảnh nhúng." },
      { status: 413 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    await logImportOutcome("failed", 0, "Dữ liệu JSON không hợp lệ");
    return NextResponse.json(
      { error: "Dữ liệu nhập câu hỏi không hợp lệ." },
      { status: 400 }
    );
  }

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    await logImportOutcome("failed", 0, "Định dạng dữ liệu không hợp lệ");
    return NextResponse.json(
      { error: "Dữ liệu nhập câu hỏi không hợp lệ." },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;
  const rawQuestions: RawImportQuestion[] = Array.isArray(body.questions)
    ? (body.questions as RawImportQuestion[])
    : [];
  const allAssets: Record<string, unknown> =
    body.assets && typeof body.assets === "object" && !Array.isArray(body.assets)
      ? (body.assets as Record<string, unknown>)
      : {};

  const validQuestions: NormalizedImportQuestion[] = [];
  for (const item of rawQuestions) {
    if (!item || typeof item !== "object") continue;
    const content = String(item.content || "").trim();
    if (!content) continue;

    const qType = normalizeQuestionType(item.question_type);
    const part = normalizePart(item.part, qType);

    validQuestions.push({
      part,
      question_type: qType,
      content,
      option_a: String(item.option_a || "").trim(),
      option_b: String(item.option_b || "").trim(),
      option_c: String(item.option_c || "").trim(),
      option_d: String(item.option_d || "").trim(),
      correct_option: String(item.correct_option || "").trim(),
      explanation: String(item.explanation || "").trim(),
      points: normalizePoints(item.points),
    });
  }

  if (validQuestions.length === 0) {
    await logImportOutcome("failed", 0, "Không có câu hỏi hợp lệ");
    return NextResponse.json(
      {
        error:
          "Không nhận diện được câu hỏi hợp lệ nào để nhập vào kho đề. Vui lòng kiểm tra lại định dạng tệp Word hoặc nội dung markup.",
      },
      { status: 400 }
    );
  }

  if (validQuestions.length > MAX_IMPORT_QUESTIONS) {
    await logImportOutcome("failed", 0, `Vượt quá giới hạn ${MAX_IMPORT_QUESTIONS} câu mỗi lần nhập`);
    return NextResponse.json(
      {
        error: `Mỗi lần nhập hỗ trợ tối đa ${MAX_IMPORT_QUESTIONS} câu hỏi. Vui lòng chia nhỏ tệp.`,
      },
      { status: 400 }
    );
  }

  // Group consecutive questions sharing identical non-empty [[CTX]] in the same Part
  const groups = groupQuestionsByContext(validQuestions);
  const batchStamp = Date.now();
  const batchRand = Math.random().toString(36).slice(2, 8);

  const insertStatements: BatchStatement[] = [];
  const partCounts = { part1: 0, part2: 0, part3: 0, part4: 0 };

  groups.forEach((group, groupIdx) => {
    const isSharedGroup = Boolean(group.context && group.items.length > 1);
    const contextGroupKey = isSharedGroup
      ? `ctx_${batchStamp}_${batchRand}_${groupIdx}`
      : "";

    group.items.forEach(({ item }, orderInGroup) => {
      if (item.part === "I") partCounts.part1 += 1;
      else if (item.part === "II") partCounts.part2 += 1;
      else if (item.part === "III") partCounts.part3 += 1;
      else partCounts.part4 += 1;

      const slicedAssets = sliceQuestionAssets(item, allAssets);
      const assetsJson =
        Object.keys(slicedAssets).length > 0 ? JSON.stringify(slicedAssets) : "{}";

      insertStatements.push({
        sql: `INSERT INTO question_bank_questions (
                folder_id, teacher_id, part, question_type,
                context_group_key, context_order,
                content, option_a, option_b, option_c, option_d,
                correct_option, explanation, points, assets_json
              )
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          folderId,
          actor.user.id,
          item.part,
          item.question_type,
          contextGroupKey,
          isSharedGroup ? orderInGroup : 0,
          item.content,
          item.option_a,
          item.option_b,
          item.option_c,
          item.option_d,
          item.correct_option,
          item.explanation,
          item.points,
          assetsJson,
        ],
      });
    });
  });

  const insertedIds: number[] = [];
  try {
    for (let i = 0; i < insertStatements.length; i += WRITE_BATCH_SIZE) {
      const chunk = insertStatements.slice(i, i + WRITE_BATCH_SIZE);
      const results = await db.batch(chunk, "write");
      for (const r of results) {
        const id = Number(r.lastInsertRowid);
        if (Number.isInteger(id) && id > 0) {
          insertedIds.push(id);
        }
      }
    }

    await db.run(
      `UPDATE question_bank_folders
       SET updated_at = datetime('now')
       WHERE id = ? AND teacher_id = ?`,
      folderId,
      actor.user.id
    );
  } catch (err) {
    console.error("[question-bank/import] Batch insert failed:", err);
    if (insertedIds.length > 0) {
      try {
        for (let i = 0; i < insertedIds.length; i += WRITE_BATCH_SIZE) {
          const idChunk = insertedIds.slice(i, i + WRITE_BATCH_SIZE);
          const placeholders = idChunk.map(() => "?").join(", ");
          await db.run(
            `DELETE FROM question_bank_questions
             WHERE folder_id = ? AND teacher_id = ? AND id IN (${placeholders})`,
            folderId,
            actor.user.id,
            ...idChunk
          );
        }
      } catch (cleanupErr) {
        console.error("[question-bank/import] Rollback cleanup failed:", cleanupErr);
      }
    }
    await logImportOutcome("failed", 0, "Lỗi ghi cơ sở dữ liệu");
    return NextResponse.json(
      { error: "Không thể lưu câu hỏi vào cơ sở dữ liệu. Vui lòng thử lại." },
      { status: 500 }
    );
  }

  await logImportOutcome("success", validQuestions.length);

  return NextResponse.json(
    {
      imported_count: validQuestions.length,
      folder_id: folderId,
      summary: {
        total: validQuestions.length,
        ...partCounts,
      },
    },
    { status: 201 }
  );
}

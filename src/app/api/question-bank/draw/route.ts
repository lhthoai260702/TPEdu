import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/db";
import {
  getQuestionBankActor,
  isValidBankSubject,
  type QuestionBankQuestionRow,
} from "@/lib/exam/question-bank-access";
import { parseQuestionAssetsJson } from "@/lib/exam/question-bank-assets";
import {
  buildDrawUnits,
  drawExactAtomicUnits,
  swapAtomicUnit,
  type BankPart,
  type DrawUnit,
} from "@/lib/exam/question-bank-draw";

const VALID_PARTS: readonly BankPart[] = ["I", "II", "III", "IV"];

function isValidPart(value: unknown): value is BankPart {
  return typeof value === "string" && (VALID_PARTS as readonly string[]).includes(value);
}

function parsePositiveIntArray(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of raw) {
    const n = Number(item);
    if (!Number.isInteger(n) || n <= 0) return null;
    if (!seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

interface FolderCheckRow {
  id: number;
  teacher_id: number;
  subject_name: string;
  name: string;
}

interface SerializedDrawItem {
  bank_question_id: number;
  folder_id: number;
  folder_name: string;
  part: BankPart;
  question_type: QuestionBankQuestionRow["question_type"];
  context_group_key: string;
  context_order: number;
  unit_key: string;
  unit_size: number;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
  assets: Record<string, unknown>;
}

function serializeUnits(
  units: readonly DrawUnit<QuestionBankQuestionRow>[],
  folderNameById: Map<number, string>
): SerializedDrawItem[] {
  const items: SerializedDrawItem[] = [];
  for (const unit of units) {
    for (const q of unit.questions) {
      items.push({
        bank_question_id: q.id,
        folder_id: q.folder_id,
        folder_name: folderNameById.get(q.folder_id) || "",
        part: q.part,
        question_type: q.question_type,
        context_group_key: q.context_group_key,
        context_order: q.context_order,
        unit_key: unit.unitKey,
        unit_size: unit.size,
        content: q.content,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        correct_option: q.correct_option,
        explanation: q.explanation,
        points: Number(q.points) || 1,
        assets: parseQuestionAssetsJson(q.assets_json),
      });
    }
  }
  return items;
}

export async function POST(request: Request) {
  const actor = await getQuestionBankActor("write");
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }
  const body = raw as Record<string, unknown>;

  const mode = body.mode === "swap" ? "swap" : body.mode === "draw" ? "draw" : null;
  if (!mode) {
    return NextResponse.json(
      { error: "Chế độ rút câu hỏi không hợp lệ (chỉ hỗ trợ 'draw' hoặc 'swap')." },
      { status: 400 }
    );
  }

  const subjectName = String(body.subject_name || "").trim();
  if (!subjectName || !isValidBankSubject(subjectName)) {
    return NextResponse.json(
      { error: "Vui lòng chọn 1 môn học hợp lệ." },
      { status: 400 }
    );
  }

  const folderIds = parsePositiveIntArray(body.folder_ids);
  if (!folderIds || folderIds.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng chọn ít nhất 1 thư mục kho đề." },
      { status: 400 }
    );
  }
  if (folderIds.length > 100) {
    return NextResponse.json(
      { error: "Tối đa 100 thư mục kho đề trong một lần tạo đề." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const folderPlaceholders = folderIds.map(() => "?").join(", ");
  const folders = await db.all<FolderCheckRow>(
    `SELECT id, teacher_id, subject_name, name
     FROM question_bank_folders
     WHERE id IN (${folderPlaceholders})`,
    ...folderIds
  );

  if (folders.length !== folderIds.length) {
    return NextResponse.json(
      { error: "Một hoặc nhiều thư mục kho đề không tồn tại." },
      { status: 404 }
    );
  }

  const folderNameById = new Map<number, string>();
  const topFolderSet = new Set<number>(folderIds);

  for (const folder of folders) {
    if (folder.teacher_id !== actor.user.id) {
      return NextResponse.json(
        { error: "Bạn không có quyền rút câu hỏi từ thư mục của giáo viên khác." },
        { status: 403 }
      );
    }
    if (folder.subject_name !== subjectName) {
      return NextResponse.json(
        {
          error: `Thư mục "${folder.name}" thuộc môn ${folder.subject_name}, không khớp với môn ${subjectName}.`,
        },
        { status: 400 }
      );
    }
    folderNameById.set(folder.id, folder.name);
  }

  const candidateRows = await db.all<QuestionBankQuestionRow>(
    `SELECT id, folder_id, teacher_id, part, question_type, context_group_key, context_order,
            content, option_a, option_b, option_c, option_d, correct_option, explanation,
            points, assets_json, created_at, updated_at
     FROM question_bank_questions
     WHERE teacher_id = ? AND folder_id IN (${folderPlaceholders})
     ORDER BY folder_id ASC, id ASC`,
    actor.user.id,
    ...folderIds
  );

  if (mode === "swap") {
    const swapPart = body.swap_part;
    if (!isValidPart(swapPart)) {
      return NextResponse.json(
        { error: "Phần cần đổi câu hỏi không hợp lệ." },
        { status: 400 }
      );
    }

    const swapUnitSize = Number(body.swap_unit_size);
    if (!Number.isInteger(swapUnitSize) || swapUnitSize <= 0 || swapUnitSize > 50) {
      return NextResponse.json(
        { error: "Kích thước nhóm câu hỏi cần đổi không hợp lệ." },
        { status: 400 }
      );
    }

    const excludeIds =
      body.exclude_question_ids === undefined
        ? []
        : parsePositiveIntArray(body.exclude_question_ids);
    if (excludeIds === null) {
      return NextResponse.json(
        { error: "Danh sách exclude_question_ids không hợp lệ." },
        { status: 400 }
      );
    }

    // Resolve optional per-Part folder scope
    let effectiveSwapFolders: number[] = folderIds;
    if (body.swap_folder_ids !== undefined) {
      const parsed = parsePositiveIntArray(body.swap_folder_ids);
      if (parsed === null) {
        return NextResponse.json(
          { error: "Danh sách swap_folder_ids không hợp lệ." },
          { status: 400 }
        );
      }
      if (parsed.length > 0) {
        for (const fid of parsed) {
          if (!topFolderSet.has(fid)) {
            return NextResponse.json(
              { error: "Thư mục lọc theo phần phải nằm trong các thư mục đã chọn." },
              { status: 400 }
            );
          }
        }
        effectiveSwapFolders = parsed;
      }
    } else if (Array.isArray(body.parts)) {
      const matchingPart = (body.parts as Array<Record<string, unknown>>).find(
        (p) => p && p.part === swapPart
      );
      if (matchingPart && matchingPart.folder_ids !== undefined) {
        const parsed = parsePositiveIntArray(matchingPart.folder_ids);
        if (parsed === null) {
          return NextResponse.json(
            { error: "Danh sách folder_ids theo phần không hợp lệ." },
            { status: 400 }
          );
        }
        if (parsed.length > 0) {
          for (const fid of parsed) {
            if (!topFolderSet.has(fid)) {
              return NextResponse.json(
                { error: "Thư mục lọc theo phần phải nằm trong các thư mục đã chọn." },
                { status: 400 }
              );
            }
          }
          effectiveSwapFolders = parsed;
        }
      }
    }

    const swapFolderSet = new Set<number>(effectiveSwapFolders);
    const partCandidates = candidateRows.filter(
      (q) => q.part === swapPart && swapFolderSet.has(q.folder_id)
    );
    const units = buildDrawUnits(partCandidates);
    const swapResult = swapAtomicUnit(units, excludeIds, swapUnitSize);

    if (!swapResult.ok) {
      return NextResponse.json({
        swapped: false,
        code: "POOL_EXHAUSTED",
        message:
          "Kho đề đã chọn không còn câu hỏi hoặc nhóm ngữ cảnh thay thế nào chưa được dùng.",
      });
    }

    return NextResponse.json({
      swapped: true,
      items: serializeUnits(swapResult.units, folderNameById),
    });
  }

  // mode === "draw"
  if (!Array.isArray(body.parts) || body.parts.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng cấu hình số lượng câu hỏi cho ít nhất 1 phần." },
      { status: 400 }
    );
  }

  const partConfigByKey = new Map<BankPart, { count: number; folderIds: number[] }>();
  let totalRequested = 0;

  for (const entry of body.parts) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return NextResponse.json(
        { error: "Cấu hình phần thi không hợp lệ." },
        { status: 400 }
      );
    }
    const rec = entry as Record<string, unknown>;
    if (!isValidPart(rec.part)) {
      return NextResponse.json(
        { error: "Phần thi chỉ hỗ trợ I, II, III hoặc IV." },
        { status: 400 }
      );
    }
    if (partConfigByKey.has(rec.part)) {
      return NextResponse.json(
        { error: `Phần ${rec.part} bị cấu hình trùng lặp.` },
        { status: 400 }
      );
    }
    const count = Number(rec.count);
    if (!Number.isInteger(count) || count < 0) {
      return NextResponse.json(
        { error: `Số lượng câu hỏi của Phần ${rec.part} phải là số nguyên không âm.` },
        { status: 400 }
      );
    }

    let partFolders = folderIds;
    if (rec.folder_ids !== undefined) {
      const parsed = parsePositiveIntArray(rec.folder_ids);
      if (parsed === null) {
        return NextResponse.json(
          { error: `Danh sách thư mục của Phần ${rec.part} không hợp lệ.` },
          { status: 400 }
        );
      }
      if (parsed.length > 0) {
        for (const fid of parsed) {
          if (!topFolderSet.has(fid)) {
            return NextResponse.json(
              {
                error: `Thư mục lọc của Phần ${rec.part} phải nằm trong danh sách thư mục đã chọn.`,
              },
              { status: 400 }
            );
          }
        }
        partFolders = parsed;
      }
    }

    partConfigByKey.set(rec.part, { count, folderIds: partFolders });
    totalRequested += count;
  }

  if (totalRequested <= 0) {
    return NextResponse.json(
      { error: "Vui lòng yêu cầu ít nhất 1 câu hỏi để tạo đề thi." },
      { status: 400 }
    );
  }
  if (totalRequested > 200) {
    return NextResponse.json(
      { error: "Mỗi đề thi hỗ trợ tối đa 200 câu hỏi." },
      { status: 400 }
    );
  }

  const availableByPart: Record<BankPart, number> = { I: 0, II: 0, III: 0, IV: 0 };
  const drawnItems: SerializedDrawItem[] = [];

  for (const part of VALID_PARTS) {
    const cfg = partConfigByKey.get(part);
    const effectiveFolders = cfg ? cfg.folderIds : folderIds;
    const folderSet = new Set<number>(effectiveFolders);
    const partCandidates = candidateRows.filter(
      (q) => q.part === part && folderSet.has(q.folder_id)
    );
    availableByPart[part] = partCandidates.length;

    if (!cfg || cfg.count === 0) continue;

    const units = buildDrawUnits(partCandidates);
    const result = drawExactAtomicUnits(units, cfg.count);

    if (!result.ok) {
      if (result.code === "EXCEEDS_AVAILABLE") {
        return NextResponse.json(
          {
            error: `Phần ${part} yêu cầu ${result.requested} câu nhưng kho đã chọn chỉ có ${result.available} câu.`,
            code: "EXCEEDS_AVAILABLE",
            part,
            requested: result.requested,
            available: result.available,
          },
          { status: 400 }
        );
      }
      if (result.code === "UNSOLVABLE_CONTEXT_COMBINATION") {
        const suggestions =
          result.nearest_achievable.length > 0
            ? ` Gợi ý số câu khả dụng gần nhất: ${result.nearest_achievable.join(" hoặc ")}.`
            : "";
        return NextResponse.json(
          {
            error: `Phần ${part} không thể ghép đúng ${result.requested} câu mà không tách nhóm đoạn văn chung ([[CTX]]).${suggestions}`,
            code: "UNSOLVABLE_CONTEXT_COMBINATION",
            part,
            requested: result.requested,
            available: result.available,
            nearest_achievable: result.nearest_achievable,
          },
          { status: 422 }
        );
      }
      return NextResponse.json(
        { error: `Không thể rút câu hỏi cho Phần ${part}.` },
        { status: 400 }
      );
    }

    drawnItems.push(...serializeUnits(result.units, folderNameById));
  }

  return NextResponse.json({
    mode: "draw",
    subject_name: subjectName,
    folder_ids: folderIds,
    total_questions: drawnItems.length,
    available_by_part: availableByPart,
    items: drawnItems,
  });
}

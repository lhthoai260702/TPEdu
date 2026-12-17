import { NextResponse } from "next/server";
import { getDb, type SqlParam } from "@/lib/db/db";
import {
  assertFolderOwner,
  assertFolderReadable,
  getQuestionBankActor,
} from "@/lib/exam/question-bank-access";

interface BankQuestionRow {
  id: number;
  folder_id: number;
  teacher_id: number;
  part: "I" | "II" | "III" | "IV";
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
  context_group_key: string;
  context_order: number;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
  assets_json: string;
  created_at: string;
  updated_at: string;
}

interface FolderCountsRow {
  total_questions: number;
  part1_count: number;
  part2_count: number;
  part3_count: number;
  part4_count: number;
}

function parseFolderId(rawId: string): number | null {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return id;
}

function safeParseAssets(raw: string): Record<string, unknown> {
  if (!raw || raw === "{}") return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getQuestionBankActor("read");
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  const { id: rawId } = await context.params;
  const folderId = parseFolderId(rawId);
  if (!folderId) {
    return NextResponse.json({ error: "ID thư mục không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();
  const access = await assertFolderReadable(db, folderId, actor.user);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { searchParams } = new URL(request.url);
  const partFilter = (searchParams.get("part") || "").trim().toUpperCase();
  const q = (searchParams.get("q") || "").trim();

  const whereClauses: string[] = ["folder_id = ?"];
  const args: SqlParam[] = [folderId];

  if (partFilter === "I" || partFilter === "II" || partFilter === "III" || partFilter === "IV") {
    whereClauses.push("part = ?");
    args.push(partFilter);
  }

  const [counts, rawQuestions] = await Promise.all([
    db.get<FolderCountsRow>(
      `SELECT COUNT(*) AS total_questions,
              SUM(CASE WHEN part = 'I' THEN 1 ELSE 0 END) AS part1_count,
              SUM(CASE WHEN part = 'II' THEN 1 ELSE 0 END) AS part2_count,
              SUM(CASE WHEN part = 'III' THEN 1 ELSE 0 END) AS part3_count,
              SUM(CASE WHEN part = 'IV' THEN 1 ELSE 0 END) AS part4_count
       FROM question_bank_questions
       WHERE folder_id = ?`,
      folderId
    ),
    db.all<BankQuestionRow>(
      `SELECT id, folder_id, teacher_id, part, question_type, context_group_key, context_order,
              content, option_a, option_b, option_c, option_d, correct_option, explanation,
              points, assets_json, created_at, updated_at
       FROM question_bank_questions
       WHERE ${whereClauses.join(" AND ")}
       ORDER BY CASE part WHEN 'I' THEN 1 WHEN 'II' THEN 2 WHEN 'III' THEN 3 ELSE 4 END, id ASC`,
      ...args
    ),
  ]);

  const filteredQuestions = q
    ? (() => {
        const needle = q.toLocaleLowerCase("vi");
        return rawQuestions.filter(
          (row) =>
            row.content.toLocaleLowerCase("vi").includes(needle) ||
            row.explanation.toLocaleLowerCase("vi").includes(needle) ||
            row.option_a.toLocaleLowerCase("vi").includes(needle) ||
            row.option_b.toLocaleLowerCase("vi").includes(needle) ||
            row.option_c.toLocaleLowerCase("vi").includes(needle) ||
            row.option_d.toLocaleLowerCase("vi").includes(needle)
        );
      })()
    : rawQuestions;

  const questions = filteredQuestions.map((row) => ({
    ...row,
    assets: safeParseAssets(row.assets_json),
  }));

  return NextResponse.json({
    folder: {
      ...access.folder,
      total_questions: Number(counts?.total_questions || 0),
      part1_count: Number(counts?.part1_count || 0),
      part2_count: Number(counts?.part2_count || 0),
      part3_count: Number(counts?.part3_count || 0),
      part4_count: Number(counts?.part4_count || 0),
    },
    questions,
    read_only: access.readOnly,
  });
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
  const folderId = parseFolderId(rawId);
  if (!folderId) {
    return NextResponse.json({ error: "ID thư mục không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();
  const access = await assertFolderOwner(db, folderId, actor.user);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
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

  const name = String(body.name || "").trim();
  if (!name) {
    return NextResponse.json(
      { error: "Tên thư mục kho đề không được để trống." },
      { status: 400 }
    );
  }
  if (name.length > 200) {
    return NextResponse.json(
      { error: "Tên thư mục kho đề tối đa 200 ký tự." },
      { status: 400 }
    );
  }

  const description =
    body.description !== undefined
      ? String(body.description || "").trim().slice(0, 500)
      : access.folder.description;

  await db.run(
    `UPDATE question_bank_folders
     SET name = ?, description = ?, updated_at = datetime('now')
     WHERE id = ? AND teacher_id = ?`,
    name,
    description,
    folderId,
    actor.user.id
  );

  const updated = await db.get<{
    id: number;
    teacher_id: number;
    subject_name: string;
    name: string;
    description: string;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, teacher_id, subject_name, name, description, created_at, updated_at
     FROM question_bank_folders
     WHERE id = ?`,
    folderId
  );

  return NextResponse.json({
    folder: {
      ...updated,
      teacher_name: access.folder.teacher_name,
      teacher_email: access.folder.teacher_email,
    },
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
  const folderId = parseFolderId(rawId);
  if (!folderId) {
    return NextResponse.json({ error: "ID thư mục không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();
  const access = await assertFolderOwner(db, folderId, actor.user);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const countRow = await db.get<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM question_bank_questions WHERE folder_id = ?`,
    folderId
  );
  const deletedQuestions = Number(countRow?.cnt || 0);

  await db.batch(
    [
      {
        sql: "DELETE FROM question_bank_questions WHERE folder_id = ?",
        args: [folderId],
      },
      {
        sql: "DELETE FROM question_bank_folders WHERE id = ? AND teacher_id = ?",
        args: [folderId, actor.user.id],
      },
    ],
    "write"
  );

  return NextResponse.json({
    success: true,
    deleted_folder_id: folderId,
    deleted_questions: deletedQuestions,
  });
}

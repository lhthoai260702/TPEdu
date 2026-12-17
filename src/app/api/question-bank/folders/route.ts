import { NextResponse } from "next/server";
import { getDb, type SqlParam } from "@/lib/db/db";
import {
  getQuestionBankActor,
  isValidBankSubject,
} from "@/lib/exam/question-bank-access";

interface FolderListRow {
  id: number;
  teacher_id: number;
  subject_name: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  teacher_name: string;
  teacher_email: string;
  total_questions: number;
  part1_count: number;
  part2_count: number;
  part3_count: number;
  part4_count: number;
}

interface TeacherOptionRow {
  id: number;
  name: string;
  email: string;
  folder_count: number;
}

export async function GET(request: Request) {
  const actor = await getQuestionBankActor("read");
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  const { searchParams } = new URL(request.url);
  const subjectName = (searchParams.get("subject_name") || "").trim();
  const q = (searchParams.get("q") || "").trim();
  const teacherIdParam = (searchParams.get("teacher_id") || "").trim();

  const whereClauses: string[] = [];
  const args: SqlParam[] = [];

  if (actor.isSuperAdmin) {
    if (teacherIdParam) {
      const teacherId = Number(teacherIdParam);
      if (!/^\d+$/.test(teacherIdParam) || !Number.isInteger(teacherId) || teacherId <= 0) {
        return NextResponse.json(
          { error: "Tham số teacher_id không hợp lệ." },
          { status: 400 }
        );
      }
      whereClauses.push("f.teacher_id = ?");
      args.push(teacherId);
    }
  } else {
    whereClauses.push("f.teacher_id = ?");
    args.push(actor.user.id);
  }

  if (subjectName) {
    whereClauses.push("f.subject_name = ?");
    args.push(subjectName);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

  const db = await getDb();
  const [rawFolders, teachers] = await Promise.all([
    db.all<FolderListRow>(
      `SELECT f.id, f.teacher_id, f.subject_name, f.name, f.description, f.created_at, f.updated_at,
              u.name AS teacher_name, u.email AS teacher_email,
              (SELECT COUNT(*) FROM question_bank_questions q WHERE q.folder_id = f.id) AS total_questions,
              (SELECT COUNT(*) FROM question_bank_questions q WHERE q.folder_id = f.id AND q.part = 'I') AS part1_count,
              (SELECT COUNT(*) FROM question_bank_questions q WHERE q.folder_id = f.id AND q.part = 'II') AS part2_count,
              (SELECT COUNT(*) FROM question_bank_questions q WHERE q.folder_id = f.id AND q.part = 'III') AS part3_count,
              (SELECT COUNT(*) FROM question_bank_questions q WHERE q.folder_id = f.id AND q.part = 'IV') AS part4_count
       FROM question_bank_folders f
       JOIN users u ON u.id = f.teacher_id
       ${whereSql}
       ORDER BY f.updated_at DESC, f.id DESC`,
      ...args
    ),
    actor.isSuperAdmin
      ? db.all<TeacherOptionRow>(
          `SELECT u.id, u.name, u.email,
                  (SELECT COUNT(*) FROM question_bank_folders f WHERE f.teacher_id = u.id) AS folder_count
           FROM users u
           WHERE u.role = 'teacher'
           ORDER BY folder_count DESC, u.name ASC`
        )
      : Promise.resolve([] as TeacherOptionRow[]),
  ]);

  let folders = rawFolders;
  if (q && rawFolders.length > 0) {
    const needle = q.toLocaleLowerCase("vi");
    const directMatchIds = new Set<number>();
    const remainingFolderIds: number[] = [];

    for (const f of rawFolders) {
      if (
        f.name.toLocaleLowerCase("vi").includes(needle) ||
        f.description.toLocaleLowerCase("vi").includes(needle)
      ) {
        directMatchIds.add(f.id);
      } else if (Number(f.total_questions || 0) > 0) {
        remainingFolderIds.push(f.id);
      }
    }

    const questionMatchIds = new Set<number>();
    if (remainingFolderIds.length > 0) {
      const placeholders = remainingFolderIds.map(() => "?").join(", ");
      const candidateQuestions = await db.all<{ folder_id: number; content: string }>(
        `SELECT folder_id, content
         FROM question_bank_questions
         WHERE folder_id IN (${placeholders})`,
        ...remainingFolderIds
      );
      for (const row of candidateQuestions) {
        if (row.content.toLocaleLowerCase("vi").includes(needle)) {
          questionMatchIds.add(row.folder_id);
        }
      }
    }

    folders = rawFolders.filter(
      (f) => directMatchIds.has(f.id) || questionMatchIds.has(f.id)
    );
  }

  return NextResponse.json({
    folders,
    teachers,
    read_only: actor.readOnly,
    is_superadmin: actor.isSuperAdmin,
  });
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

  const name = String(body.name || "").trim();
  const subjectName = String(body.subject_name || "").trim();
  const description = String(body.description || "").trim().slice(0, 500);

  if (!name) {
    return NextResponse.json(
      { error: "Vui lòng nhập tên thư mục kho đề." },
      { status: 400 }
    );
  }
  if (name.length > 200) {
    return NextResponse.json(
      { error: "Tên thư mục kho đề tối đa 200 ký tự." },
      { status: 400 }
    );
  }
  if (!subjectName || !isValidBankSubject(subjectName)) {
    return NextResponse.json(
      { error: "Vui lòng chọn 1 môn học hợp lệ cho thư mục kho đề." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const result = await db.run(
    `INSERT INTO question_bank_folders (teacher_id, subject_name, name, description)
     VALUES (?, ?, ?, ?)`,
    actor.user.id,
    subjectName,
    name,
    description
  );

  const created = await db.get<{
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
    result.lastInsertRowid
  );

  return NextResponse.json(
    {
      folder: {
        ...created,
        teacher_name: actor.user.name,
        teacher_email: actor.user.email,
        total_questions: 0,
        part1_count: 0,
        part2_count: 0,
        part3_count: 0,
        part4_count: 0,
      },
    },
    { status: 201 }
  );
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  ensureExamMixerArchivesTable,
  getArchiveConfigStatus,
  requireExamArchiveOwner,
  type ExamArchiveMetadataRow,
} from "@/lib/exam-archive-store";

export async function GET(request: Request) {
  const user = await requireExamArchiveOwner();
  if (!user) {
    return NextResponse.json(
      { error: "Chỉ chủ sở hữu Super Admin mới có quyền truy cập kho đề mã hóa." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  await ensureExamMixerArchivesTable();
  const db = await getDb();
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const limitRaw = Number(searchParams.get("limit") || 100);
  const limit = Math.max(1, Math.min(200, Number.isFinite(limitRaw) ? limitRaw : 100));

  const status = await getArchiveConfigStatus();

  let archives: ExamArchiveMetadataRow[];
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    archives = await db.all<ExamArchiveMetadataRow>(
      `SELECT id, teacher_id, teacher_name, teacher_email,
              file_name, file_size, sha256,
              subject, exam_name, exam_format, exam_codes_json,
              algorithm, key_fingerprint, created_at
       FROM exam_mixer_archives
       WHERE LOWER(file_name) LIKE ?
          OR LOWER(teacher_name) LIKE ?
          OR LOWER(teacher_email) LIKE ?
          OR LOWER(subject) LIKE ?
          OR LOWER(exam_name) LIKE ?
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
      like,
      like,
      like,
      like,
      like,
      limit
    );
  } else {
    archives = await db.all<ExamArchiveMetadataRow>(
      `SELECT id, teacher_id, teacher_name, teacher_email,
              file_name, file_size, sha256,
              subject, exam_name, exam_format, exam_codes_json,
              algorithm, key_fingerprint, created_at
       FROM exam_mixer_archives
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
      limit
    );
  }

  const totalRow = await db.get<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM exam_mixer_archives"
  );

  return NextResponse.json(
    {
      ...status,
      totalCount: totalRow?.cnt ?? archives.length,
      archives,
    },
    {
      headers: { "Cache-Control": "no-store" },
    }
  );
}

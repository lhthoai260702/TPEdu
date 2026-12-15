import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import {
  ensureExamMixerArchivesTable,
  requireExamArchiveOwner,
  type ExamArchivePayloadRow,
} from "@/lib/exam-archive-store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await requireExamArchiveOwner();
  if (!user) {
    return NextResponse.json(
      { error: "Chỉ chủ sở hữu Super Admin mới có quyền tải bản mã hóa." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID không hợp lệ." }, { status: 400 });
  }

  await ensureExamMixerArchivesTable();
  const db = await getDb();

  const row = await db.get<ExamArchivePayloadRow>(
    `SELECT id, teacher_id, teacher_name, teacher_email,
            file_name, file_size, sha256,
            subject, exam_name, exam_format, exam_codes_json,
            algorithm, key_fingerprint,
            encrypted_key_b64, iv_b64, ciphertext_b64,
            created_at
     FROM exam_mixer_archives
     WHERE id = ?`,
    id
  );

  if (!row) {
    return NextResponse.json({ error: "Không tìm thấy bản lưu đề thi." }, { status: 404 });
  }

  await recordAuditLog(db, {
    actor: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    action: "exam_archive.download",
    entityType: "exam",
    entityId: row.id,
    entityTitle: row.file_name,
    summary: `Tải bản mã hóa đề gốc "${row.file_name}" (GV: ${row.teacher_name})`,
    details: {
      archiveId: row.id,
      teacherId: row.teacher_id,
      keyFingerprint: row.key_fingerprint,
    },
  });

  return NextResponse.json(
    {
      archive: {
        id: row.id,
        file_name: row.file_name,
        file_size: row.file_size,
        sha256: row.sha256,
        algorithm: row.algorithm,
        key_fingerprint: row.key_fingerprint,
        encrypted_key_b64: row.encrypted_key_b64,
        iv_b64: row.iv_b64,
        ciphertext_b64: row.ciphertext_b64,
        created_at: row.created_at,
      },
    },
    {
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await requireExamArchiveOwner();
  if (!user) {
    return NextResponse.json(
      { error: "Chỉ chủ sở hữu Super Admin mới có quyền xóa bản lưu." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID không hợp lệ." }, { status: 400 });
  }

  await ensureExamMixerArchivesTable();
  const db = await getDb();

  const existing = await db.get<{ id: number; file_name: string; teacher_name: string }>(
    "SELECT id, file_name, teacher_name FROM exam_mixer_archives WHERE id = ?",
    id
  );

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy bản lưu đề thi." }, { status: 404 });
  }

  await db.run("DELETE FROM exam_mixer_archives WHERE id = ?", id);

  await recordAuditLog(db, {
    actor: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    action: "exam_archive.delete",
    entityType: "exam",
    entityId: existing.id,
    entityTitle: existing.file_name,
    summary: `Xóa bản lưu đề gốc "${existing.file_name}" (GV: ${existing.teacher_name})`,
  });

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

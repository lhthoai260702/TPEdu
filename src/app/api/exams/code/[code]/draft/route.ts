import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  ATTEMPT_SUBMIT_GRACE_MS,
  ensureExamAttemptDraftColumns,
} from "@/lib/exam-attempt-finalize";

const MAX_DRAFT_JSON_BYTES = 100_000;

/**
 * Lightweight single-statement draft auto-save for an active exam attempt.
 * Allows the server to automatically grade & record the student's work if time expires
 * while they are offline, closed the browser, or experienced a transient outage.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const [{ code }, user, body] = await Promise.all([
    context.params,
    getCurrentUser(),
    request.json().catch(() => null),
  ]);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Dữ liệu nháp không hợp lệ." }, { status: 400 });
  }

  const attemptId = Number((body as Record<string, unknown>).attempt_id);
  if (!Number.isInteger(attemptId) || attemptId <= 0) {
    return NextResponse.json({ error: "Thiếu mã phiên làm bài." }, { status: 400 });
  }

  const rawAnswers = (body as Record<string, unknown>).answers;
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return NextResponse.json({ error: "Thiếu dữ liệu đáp án." }, { status: 400 });
  }

  const sanitizedAnswers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawAnswers as Record<string, unknown>)) {
    if (typeof v === "string" && v.length <= 2000) {
      sanitizedAnswers[k] = v;
    }
  }

  const draftJson = JSON.stringify(sanitizedAnswers);
  if (draftJson.length > MAX_DRAFT_JSON_BYTES) {
    return NextResponse.json({ error: "Dữ liệu nháp vượt quá giới hạn." }, { status: 400 });
  }

  const studentClass = String((body as Record<string, unknown>).student_class || "")
    .trim()
    .slice(0, 100);

  const db = await getDb();
  await ensureExamAttemptDraftColumns(db);

  const normalizedCode = code.trim().toUpperCase();
  const now = Date.now();
  const res = await db.run(
    `UPDATE exam_attempts
     SET draft_answers_json = ?,
         draft_updated_at = ?,
         student_class = CASE WHEN ? != '' THEN ? ELSE student_class END
     WHERE id = ?
       AND student_user_id = ?
       AND exam_id = (SELECT id FROM exams WHERE share_code = ?)
       AND submitted_at IS NULL
       AND expires_at + ? >= ?`,
    draftJson,
    now,
    studentClass,
    studentClass,
    attemptId,
    user.id,
    normalizedCode,
    ATTEMPT_SUBMIT_GRACE_MS,
    now
  );

  return NextResponse.json(
    { ok: res.changes > 0, saved_at: now },
    { headers: { "Cache-Control": "no-store" } }
  );
}

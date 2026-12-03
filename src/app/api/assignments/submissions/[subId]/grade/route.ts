import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ subId: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.assignments) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Bài tập về nhà." },
      { status: 403 }
    );
  }

  const { subId } = await context.params;
  const db = await getDb();

  const existing = await db.get<{ id: number; max_score: number }>(
    `SELECT sub.id, a.max_score
     FROM assignment_submissions sub
     JOIN assignments a ON a.id = sub.assignment_id
     WHERE sub.id = ? AND a.teacher_id = ?`,
    Number(subId),
    user.id
  );

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy bài nộp." }, { status: 404 });
  }

  const body = await request.json();
  const score = Number(body.score);
  const feedback = String(body.feedback || "").trim();

  if (Number.isNaN(score) || score < 0 || score > existing.max_score) {
    return NextResponse.json(
      { error: `Điểm phải nằm trong khoảng từ 0 đến ${existing.max_score}.` },
      { status: 400 }
    );
  }

  await db.run(
    `UPDATE assignment_submissions
     SET score = ?, feedback = ?, status = 'graded', graded_at = datetime('now', 'localtime')
     WHERE id = ?`,
    score,
    feedback,
    existing.id
  );

  const submission = await db.get(
    "SELECT * FROM assignment_submissions WHERE id = ?",
    existing.id
  );

  return NextResponse.json({ submission });
}

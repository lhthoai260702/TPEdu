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

  const { subId } = await context.params;
  const db = getDb();

  const existing = db
    .prepare(
      `SELECT sub.id, a.max_score
       FROM assignment_submissions sub
       JOIN assignments a ON a.id = sub.assignment_id
       WHERE sub.id = ? AND a.teacher_id = ?`
    )
    .get(Number(subId), user.id) as { id: number; max_score: number } | undefined;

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

  db.prepare(
    `UPDATE assignment_submissions
     SET score = ?, feedback = ?, status = 'graded', graded_at = datetime('now', 'localtime')
     WHERE id = ?`
  ).run(score, feedback, existing.id);

  const submission = db
    .prepare("SELECT * FROM assignment_submissions WHERE id = ?")
    .get(existing.id);

  return NextResponse.json({ submission });
}

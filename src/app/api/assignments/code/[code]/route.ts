import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const db = getDb();

  const assignment = db
    .prepare(
      `SELECT a.id, a.title, a.description, a.due_date, a.share_code, a.max_score,
              cl.name as classroom_name, u.name as teacher_name
       FROM assignments a
       LEFT JOIN classrooms cl ON cl.id = a.classroom_id
       LEFT JOIN users u ON u.id = a.teacher_id
       WHERE UPPER(a.share_code) = UPPER(?)`
    )
    .get(code);

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập với mã này." }, { status: 404 });
  }

  return NextResponse.json({ assignment });
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkAssignmentClassroomAccess } from "@/lib/access-control";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập tài khoản để xem bài tập." },
      { status: 401 }
    );
  }

  const { code } = await context.params;
  const db = await getDb();

  const assignment = await db.get<{
    id: number;
    teacher_id: number;
    classroom_id: number | null;
    title: string;
    description: string;
    due_date: string;
    share_code: string;
    max_score: number;
    classroom_name: string | null;
    teacher_name: string;
  }>(
    `SELECT a.id, a.teacher_id, a.classroom_id, a.title, a.description, a.due_date, a.share_code, a.max_score,
            cl.name as classroom_name, u.name as teacher_name
     FROM assignments a
     LEFT JOIN classrooms cl ON cl.id = a.classroom_id
     LEFT JOIN users u ON u.id = a.teacher_id
     WHERE a.share_code = ?`,
    code.trim().toUpperCase()
  );

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập với mã này." }, { status: 404 });
  }

  const access = await checkAssignmentClassroomAccess(db, assignment, user);
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không thuộc lớp học được giao bài tập này." },
      { status: 403 }
    );
  }

  return NextResponse.json({
    assignment: {
      id: assignment.id,
      title: assignment.title,
      description: assignment.description,
      due_date: assignment.due_date,
      share_code: assignment.share_code,
      max_score: assignment.max_score,
      classroom_name: access.matchedClassName ?? assignment.classroom_name,
      teacher_name: assignment.teacher_name,
    },
  });
}

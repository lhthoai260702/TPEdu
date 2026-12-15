import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";

function toAsciiSlug(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "teacher" && !user.permissions.classroom_games) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Đấu trường Quiz Game." },
      { status: 403 }
    );
  }

  const { code } = await context.params;
  const db = await getDb();

  const game = await db.get<{
    id: number;
    classroom_id: number;
    teacher_id: number;
    title: string;
    code: string;
    classroom_name: string;
  }>(
    `SELECT g.*, cl.name as classroom_name
     FROM quiz_games g
     JOIN classrooms cl ON cl.id = g.classroom_id
     WHERE g.code = ?`,
    code.trim().toUpperCase()
  );

  if (!game || (!isAdminRole(user.role) && game.teacher_id !== user.id)) {
    return NextResponse.json({ error: "Không tìm thấy phòng chơi." }, { status: 404 });
  }

  const totalQuestionsRow = await db.get<{ c: number }>(
    "SELECT COUNT(*) as c FROM quiz_game_questions WHERE game_id = ?",
    game.id
  );
  const totalQuestions = totalQuestionsRow?.c ?? 0;

  const roster = await db.all<{
    id: number;
    user_id: number | null;
    student_code: string;
    full_name: string;
  }>(
    `SELECT id, user_id, student_code, full_name
     FROM students
     WHERE classroom_id = ?
     ORDER BY id ASC`,
    game.classroom_id
  );

  const participants = await db.all<{
    student_user_id: number;
    student_name: string;
    answered_count: number;
    correct_count: number;
    speed_score: number;
    grade_score: number;
    total_time_ms: number;
  }>(
    `SELECT student_user_id, student_name, answered_count, correct_count,
            speed_score, grade_score, total_time_ms
     FROM quiz_game_participants
     WHERE game_id = ?
     ORDER BY grade_score DESC, correct_count DESC, speed_score DESC, total_time_ms ASC`,
    game.id
  );

  const rankByUserId = new Map<number, number>();
  const partByUserId = new Map<number, (typeof participants)[number]>();
  participants.forEach((p, idx) => {
    rankByUserId.set(p.student_user_id, idx + 1);
    partByUserId.set(p.student_user_id, p);
  });

  // Build rows for all roster students (and any extra participant not linked by user_id)
  const seenUserIds = new Set<number>();
  const rows: Array<Record<string, string | number>> = [];

  roster.forEach((st, idx) => {
    const p = st.user_id ? partByUserId.get(st.user_id) : undefined;
    if (st.user_id && p) seenUserIds.add(st.user_id);

    rows.push({
      STT: idx + 1,
      "Họ và tên": st.full_name,
      "Lớp": game.classroom_name,
      "Điểm (thang 10)": p ? p.grade_score : 0,
      "Số câu đúng": p ? `${p.correct_count}/${totalQuestions}` : `0/${totalQuestions}`,
      "Điểm xếp hạng": p ? Math.round(p.speed_score) : 0,
      "Xếp hạng": p && st.user_id ? rankByUserId.get(st.user_id) ?? "—" : "Chưa tham gia",
    });
  });

  // Include any participant who wasn't matched via roster user_id
  for (const p of participants) {
    if (!seenUserIds.has(p.student_user_id)) {
      rows.push({
        STT: rows.length + 1,
        "Họ và tên": p.student_name,
        "Lớp": game.classroom_name,
        "Điểm (thang 10)": p.grade_score,
        "Số câu đúng": `${p.correct_count}/${totalQuestions}`,
        "Điểm xếp hạng": Math.round(p.speed_score),
        "Xếp hạng": rankByUserId.get(p.student_user_id) ?? "—",
      });
    }
  }

  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "BangDiem");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const filename = `bang-diem-${toAsciiSlug(game.classroom_name)}-${game.code.toLowerCase()}.xlsx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

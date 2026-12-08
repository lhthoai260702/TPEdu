import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { generateCode, getCurrentUser } from "@/lib/auth";
import {
  getTeacherAccessibleClassrooms,
  getTeacherClassroomAccess,
} from "@/lib/classroom-access";

export async function GET() {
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

  const db = await getDb();
  const [assignments, accessibleClassrooms] = await Promise.all([
    db.all(
      `SELECT a.*,
              cl.name as classroom_name,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id) as submission_count,
              (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') as graded_count
       FROM assignments a
       LEFT JOIN classrooms cl ON cl.id = a.classroom_id
       WHERE a.teacher_id = ?
       ORDER BY a.id DESC`,
      user.id
    ),
    getTeacherAccessibleClassrooms(db, user.id),
  ]);

  const classrooms = accessibleClassrooms
    .map((c) => ({
      id: c.id,
      name: c.name,
      grade: c.grade,
      class_type: c.class_type,
      assigned_subjects: c.assigned_subjects,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));

  return NextResponse.json({ assignments, classrooms });
}

export async function POST(request: Request) {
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

  const body = await request.json();
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const classroomId = body.classroom_id ? Number(body.classroom_id) : null;
  const dueDate = String(body.due_date || "").trim();
  const maxScore = Math.max(1, Number(body.max_score || 10));

  if (!title) {
    return NextResponse.json({ error: "Vui lòng nhập tiêu đề bài tập." }, { status: 400 });
  }

  const db = await getDb();
  let resolvedSubjectId: number | null = body.subject_id ? Number(body.subject_id) : null;
  let resolvedSubjectName = String(body.subject_name || "").trim();

  if (classroomId) {
    const access = await getTeacherClassroomAccess(db, classroomId, user.id);
    if (!access) {
      return NextResponse.json(
        { error: "Bạn không được phân công giảng dạy lớp học đã chọn." },
        { status: 403 }
      );
    }
    if (!resolvedSubjectName && access.class_type === "regular" && access.assigned_subjects.length > 0) {
      const matched = resolvedSubjectId
        ? access.assigned_subjects.find((s) => s.id === resolvedSubjectId)
        : access.assigned_subjects[0];
      if (matched) {
        resolvedSubjectId = matched.id;
        resolvedSubjectName = matched.name;
      }
    }
  }

  let shareCode = generateCode("BT", 4);
  while (await db.get("SELECT id FROM assignments WHERE share_code = ?", shareCode)) {
    shareCode = generateCode("BT", 4);
  }

  const res = await db.run(
    `INSERT INTO assignments (teacher_id, classroom_id, subject_id, subject_name, title, description, due_date, share_code, max_score)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    user.id,
    classroomId,
    resolvedSubjectId,
    resolvedSubjectName,
    title,
    description,
    dueDate,
    shareCode,
    maxScore
  );

  const assignment = await db.get(
    "SELECT * FROM assignments WHERE id = ?",
    Number(res.lastInsertRowid)
  );

  await recordAuditLog(db, {
    actor: user,
    action: "assignment.create",
    entityType: "assignment",
    entityId: Number(res.lastInsertRowid),
    entityTitle: title,
    summary: `Tạo bài tập "${title}" (mã ${shareCode}).`,
    details: { classroom_id: classroomId, share_code: shareCode, max_score: maxScore },
  });

  return NextResponse.json({ assignment }, { status: 201 });
}

import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const db = getDb();
  const user = await getCurrentUser();

  const assignment = db
    .prepare(
      `SELECT a.*, cl.name as classroom_name
       FROM assignments a
       LEFT JOIN classrooms cl ON cl.id = a.classroom_id
       WHERE UPPER(a.share_code) = UPPER(?)`
    )
    .get(code) as { id: number; classroom_name: string | null } | undefined;

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập." }, { status: 404 });
  }

  const contentType = request.headers.get("content-type") || "";
  let studentName = user?.name || "";
  let studentClass = assignment.classroom_name || "";
  let content = "";
  let attachmentName = "";
  let attachmentUrl = "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    studentName = String(formData.get("student_name") || studentName).trim();
    studentClass = String(formData.get("student_class") || studentClass).trim();
    content = String(formData.get("content") || "").trim();

    const file = formData.get("file");
    if (file && file instanceof File && file.size > 0) {
      if (file.size > 10 * 1024 * 1024) {
        return NextResponse.json({ error: "Tệp đính kèm tối đa 10MB." }, { status: 400 });
      }
      const uploadsDir = path.join(process.cwd(), "public", "uploads");
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filename = `${Date.now()}-${safeName}`;
      const buffer = Buffer.from(await file.arrayBuffer());
      fs.writeFileSync(path.join(uploadsDir, filename), buffer);
      attachmentName = file.name;
      attachmentUrl = `/uploads/${filename}`;
    }
  } else {
    const body = await request.json();
    studentName = String(body.student_name || studentName).trim();
    studentClass = String(body.student_class || studentClass).trim();
    content = String(body.content || "").trim();
  }

  if (!studentName) {
    return NextResponse.json({ error: "Vui lòng nhập họ tên học sinh." }, { status: 400 });
  }
  if (!content && !attachmentUrl) {
    return NextResponse.json(
      { error: "Vui lòng nhập nội dung bài làm hoặc đính kèm tệp/ảnh." },
      { status: 400 }
    );
  }

  const res = db
    .prepare(
      `INSERT INTO assignment_submissions
         (assignment_id, student_user_id, student_name, student_class, content, attachment_name, attachment_url, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted')`
    )
    .run(
      assignment.id,
      user?.id ?? null,
      studentName,
      studentClass,
      content,
      attachmentName,
      attachmentUrl
    );

  const submission = db
    .prepare("SELECT * FROM assignment_submissions WHERE id = ?")
    .get(Number(res.lastInsertRowid));

  return NextResponse.json({ submission }, { status: 201 });
}

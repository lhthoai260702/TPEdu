import { NextResponse } from "next/server";
import crypto from "crypto";
import path from "path";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkAssignmentClassroomAccess } from "@/lib/access-control";
import { uploadFile } from "@/lib/storage";

const ALLOWED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".txt",
  ".zip",
]);

const ALLOWED_MIME_TYPES = new Set([
  "",
  "application/octet-stream",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "application/zip",
  "application/x-zip-compressed",
]);

function hasValidMagicBytes(ext: string, buf: Buffer): boolean {
  if (buf.length < 4) return ext === ".txt";
  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case ".png":
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case ".gif":
      return buf.subarray(0, 4).toString("ascii") === "GIF8";
    case ".webp":
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case ".pdf":
      return buf.subarray(0, 4).toString("ascii") === "%PDF";
    case ".docx":
    case ".xlsx":
    case ".pptx":
    case ".zip":
      return buf[0] === 0x50 && buf[1] === 0x4b;
    default:
      return true;
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const db = await getDb();
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập tài khoản để nộp bài tập." },
      { status: 401 }
    );
  }

  const assignment = await db.get<{
    id: number;
    teacher_id: number;
    classroom_id: number | null;
    classroom_name: string | null;
  }>(
    `SELECT a.*, cl.name as classroom_name
     FROM assignments a
     LEFT JOIN classrooms cl ON cl.id = a.classroom_id
     WHERE a.share_code = ?`,
    code.trim().toUpperCase()
  );

  if (!assignment) {
    return NextResponse.json({ error: "Không tìm thấy bài tập." }, { status: 404 });
  }

  const access = await checkAssignmentClassroomAccess(db, assignment, user);
  if (!access.allowed) {
    return NextResponse.json(
      { error: "Bạn không thuộc lớp học được giao bài tập này." },
      { status: 403 }
    );
  }

  const contentType = request.headers.get("content-type") || "";
  const studentName = user.name;
  let studentClass = assignment.classroom_name || "";
  let content = "";
  let attachmentName = "";
  let attachmentUrl = "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    studentClass = String(formData.get("student_class") || studentClass).trim().slice(0, 100);
    content = String(formData.get("content") || "").trim();

    const file = formData.get("file");
    if (file && file instanceof File && file.size > 0) {
      if (file.size > 10 * 1024 * 1024) {
        return NextResponse.json({ error: "Tệp đính kèm tối đa 10MB." }, { status: 400 });
      }

      const ext = path.extname(file.name).toLowerCase();
      if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
        return NextResponse.json(
          {
            error:
              "Định dạng tệp không được hỗ trợ. Chỉ cho phép ảnh (JPG, PNG, WEBP, GIF), PDF, Word, Excel, PowerPoint, TXT hoặc ZIP.",
          },
          { status: 400 }
        );
      }

      const mimeType = (file.type || "").toLowerCase();
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return NextResponse.json(
          { error: "Loại tệp (MIME type) không hợp lệ." },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      if (!hasValidMagicBytes(ext, buffer)) {
        return NextResponse.json(
          { error: "Nội dung tệp không khớp với định dạng phần mở rộng." },
          { status: 400 }
        );
      }

      const filename = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`;
      attachmentName = path.basename(file.name).slice(0, 200);
      attachmentUrl = await uploadFile(filename, buffer, mimeType || undefined);
    }
  } else {
    const body = await request.json();
    studentClass = String(body.student_class || studentClass).trim().slice(0, 100);
    content = String(body.content || "").trim();
  }

  if (!content && !attachmentUrl) {
    return NextResponse.json(
      { error: "Vui lòng nhập nội dung bài làm hoặc đính kèm tệp/ảnh." },
      { status: 400 }
    );
  }

  const res = await db.run(
    `INSERT INTO assignment_submissions
       (assignment_id, student_user_id, student_name, student_class, content, attachment_name, attachment_url, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted')`,
    assignment.id,
    user.id,
    studentName,
    studentClass,
    content,
    attachmentName,
    attachmentUrl
  );

  const submission = await db.get(
    "SELECT * FROM assignment_submissions WHERE id = ?",
    Number(res.lastInsertRowid)
  );

  return NextResponse.json({ submission }, { status: 201 });
}

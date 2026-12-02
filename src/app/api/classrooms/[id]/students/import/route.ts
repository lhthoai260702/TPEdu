import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  buildStudentTemplateWorkbook,
  parseStudentsFromExcelBuffer,
} from "@/lib/excel-students";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_EXT = /\.(xls|xlsx|csv)$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const classroom = db
    .prepare("SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?")
    .get(Number(id), user.id);

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const buffer = buildStudentTemplateWorkbook();
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="mau-danh-sach-hoc-sinh.xlsx"',
    },
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = getDb();

  const classroom = db
    .prepare("SELECT id, name FROM classrooms WHERE id = ? AND teacher_id = ?")
    .get(classroomId, user.id) as { id: number; name: string } | undefined;

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const url = new URL(request.url);
  const isPreview = url.searchParams.get("preview") === "1";

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Vui lòng gửi file Excel dạng multipart/form-data." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "Vui lòng chọn file Excel." }, { status: 400 });
  }

  if (!ALLOWED_EXT.test(file.name)) {
    return NextResponse.json(
      { error: "Chỉ hỗ trợ định dạng file .xls, .xlsx hoặc .csv." },
      { status: 400 }
    );
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: "File quá lớn (tối đa 5MB)." },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  let parsed;
  try {
    parsed = parseStudentsFromExcelBuffer(buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Không thể đọc file Excel.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (parsed.students.length === 0) {
    return NextResponse.json(
      {
        error:
          "Không tìm thấy học sinh nào trong file Excel. Vui lòng kiểm tra lại cấu trúc cột (STT, Họ và tên, Tên đăng nhập, Mật khẩu).",
      },
      { status: 400 }
    );
  }

  const findUserByUsername = db.prepare(
    "SELECT id, role FROM users WHERE LOWER(email) = ?"
  );
  const findStudentInClassByUserOrEmail = db.prepare(
    "SELECT id FROM students WHERE classroom_id = ? AND ((user_id IS NOT NULL AND user_id = ?) OR (email != '' AND LOWER(email) = ?))"
  );
  const findStudentInClassByName = db.prepare(
    "SELECT id FROM students WHERE classroom_id = ? AND LOWER(full_name) = ? AND email = ''"
  );

  if (isPreview) {
    const seenUsernames = new Set<string>();
    const previewStudents = parsed.students.map((st) => {
      const usernameLower = st.username.trim().toLowerCase();
      let status: "new" | "existing_account" | "duplicate_in_class" | "duplicate_in_file" | "conflict_role" =
        "new";
      let note = "Tạo tài khoản mới";

      if (usernameLower) {
        if (seenUsernames.has(usernameLower)) {
          status = "duplicate_in_file";
          note = "Trùng tên đăng nhập trong file";
        } else {
          seenUsernames.add(usernameLower);
          const existingUser = findUserByUsername.get(usernameLower) as
            | { id: number; role: string }
            | undefined;

          if (existingUser && existingUser.role !== "student") {
            status = "conflict_role";
            note = "Tên đăng nhập thuộc tài khoản giáo viên/quản trị";
          } else {
            const inClass = findStudentInClassByUserOrEmail.get(
              classroomId,
              existingUser?.id ?? -1,
              usernameLower
            );
            if (inClass) {
              status = "duplicate_in_class";
              note = "Đã có trong lớp";
            } else if (existingUser) {
              status = "existing_account";
              note = "Liên kết tài khoản HS đã có";
            }
          }
        }
      } else {
        const inClass = findStudentInClassByName.get(
          classroomId,
          st.full_name.toLowerCase()
        );
        if (inClass) {
          status = "duplicate_in_class";
          note = "Đã có trong lớp";
        } else {
          note = "Thêm vào lớp (chưa có tài khoản)";
        }
      }

      return {
        rowNumber: st.rowNumber,
        full_name: st.full_name,
        username: st.username,
        password: st.password || (st.username ? "123456" : ""),
        student_code: st.student_code,
        status,
        note,
      };
    });

    return NextResponse.json({
      sheetName: parsed.sheetName,
      total: previewStudents.length,
      warnings: parsed.warnings,
      students: previewStudents,
    });
  }

  // Perform actual import in a transaction
  const insertUser = db.prepare(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'student')"
  );
  const insertStudent = db.prepare(
    "INSERT INTO students (classroom_id, user_id, student_code, full_name, email) VALUES (?, ?, ?, ?, ?)"
  );

  // Pre-compute password hashes outside or cached in a map so repeated passwords are fast
  const passwordHashCache = new Map<string, string>();
  function getPasswordHash(rawPassword: string): string {
    const pwd = rawPassword || "123456";
    let hashed = passwordHashCache.get(pwd);
    if (!hashed) {
      hashed = bcrypt.hashSync(pwd, 10);
      passwordHashCache.set(pwd, hashed);
    }
    return hashed;
  }

  let imported = 0;
  let accountsCreated = 0;
  let linkedExisting = 0;
  let skipped = 0;
  const errors: string[] = [];

  const runImport = db.transaction(() => {
    for (const st of parsed.students) {
      const fullName = st.full_name.trim();
      const rawUsername = st.username.trim();
      const usernameLower = rawUsername.toLowerCase();
      const studentCode = (st.student_code || rawUsername).trim();

      if (!fullName) {
        skipped++;
        continue;
      }

      if (usernameLower) {
        const existingUser = findUserByUsername.get(usernameLower) as
          | { id: number; role: string }
          | undefined;

        if (existingUser && existingUser.role !== "student") {
          errors.push(
            `Dòng ${st.rowNumber} (${fullName}): Tên đăng nhập "${rawUsername}" đã thuộc tài khoản ${existingUser.role}.`
          );
          skipped++;
          continue;
        }

        let userId: number;
        if (existingUser) {
          userId = existingUser.id;
        } else {
          const passwordHash = getPasswordHash(st.password);
          const userRes = insertUser.run(fullName, usernameLower, passwordHash);
          userId = Number(userRes.lastInsertRowid);
          accountsCreated++;
        }

        const alreadyInClass = findStudentInClassByUserOrEmail.get(
          classroomId,
          userId,
          usernameLower
        );
        if (alreadyInClass) {
          skipped++;
          continue;
        }

        insertStudent.run(classroomId, userId, studentCode, fullName, usernameLower);
        if (existingUser) {
          linkedExisting++;
        }
        imported++;
      } else {
        const alreadyInClass = findStudentInClassByName.get(
          classroomId,
          fullName.toLowerCase()
        );
        if (alreadyInClass) {
          skipped++;
          continue;
        }

        insertStudent.run(classroomId, null, studentCode, fullName, "");
        imported++;
      }
    }
  });

  runImport();

  return NextResponse.json(
    {
      ok: true,
      imported,
      accountsCreated,
      linkedExisting,
      skipped,
      total: parsed.students.length,
      errors,
      warnings: parsed.warnings,
    },
    { status: 201 }
  );
}

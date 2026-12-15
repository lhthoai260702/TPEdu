import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/password-hash";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import { encryptPasswordForVault } from "@/lib/password-vault";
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
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền nhập danh sách học sinh." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const db = await getDb();
  const classroom = await db.get("SELECT id FROM classrooms WHERE id = ?", Number(id));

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
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên mới có quyền nhập danh sách học sinh." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  const classroom = await db.get<{ id: number; name: string }>(
    "SELECT id, name FROM classrooms WHERE id = ?",
    classroomId
  );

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

  // Batch-load existing users & current class roster in 2 queries instead of 2N-4N per-row queries
  const uniqueUsernames = Array.from(
    new Set(
      parsed.students
        .map((st) => st.username.trim().toLowerCase())
        .filter((u) => u.length > 0)
    )
  );

  const existingUsersByEmail = new Map<string, { id: number; role: string }>();
  const chunkSize = 400;
  const userLookupPromises: Promise<Array<{ id: number; email: string; role: string }>>[] = [];
  for (let i = 0; i < uniqueUsernames.length; i += chunkSize) {
    const chunk = uniqueUsernames.slice(i, i + chunkSize);
    userLookupPromises.push(
      db.all<{ id: number; email: string; role: string }>(
        `SELECT id, email, role FROM users WHERE email IN (${chunk.map(() => "?").join(",")})`,
        ...chunk
      )
    );
  }

  const [existingClassStudents, ...userChunks] = await Promise.all([
    db.all<{ id: number; user_id: number | null; email: string; full_name: string }>(
      "SELECT id, user_id, COALESCE(email, '') as email, full_name FROM students WHERE classroom_id = ?",
      classroomId
    ),
    ...userLookupPromises,
  ]);

  for (const chunkRows of userChunks) {
    for (const u of chunkRows) {
      existingUsersByEmail.set(u.email.trim().toLowerCase(), { id: u.id, role: u.role });
    }
  }

  const classUserIds = new Set<number>();
  const classEmails = new Set<string>();
  const classNoEmailNames = new Set<string>();
  for (const s of existingClassStudents) {
    if (s.user_id !== null) classUserIds.add(s.user_id);
    const em = s.email.trim().toLowerCase();
    if (em) {
      classEmails.add(em);
    } else {
      classNoEmailNames.add(s.full_name.trim().toLowerCase());
    }
  }

  if (isPreview) {
    const seenUsernames = new Set<string>();
    const previewStudents = [];
    for (const st of parsed.students) {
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
          const existingUser = existingUsersByEmail.get(usernameLower);

          if (existingUser && existingUser.role !== "student") {
            status = "conflict_role";
            note = "Tên đăng nhập thuộc tài khoản giáo viên/quản trị";
          } else {
            const inClass =
              (existingUser && classUserIds.has(existingUser.id)) ||
              classEmails.has(usernameLower);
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
        if (classNoEmailNames.has(st.full_name.trim().toLowerCase())) {
          status = "duplicate_in_class";
          note = "Đã có trong lớp";
        } else {
          note = "Thêm vào lớp (chưa có tài khoản)";
        }
      }

      previewStudents.push({
        rowNumber: st.rowNumber,
        full_name: st.full_name,
        username: st.username,
        password: st.password || (st.username ? "123456" : ""),
        student_code: st.student_code,
        status,
        note,
      });
    }

    return NextResponse.json({
      sheetName: parsed.sheetName,
      total: previewStudents.length,
      warnings: parsed.warnings,
      students: previewStudents,
    });
  }

  // Perform actual import in a transaction
  const insertUserSql =
    "INSERT INTO users (name, email, password_hash, password_encrypted, role) VALUES (?, ?, ?, ?, 'student')";
  const insertStudentSql =
    "INSERT INTO students (classroom_id, user_id, student_code, full_name, email) VALUES (?, ?, ?, ?, ?)";

  // Pre-compute a UNIQUE salted PBKDF2 hash per new student outside the DB transaction
  const newUsernamesToHash = new Map<string, string>();
  for (const st of parsed.students) {
    const fullName = st.full_name.trim();
    const usernameLower = st.username.trim().toLowerCase();
    if (!fullName || !usernameLower) continue;
    if (existingUsersByEmail.has(usernameLower) || newUsernamesToHash.has(usernameLower)) continue;
    newUsernamesToHash.set(usernameLower, st.password || "123456");
  }

  const precomputedHashes = new Map<string, { hash: string; encrypted: string }>();
  const hashEntries = Array.from(newUsernamesToHash.entries());
  const HASH_BATCH = 20;
  for (let i = 0; i < hashEntries.length; i += HASH_BATCH) {
    const batch = hashEntries.slice(i, i + HASH_BATCH);
    const results = await Promise.all(
      batch.map(async ([usernameLower, rawPwd]) => ({
        usernameLower,
        hash: await hashPassword(rawPwd),
        encrypted: encryptPasswordForVault(rawPwd),
      }))
    );
    for (const r of results) {
      precomputedHashes.set(r.usernameLower, { hash: r.hash, encrypted: r.encrypted });
    }
  }

  let imported = 0;
  let accountsCreated = 0;
  let linkedExisting = 0;
  let skipped = 0;
  const errors: string[] = [];

  await db.transaction(async (tx) => {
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
        const existingUser = existingUsersByEmail.get(usernameLower);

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
          const creds = precomputedHashes.get(usernameLower) ?? {
            hash: await hashPassword(st.password || "123456"),
            encrypted: encryptPasswordForVault(st.password || "123456"),
          };
          const userRes = await tx.run(
            insertUserSql,
            fullName,
            usernameLower,
            creds.hash,
            creds.encrypted
          );
          userId = Number(userRes.lastInsertRowid);
          existingUsersByEmail.set(usernameLower, { id: userId, role: "student" });
          accountsCreated++;
        }

        if (classUserIds.has(userId) || classEmails.has(usernameLower)) {
          skipped++;
          continue;
        }

        await tx.run(insertStudentSql, classroomId, userId, studentCode, fullName, usernameLower);
        classUserIds.add(userId);
        classEmails.add(usernameLower);
        if (existingUser) {
          linkedExisting++;
        }
        imported++;
      } else {
        const nameLower = fullName.toLowerCase();
        if (classNoEmailNames.has(nameLower)) {
          skipped++;
          continue;
        }

        await tx.run(insertStudentSql, classroomId, null, studentCode, fullName, "");
        classNoEmailNames.add(nameLower);
        imported++;
      }
    }
  });

  await recordAuditLog(db, {
    actor: user,
    action: "student.import",
    entityType: "student",
    entityId: classroomId,
    entityTitle: classroom.name,
    summary: `Nhập Excel ${imported} học sinh vào lớp ${classroom.name} (tạo mới ${accountsCreated} tài khoản).`,
    details: { classroom_id: classroomId, imported, accountsCreated, linkedExisting, skipped },
  });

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

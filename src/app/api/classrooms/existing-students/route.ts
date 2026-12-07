import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";

export interface ExistingStudentPickerItem {
  selection_key: string;
  source_type: "student" | "user";
  id: number;
  student_id: number | null;
  classroom_id: number;
  classroom_name: string;
  classroom_grade: string;
  is_unassigned: boolean;
  user_id: number | null;
  student_code: string;
  full_name: string;
  email: string;
  already_in_target: boolean;
}

/**
 * Lists all existing students across the system (including students in any classroom
 * AND student user accounts not belonging to any classroom) so Admin can add any of them
 * into a target classroom without creating duplicate accounts.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const url = new URL(request.url);
  const rawSource = String(url.searchParams.get("sourceClassroomId") || "0").trim();
  const onlyUnassigned = rawSource === "-1" || rawSource === "unassigned";
  const sourceClassroomId = onlyUnassigned ? -1 : Number(rawSource || 0);
  const excludeClassroomId = Number(url.searchParams.get("excludeClassroomId") || 0);
  const grade = onlyUnassigned ? "" : String(url.searchParams.get("grade") || "").trim();
  const q = String(url.searchParams.get("q") || "").trim().toLowerCase();

  const db = await getDb();

  // Check which students are already enrolled in excludeClassroomId
  const alreadyUserIds = new Set<number>();
  const alreadyEmails = new Set<string>();
  const alreadyNameCode = new Set<string>();

  if (excludeClassroomId > 0) {
    const existingInTarget = await db.all<{
      user_id: number | null;
      email: string;
      full_name: string;
      student_code: string;
    }>(
      "SELECT user_id, email, full_name, student_code FROM students WHERE classroom_id = ?",
      excludeClassroomId
    );
    for (const ex of existingInTarget) {
      if (ex.user_id) alreadyUserIds.add(ex.user_id);
      if (ex.email?.trim()) alreadyEmails.add(ex.email.trim().toLowerCase());
      alreadyNameCode.add(
        `${ex.full_name.trim().toLowerCase()}|${(ex.student_code || "").trim().toLowerCase()}`
      );
    }
  }

  const isAlreadyInTarget = (
    userId: number | null,
    email: string,
    fullName: string,
    studentCode: string
  ) => {
    const emailLower = (email || "").trim().toLowerCase();
    const key = `${fullName.trim().toLowerCase()}|${(studentCode || "").trim().toLowerCase()}`;
    return (
      (userId !== null && alreadyUserIds.has(userId)) ||
      (emailLower !== "" && alreadyEmails.has(emailLower)) ||
      alreadyNameCode.has(key)
    );
  };

  const results: ExistingStudentPickerItem[] = [];

  // 1. Students enrolled in classrooms (skip when filtering exclusively for unassigned students)
  if (!onlyUnassigned) {
    const conditions: string[] = ["1=1"];
    const params: (string | number)[] = [];

    if (sourceClassroomId > 0) {
      conditions.push("s.classroom_id = ?");
      params.push(sourceClassroomId);
    }
    if (grade) {
      conditions.push("cl.grade = ?");
      params.push(grade);
    }
    if (q) {
      conditions.push(
        "(LOWER(s.full_name) LIKE ? OR LOWER(COALESCE(s.student_code, '')) LIKE ? OR LOWER(COALESCE(s.email, '')) LIKE ? OR LOWER(COALESCE(cl.name, '')) LIKE ?)"
      );
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const rows = await db.all<{
      id: number;
      classroom_id: number;
      classroom_name: string | null;
      classroom_grade: string | null;
      user_id: number | null;
      student_code: string;
      full_name: string;
      email: string;
    }>(
      `SELECT s.id, s.classroom_id, cl.name as classroom_name, cl.grade as classroom_grade,
              s.user_id, s.student_code, s.full_name, s.email
       FROM students s
       LEFT JOIN classrooms cl ON cl.id = s.classroom_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY COALESCE(cl.name, '') ASC, s.full_name ASC`,
      ...params
    );

    // Deduplicate students who belong to multiple classrooms when browsing all classrooms
    const dedupMap = new Map<string, ExistingStudentPickerItem & { _classNames: Set<string> }>();

    for (const r of rows) {
      const emailLower = (r.email || "").trim().toLowerCase();
      const dedupKey =
        sourceClassroomId > 0
          ? `row:${r.id}`
          : r.user_id !== null
            ? `u:${r.user_id}`
            : emailLower
              ? `e:${emailLower}`
              : `nc:${r.full_name.trim().toLowerCase()}|${(r.student_code || "").trim().toLowerCase()}`;

      const clsName = r.classroom_name || "Chưa thuộc lớp nào";
      const existing = dedupMap.get(dedupKey);
      if (existing) {
        if (r.classroom_name) {
          existing._classNames.add(r.classroom_name);
          existing.classroom_name = Array.from(existing._classNames).join(", ");
          existing.is_unassigned = false;
        }
        continue;
      }

      const classSet = new Set<string>();
      if (r.classroom_name) classSet.add(r.classroom_name);

      dedupMap.set(dedupKey, {
        selection_key: `student:${r.id}`,
        source_type: "student",
        id: r.id,
        student_id: r.id,
        classroom_id: r.classroom_id,
        classroom_name: clsName,
        classroom_grade: r.classroom_grade || "",
        is_unassigned: !r.classroom_name,
        user_id: r.user_id,
        student_code: r.student_code || "",
        full_name: r.full_name,
        email: r.email || "",
        already_in_target: isAlreadyInTarget(r.user_id, r.email, r.full_name, r.student_code),
        _classNames: classSet,
      });
    }

    for (const item of dedupMap.values()) {
      const { _classNames: _, ...clean } = item;
      results.push(clean);
    }
  }

  // 2. Student accounts in `users` who do NOT belong to any classroom
  const allUnassignedUsers = await db.all<{
    user_id: number;
    full_name: string;
    email: string;
  }>(
    `SELECT u.id as user_id, u.name as full_name, u.email
     FROM users u
     WHERE u.role = 'student'
       AND NOT EXISTS (
         SELECT 1 FROM students s
         JOIN classrooms cl ON cl.id = s.classroom_id
         WHERE s.user_id = u.id
            OR (s.user_id IS NULL AND TRIM(COALESCE(s.email, '')) != '' AND LOWER(s.email) = LOWER(u.email))
       )
     ORDER BY u.name ASC`
  );

  const includeUnassigned = onlyUnassigned || (sourceClassroomId === 0 && !grade);
  if (includeUnassigned) {
    const existingUserIdSet = new Set(
      results.map((r) => r.user_id).filter((id): id is number => id !== null)
    );
    for (const u of allUnassignedUsers) {
      if (existingUserIdSet.has(u.user_id)) continue;
      if (q) {
        const matchName = (u.full_name || "").toLowerCase().includes(q);
        const matchEmail = (u.email || "").toLowerCase().includes(q);
        const matchLabel = "chưa thuộc lớp nào".includes(q);
        if (!matchName && !matchEmail && !matchLabel) continue;
      }

      results.push({
        selection_key: `user:${u.user_id}`,
        source_type: "user",
        id: -u.user_id,
        student_id: null,
        classroom_id: 0,
        classroom_name: "Chưa thuộc lớp nào",
        classroom_grade: "",
        is_unassigned: true,
        user_id: u.user_id,
        student_code: "",
        full_name: u.full_name,
        email: u.email || "",
        already_in_target: isAlreadyInTarget(u.user_id, u.email, u.full_name, ""),
      });
    }
  }

  const sourceClassrooms = await db.all<{
    id: number;
    name: string;
    grade: string;
    academic_year: string;
    class_type: string;
  }>(
    `SELECT id, name, grade, academic_year, COALESCE(class_type, 'regular') as class_type
     FROM classrooms
     ${excludeClassroomId > 0 ? "WHERE id != ?" : ""}
     ORDER BY CASE WHEN COALESCE(class_type, 'regular') = 'regular' THEN 0 ELSE 1 END ASC,
              grade ASC, name ASC`,
    ...(excludeClassroomId > 0 ? [excludeClassroomId] : [])
  );

  return NextResponse.json({
    students: results,
    sourceClassrooms,
    unassigned_count: allUnassignedUsers.length,
  });
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";

/**
 * Lists existing students across classrooms so Admin can pick existing students
 * into a graduation review class (or another class) without creating duplicate accounts.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const url = new URL(request.url);
  const sourceClassroomId = Number(url.searchParams.get("sourceClassroomId") || 0);
  const excludeClassroomId = Number(url.searchParams.get("excludeClassroomId") || 0);
  const grade = String(url.searchParams.get("grade") || "").trim();
  const q = String(url.searchParams.get("q") || "").trim().toLowerCase();

  const db = await getDb();

  const conditions: string[] = ["COALESCE(cl.class_type, 'regular') = 'regular'"];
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
      "(LOWER(s.full_name) LIKE ? OR LOWER(COALESCE(s.student_code, '')) LIKE ? OR LOWER(COALESCE(s.email, '')) LIKE ? OR LOWER(cl.name) LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  const rows = await db.all<{
    id: number;
    classroom_id: number;
    classroom_name: string;
    classroom_grade: string;
    user_id: number | null;
    student_code: string;
    full_name: string;
    email: string;
  }>(
    `SELECT s.id, s.classroom_id, cl.name as classroom_name, cl.grade as classroom_grade,
            s.user_id, s.student_code, s.full_name, s.email
     FROM students s
     JOIN classrooms cl ON cl.id = s.classroom_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY cl.name ASC, s.full_name ASC`,
    ...params
  );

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

  const students = rows.map((r) => {
    const emailLower = (r.email || "").trim().toLowerCase();
    const key = `${r.full_name.trim().toLowerCase()}|${(r.student_code || "").trim().toLowerCase()}`;
    const alreadyInTarget =
      (r.user_id !== null && alreadyUserIds.has(r.user_id)) ||
      (emailLower !== "" && alreadyEmails.has(emailLower)) ||
      alreadyNameCode.has(key);
    return {
      ...r,
      already_in_target: alreadyInTarget,
    };
  });

  const sourceClassrooms = await db.all<{ id: number; name: string; grade: string; academic_year: string }>(
    `SELECT id, name, grade, academic_year
     FROM classrooms
     WHERE COALESCE(class_type, 'regular') = 'regular'
     ORDER BY grade ASC, name ASC`
  );

  return NextResponse.json({ students, sourceClassrooms });
}

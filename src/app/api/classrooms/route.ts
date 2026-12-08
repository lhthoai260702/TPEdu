import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { generateCode, getCurrentUser, isAdminRole } from "@/lib/auth";
import {
  DEFAULT_ACADEMIC_YEAR,
  DEFAULT_THPT_SUBJECTS,
  isValidAcademicYear,
  isValidGrade,
  type ClassroomType,
} from "@/lib/classroom-constants";
import {
  buildTeacherSubjectFilterSql,
  getTeacherAccessibleClassrooms,
} from "@/lib/classroom-access";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();

  // Admin & SuperAdmin: full list of all classrooms, subjects, assigned teachers, and teacher directory
  if (isAdminRole(user.role)) {
    const [rawClassrooms, allSubjects, allReviewTeachers, teachers] = await Promise.all([
      db.all<{
        id: number;
        teacher_id: number;
        name: string;
        grade: string;
        academic_year: string;
        join_code: string;
        class_type: ClassroomType;
        created_at: string;
        student_count: number;
        exam_count: number;
        assignment_count: number;
      }>(
        `SELECT cl.id, cl.teacher_id, cl.name, cl.grade, cl.academic_year, cl.join_code,
                COALESCE(cl.class_type, 'regular') as class_type, cl.created_at,
                (SELECT COUNT(*) FROM students s WHERE s.classroom_id = cl.id) as student_count,
                (SELECT COUNT(DISTINCT e.id)
                 FROM exams e
                 LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
                 WHERE e.classroom_id = cl.id OR ec.classroom_id = cl.id
                ) as exam_count,
                (SELECT COUNT(*) FROM assignments a WHERE a.classroom_id = cl.id) as assignment_count
         FROM classrooms cl
         ORDER BY cl.id DESC`
      ),
      db.all<{
        id: number;
        classroom_id: number;
        name: string;
        teacher_id: number | null;
        is_default: number;
        teacher_name: string | null;
        teacher_email: string | null;
      }>(
        `SELECT cs.id, cs.classroom_id, cs.name, cs.teacher_id, cs.is_default,
                u.name as teacher_name, u.email as teacher_email
         FROM classroom_subjects cs
         LEFT JOIN users u ON u.id = cs.teacher_id
         ORDER BY cs.id ASC`
      ),
      db.all<{
        classroom_id: number;
        teacher_id: number;
        teacher_name: string;
        teacher_email: string;
      }>(
        `SELECT ct.classroom_id, ct.teacher_id, u.name as teacher_name, u.email as teacher_email
         FROM classroom_teachers ct
         JOIN users u ON u.id = ct.teacher_id
         ORDER BY u.name ASC`
      ),
      db.all<{ id: number; name: string; email: string }>(
        `SELECT id, name, email FROM users WHERE role = 'teacher' ORDER BY name ASC`
      ),
    ]);

    const subjectsByClass = new Map<number, typeof allSubjects>();
    for (const s of allSubjects) {
      const list = subjectsByClass.get(s.classroom_id) || [];
      list.push(s);
      subjectsByClass.set(s.classroom_id, list);
    }

    const reviewTeachersByClass = new Map<
      number,
      Array<{ id: number; name: string; email: string }>
    >();
    for (const rt of allReviewTeachers) {
      const list = reviewTeachersByClass.get(rt.classroom_id) || [];
      list.push({ id: rt.teacher_id, name: rt.teacher_name, email: rt.teacher_email });
      reviewTeachersByClass.set(rt.classroom_id, list);
    }

    const classrooms = rawClassrooms.map((cl) => ({
      ...cl,
      subjects: subjectsByClass.get(cl.id) || [],
      review_teachers: reviewTeachersByClass.get(cl.id) || [],
    }));

    return NextResponse.json({ classrooms, teachers, activeQuizGames: [] });
  }

  // Teacher: only classrooms where they are assigned (subject in regular class, or teacher in review class)
  if (user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.classes && !user.permissions.exams && !user.permissions.assignments) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const now = Date.now();
  await db.run(
    "UPDATE quiz_games SET status = 'finished' WHERE teacher_id = ? AND status = 'active' AND COALESCE(control_mode, 'auto') != 'teacher' AND ends_at <= ?",
    user.id,
    now
  );

  const accessibleClassrooms = await getTeacherAccessibleClassrooms(db, user.id);

  const activeQuizGames = await db.all(
    `SELECT g.id, g.classroom_id, g.title, g.code, g.duration_minutes, g.ends_at,
            g.subject_name, cl.name as classroom_name,
            (SELECT COUNT(*) FROM quiz_game_participants p WHERE p.game_id = g.id) as participant_count
     FROM quiz_games g
     JOIN classrooms cl ON cl.id = g.classroom_id
     WHERE g.teacher_id = ? AND g.status = 'active'
     ORDER BY g.id DESC`,
    user.id
  );

  const classrooms = await Promise.all(
    accessibleClassrooms.map(async (cl) => {
      const examFilter = buildTeacherSubjectFilterSql(
        "e",
        cl.class_type,
        cl.assigned_subjects,
        user.id
      );
      const assignFilter = buildTeacherSubjectFilterSql(
        "a",
        cl.class_type,
        cl.assigned_subjects,
        user.id
      );

      const [studentCountRow, examCountRow, assignCountRow, examStats, activeQuiz] =
        await Promise.all([
          db.get<{ cnt: number }>(
            "SELECT COUNT(*) as cnt FROM students WHERE classroom_id = ?",
            cl.id
          ),
          db.get<{ cnt: number }>(
            `SELECT COUNT(DISTINCT e.id) as cnt
             FROM exams e
             LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
             WHERE (e.classroom_id = ? OR ec.classroom_id = ?)
               AND ${examFilter.clause}`,
            cl.id,
            cl.id,
            ...examFilter.params
          ),
          db.get<{ cnt: number }>(
            `SELECT COUNT(*) as cnt
             FROM assignments a
             WHERE a.classroom_id = ?
               AND ${assignFilter.clause}`,
            cl.id,
            ...assignFilter.params
          ),
          db.get<{ submission_count: number; avg_score: number | null }>(
            `SELECT COUNT(*) as submission_count,
                    ROUND(AVG(sub.score), 2) as avg_score
             FROM exam_submissions sub
             JOIN exams e ON e.id = sub.exam_id
             LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id AND ec.classroom_id = ?
             WHERE (e.classroom_id = ? OR ec.classroom_id IS NOT NULL)
               AND ${examFilter.clause}
               AND (
                 LOWER(TRIM(COALESCE(sub.student_class, ''))) = LOWER(TRIM(?))
                 OR sub.student_user_id IN (
                   SELECT s.user_id FROM students s WHERE s.classroom_id = ? AND s.user_id IS NOT NULL
                 )
               )`,
            cl.id,
            cl.id,
            ...examFilter.params,
            cl.name,
            cl.id
          ),
          db.get<{ code: string; title: string }>(
            `SELECT g.code, g.title
             FROM quiz_games g
             WHERE g.classroom_id = ? AND g.teacher_id = ? AND g.status = 'active'
             ORDER BY g.id DESC LIMIT 1`,
            cl.id,
            user.id
          ),
        ]);

      return {
        ...cl,
        student_count: studentCountRow?.cnt ?? 0,
        exam_count: examCountRow?.cnt ?? 0,
        assignment_count: assignCountRow?.cnt ?? 0,
        exam_submission_count: examStats?.submission_count ?? 0,
        avg_exam_score: examStats?.avg_score ?? null,
        active_quiz_code: activeQuiz?.code ?? null,
        active_quiz_title: activeQuiz?.title ?? null,
      };
    })
  );

  return NextResponse.json({ classrooms, activeQuizGames });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminRole(user.role)) {
    return NextResponse.json(
      { error: "Chỉ Quản trị viên (Admin / Super Admin) mới có quyền tạo lớp học." },
      { status: 403 }
    );
  }

  const body = await request.json();
  const name = String(body.name || "").trim();
  const grade = String(body.grade || "").trim();
  const academicYear = String(body.academic_year || DEFAULT_ACADEMIC_YEAR).trim();
  const classType: ClassroomType = body.class_type === "review" ? "review" : "regular";
  const teacherIds: number[] = Array.isArray(body.teacher_ids)
    ? body.teacher_ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
    : [];

  if (!name) {
    return NextResponse.json({ error: "Tên lớp học không được để trống." }, { status: 400 });
  }
  if (!isValidGrade(grade)) {
    return NextResponse.json(
      { error: "Vui lòng chọn khối hợp lệ (Khối 10, Khối 11, Khối 12)." },
      { status: 400 }
    );
  }
  if (!isValidAcademicYear(academicYear)) {
    return NextResponse.json(
      { error: "Vui lòng chọn năm học hợp lệ từ danh sách." },
      { status: 400 }
    );
  }

  const db = await getDb();

  // Prevent duplicate classroom name within the same academic year
  const existing = await db.get<{ id: number }>(
    "SELECT id FROM classrooms WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND academic_year = ?",
    name,
    academicYear
  );
  if (existing) {
    return NextResponse.json(
      { error: `Lớp "${name}" trong năm học ${academicYear} đã tồn tại.` },
      { status: 409 }
    );
  }

  let joinCode = generateCode("", 6);
  while (await db.get("SELECT id FROM classrooms WHERE join_code = ?", joinCode)) {
    joinCode = generateCode("", 6);
  }

  const createdId = await db.transaction(async (tx) => {
    const res = await tx.run(
      "INSERT INTO classrooms (teacher_id, name, grade, academic_year, join_code, class_type) VALUES (?, ?, ?, ?, ?, ?)",
      user.id,
      name,
      grade,
      academicYear,
      joinCode,
      classType
    );
    const classroomId = Number(res.lastInsertRowid);

    if (classType === "regular") {
      for (const subj of DEFAULT_THPT_SUBJECTS) {
        await tx.run(
          "INSERT OR IGNORE INTO classroom_subjects (classroom_id, name, is_default) VALUES (?, ?, 1)",
          classroomId,
          subj
        );
      }
    } else if (teacherIds.length > 0) {
      for (const tid of teacherIds) {
        const t = await tx.get<{ id: number }>(
          "SELECT id FROM users WHERE id = ? AND role = 'teacher'",
          tid
        );
        if (t) {
          await tx.run(
            "INSERT OR IGNORE INTO classroom_teachers (classroom_id, teacher_id) VALUES (?, ?)",
            classroomId,
            tid
          );
        }
      }
    }

    return classroomId;
  });

  const classroom = await db.get("SELECT * FROM classrooms WHERE id = ?", createdId);
  const subjects =
    classType === "regular"
      ? await db.all(
          `SELECT cs.id, cs.classroom_id, cs.name, cs.teacher_id, cs.is_default,
                  u.name as teacher_name, u.email as teacher_email
           FROM classroom_subjects cs
           LEFT JOIN users u ON u.id = cs.teacher_id
           WHERE cs.classroom_id = ?
           ORDER BY cs.id ASC`,
          createdId
        )
      : [];
  const reviewTeachers =
    classType === "review"
      ? await db.all(
          `SELECT u.id, u.name, u.email
           FROM classroom_teachers ct
           JOIN users u ON u.id = ct.teacher_id
           WHERE ct.classroom_id = ?
           ORDER BY u.name ASC`,
          createdId
        )
      : [];

  await recordAuditLog(db, {
    actor: user,
    action: "classroom.create",
    entityType: "classroom",
    entityId: createdId,
    entityTitle: name,
    summary: `Tạo lớp học "${name}" (${grade} · ${academicYear}).`,
    details: { class_type: classType, grade, academic_year: academicYear },
  });

  return NextResponse.json(
    {
      classroom: {
        ...classroom,
        student_count: 0,
        exam_count: 0,
        assignment_count: 0,
        subjects,
        review_teachers: reviewTeachers,
      },
    },
    { status: 201 }
  );
}

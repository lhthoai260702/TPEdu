import type { DbExecutor } from "./db";
import type { AuthUser } from "./auth";

export interface ClassroomAccessResult {
  allowed: boolean;
  matchedClassName: string | null;
}

/**
 * Checks whether `user` is allowed to access/submit an exam.
 * - The exam's owning teacher is always allowed (for preview/testing).
 * - If the exam is assigned to one or more classrooms (via `exam_classrooms` or `exams.classroom_id`),
 *   only students enrolled in at least one of those classrooms are allowed.
 * - If the exam has no classroom assigned (open exam), any authenticated user is allowed.
 */
export async function checkExamClassroomAccess(
  db: DbExecutor,
  exam: { id: number; teacher_id: number; classroom_id: number | null },
  user: AuthUser
): Promise<ClassroomAccessResult> {
  if (user.role === "teacher" && exam.teacher_id === user.id) {
    return { allowed: true, matchedClassName: null };
  }

  const assignedCountRow = await db.get<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM (
       SELECT classroom_id FROM exam_classrooms WHERE exam_id = ?
       UNION
       SELECT classroom_id FROM exams WHERE id = ? AND classroom_id IS NOT NULL
     )`,
    exam.id,
    exam.id
  );

  if ((assignedCountRow?.cnt ?? 0) === 0) {
    return { allowed: true, matchedClassName: null };
  }

  const matchedClass = await db.get<{ name: string }>(
    `SELECT cl.name
     FROM students s
     JOIN classrooms cl ON cl.id = s.classroom_id
     LEFT JOIN exam_classrooms ec ON ec.classroom_id = cl.id AND ec.exam_id = ?
     WHERE (s.user_id = ? OR (s.user_id IS NULL AND LOWER(s.email) = LOWER(?)))
       AND (ec.exam_id IS NOT NULL OR cl.id = ?)
     LIMIT 1`,
    exam.id,
    user.id,
    user.email,
    exam.classroom_id ?? -1
  );

  if (!matchedClass) {
    return { allowed: false, matchedClassName: null };
  }

  return { allowed: true, matchedClassName: matchedClass.name };
}

/**
 * Checks whether `user` is allowed to access/submit an assignment.
 * - The assignment's owning teacher is always allowed.
 * - If `assignment.classroom_id` is set, only students enrolled in that classroom are allowed.
 * - Otherwise any authenticated user is allowed.
 */
export async function checkAssignmentClassroomAccess(
  db: DbExecutor,
  assignment: { teacher_id: number; classroom_id: number | null },
  user: AuthUser
): Promise<ClassroomAccessResult> {
  if (user.role === "teacher" && assignment.teacher_id === user.id) {
    return { allowed: true, matchedClassName: null };
  }

  if (!assignment.classroom_id) {
    return { allowed: true, matchedClassName: null };
  }

  const matchedClass = await db.get<{ name: string }>(
    `SELECT cl.name
     FROM students s
     JOIN classrooms cl ON cl.id = s.classroom_id
     WHERE s.classroom_id = ?
       AND (s.user_id = ? OR (s.user_id IS NULL AND LOWER(s.email) = LOWER(?)))
     LIMIT 1`,
    assignment.classroom_id,
    user.id,
    user.email
  );

  if (!matchedClass) {
    return { allowed: false, matchedClassName: null };
  }

  return { allowed: true, matchedClassName: matchedClass.name };
}

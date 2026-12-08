import type { DbExecutor } from "./db";
import type { ClassroomType } from "./classroom-constants";

export interface AssignedSubject {
  id: number;
  classroom_id: number;
  name: string;
  teacher_id: number | null;
}

export interface AccessibleClassroomRow {
  id: number;
  teacher_id: number;
  name: string;
  grade: string;
  academic_year: string;
  join_code: string;
  class_type: ClassroomType;
  created_at: string;
  assigned_subjects: AssignedSubject[];
}

/**
 * Returns all classrooms a teacher is assigned to:
 * - Regular classrooms where the teacher is assigned to at least one subject in `classroom_subjects`
 * - Review classrooms where the teacher is listed in `classroom_teachers`
 */
export async function getTeacherAccessibleClassrooms(
  db: DbExecutor,
  teacherId: number
): Promise<AccessibleClassroomRow[]> {
  const classrooms = await db.all<{
    id: number;
    teacher_id: number;
    name: string;
    grade: string;
    academic_year: string;
    join_code: string;
    class_type: ClassroomType;
    created_at: string;
  }>(
    `SELECT DISTINCT cl.id, cl.teacher_id, cl.name, cl.grade, cl.academic_year, cl.join_code,
            COALESCE(cl.class_type, 'regular') as class_type, cl.created_at
     FROM classrooms cl
     LEFT JOIN classroom_subjects cs
       ON cs.classroom_id = cl.id AND cs.teacher_id = ?
     LEFT JOIN classroom_teachers ct
       ON ct.classroom_id = cl.id AND ct.teacher_id = ?
     WHERE (COALESCE(cl.class_type, 'regular') = 'regular' AND cs.id IS NOT NULL)
        OR (COALESCE(cl.class_type, 'regular') = 'review' AND ct.teacher_id IS NOT NULL)
     ORDER BY cl.id DESC`,
    teacherId,
    teacherId
  );

  if (classrooms.length === 0) return [];

  const classIds = classrooms.map((c) => c.id);
  const placeholders = classIds.map(() => "?").join(",");

  const subjects = await db.all<AssignedSubject>(
    `SELECT id, classroom_id, name, teacher_id
     FROM classroom_subjects
     WHERE classroom_id IN (${placeholders}) AND teacher_id = ?
     ORDER BY id ASC`,
    ...classIds,
    teacherId
  );

  const byClass = new Map<number, AssignedSubject[]>();
  for (const s of subjects) {
    const list = byClass.get(s.classroom_id) || [];
    list.push(s);
    byClass.set(s.classroom_id, list);
  }

  return classrooms.map((cl) => ({
    ...cl,
    assigned_subjects: byClass.get(cl.id) || [],
  }));
}

export interface SchoolRegularClassroomRow {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
  class_type: ClassroomType;
}

/**
 * Returns all regular classrooms across the school (for teachers with `school_exams` permission).
 */
export async function getSchoolRegularClassrooms(
  db: DbExecutor
): Promise<SchoolRegularClassroomRow[]> {
  const rows = await db.all<SchoolRegularClassroomRow>(
    `SELECT id, name, grade, academic_year, COALESCE(class_type, 'regular') as class_type
     FROM classrooms
     WHERE COALESCE(class_type, 'regular') = 'regular'
     ORDER BY grade ASC, name ASC`
  );
  return rows.sort((a, b) => {
    const g = (a.grade || "").localeCompare(b.grade || "", "vi");
    return g !== 0 ? g : a.name.localeCompare(b.name, "vi");
  });
}

/**
 * Checks whether a teacher has access to a specific classroom.
 * Returns the classroom row + assigned subjects, or null if not assigned.
 */
export async function getTeacherClassroomAccess(
  db: DbExecutor,
  classroomId: number,
  teacherId: number
): Promise<AccessibleClassroomRow | null> {
  const cl = await db.get<{
    id: number;
    teacher_id: number;
    name: string;
    grade: string;
    academic_year: string;
    join_code: string;
    class_type: ClassroomType;
    created_at: string;
  }>(
    `SELECT id, teacher_id, name, grade, academic_year, join_code,
            COALESCE(class_type, 'regular') as class_type, created_at
     FROM classrooms
     WHERE id = ?`,
    classroomId
  );

  if (!cl) return null;

  if (cl.class_type === "review") {
    const assigned = await db.get<{ teacher_id: number }>(
      "SELECT teacher_id FROM classroom_teachers WHERE classroom_id = ? AND teacher_id = ?",
      classroomId,
      teacherId
    );
    if (!assigned) return null;
    return { ...cl, assigned_subjects: [] };
  }

  const assignedSubjects = await db.all<AssignedSubject>(
    `SELECT id, classroom_id, name, teacher_id
     FROM classroom_subjects
     WHERE classroom_id = ? AND teacher_id = ?
     ORDER BY id ASC`,
    classroomId,
    teacherId
  );

  if (assignedSubjects.length === 0) return null;

  return { ...cl, assigned_subjects: assignedSubjects };
}

/**
 * Builds a SQL condition (and bound params) restricting exams/assignments/quiz_games
 * in a classroom to the subjects assigned to `teacherId`.
 *
 * - For a `review` classroom (no subjects): returns exams/assignments/games owned by the teacher
 *   or belonging to that review class with empty subject_name.
 * - For a `regular` classroom: restricts strictly to `subject_name` in the teacher's assigned subjects
 *   (or `subject_id` in the teacher's assigned subject IDs).
 */
export function buildTeacherSubjectFilterSql(
  alias: string,
  classType: ClassroomType,
  assignedSubjects: AssignedSubject[],
  teacherId: number,
  requestedSubjectName?: string | null
): { clause: string; params: (string | number)[] } {
  if (classType === "review") {
    return {
      clause: `(${alias}.teacher_id = ?)`,
      params: [teacherId],
    };
  }

  const effectiveSubjects = requestedSubjectName
    ? assignedSubjects.filter(
        (s) => s.name.trim().toLowerCase() === requestedSubjectName.trim().toLowerCase()
      )
    : assignedSubjects;

  if (effectiveSubjects.length === 0) {
    return { clause: "1 = 0", params: [] };
  }

  const subjectIds = effectiveSubjects.map((s) => s.id);
  const subjectNames = effectiveSubjects.map((s) => s.name.trim().toLowerCase());
  const idPh = subjectIds.map(() => "?").join(",");
  const namePh = subjectNames.map(() => "?").join(",");

  return {
    clause: `(${alias}.subject_id IN (${idPh}) OR LOWER(TRIM(COALESCE(${alias}.subject_name, ''))) IN (${namePh}))`,
    params: [...subjectIds, ...subjectNames],
  };
}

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

export interface ClassroomAggregateMetrics {
  student_count: number;
  exam_count: number;
  assignment_count: number;
  exam_submission_count: number;
  avg_exam_score: number | null;
  assignment_submission_count: number;
  avg_assignment_score: number | null;
}

function matchesTeacherSubject(
  item: { teacher_id: number; subject_id: number | null; subject_name: string },
  classType: ClassroomType,
  assignedSubjects: AssignedSubject[],
  teacherId: number
): boolean {
  if (classType === "review") {
    return item.teacher_id === teacherId;
  }
  if (assignedSubjects.length === 0) return false;
  const normalizedName = item.subject_name.trim().toLowerCase();
  return assignedSubjects.some(
    (s) =>
      (item.subject_id !== null && s.id === item.subject_id) ||
      s.name.trim().toLowerCase() === normalizedName
  );
}

/**
 * Computes student/exam/assignment counts and average scores for a list of classrooms
 * in a constant number of batched queries (eliminating 5N N+1 round-trips on Turso).
 */
export async function computeTeacherClassroomMetricsBatch(
  db: DbExecutor,
  classrooms: AccessibleClassroomRow[],
  teacherId: number,
  options?: { includeAssignmentStats?: boolean }
): Promise<Map<number, ClassroomAggregateMetrics>> {
  const result = new Map<number, ClassroomAggregateMetrics>();
  if (classrooms.length === 0) return result;

  const classIds = classrooms.map((c) => c.id);
  const ph = classIds.map(() => "?").join(",");

  const [studentCountRows, studentUserRows, examLinkRows, assignRows] = await Promise.all([
    db.all<{ classroom_id: number; cnt: number }>(
      `SELECT classroom_id, COUNT(*) as cnt
       FROM students
       WHERE classroom_id IN (${ph})
       GROUP BY classroom_id`,
      ...classIds
    ),
    db.all<{ classroom_id: number; user_id: number }>(
      `SELECT classroom_id, user_id
       FROM students
       WHERE classroom_id IN (${ph}) AND user_id IS NOT NULL`,
      ...classIds
    ),
    db.all<{
      id: number;
      teacher_id: number;
      subject_id: number | null;
      subject_name: string;
      direct_classroom_id: number | null;
      linked_classroom_id: number | null;
    }>(
      `SELECT e.id, e.teacher_id, e.subject_id, COALESCE(e.subject_name, '') as subject_name,
              e.classroom_id as direct_classroom_id, ec.classroom_id as linked_classroom_id
       FROM exams e
       LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id AND ec.classroom_id IN (${ph})
       WHERE e.classroom_id IN (${ph}) OR ec.classroom_id IS NOT NULL`,
      ...classIds,
      ...classIds
    ),
    db.all<{
      id: number;
      classroom_id: number;
      teacher_id: number;
      subject_id: number | null;
      subject_name: string;
    }>(
      `SELECT a.id, a.classroom_id, a.teacher_id, a.subject_id, COALESCE(a.subject_name, '') as subject_name
       FROM assignments a
       WHERE a.classroom_id IN (${ph})`,
      ...classIds
    ),
  ]);

  const studentCountMap = new Map<number, number>();
  for (const r of studentCountRows) studentCountMap.set(r.classroom_id, r.cnt);

  const studentUsersByClass = new Map<number, Set<number>>();
  for (const r of studentUserRows) {
    let set = studentUsersByClass.get(r.classroom_id);
    if (!set) {
      set = new Set<number>();
      studentUsersByClass.set(r.classroom_id, set);
    }
    set.add(r.user_id);
  }

  const classById = new Map(classrooms.map((c) => [c.id, c]));
  const matchingExamIdsByClass = new Map<number, Set<number>>();
  const allMatchingExamIds = new Set<number>();

  for (const row of examLinkRows) {
    const candidateClassIds: number[] = [];
    if (row.direct_classroom_id !== null && classById.has(row.direct_classroom_id)) {
      candidateClassIds.push(row.direct_classroom_id);
    }
    if (
      row.linked_classroom_id !== null &&
      row.linked_classroom_id !== row.direct_classroom_id &&
      classById.has(row.linked_classroom_id)
    ) {
      candidateClassIds.push(row.linked_classroom_id);
    }

    for (const cid of candidateClassIds) {
      const cl = classById.get(cid)!;
      if (matchesTeacherSubject(row, cl.class_type, cl.assigned_subjects, teacherId)) {
        let set = matchingExamIdsByClass.get(cid);
        if (!set) {
          set = new Set<number>();
          matchingExamIdsByClass.set(cid, set);
        }
        set.add(row.id);
        allMatchingExamIds.add(row.id);
      }
    }
  }

  const matchingAssignIdsByClass = new Map<number, Set<number>>();
  const allMatchingAssignIds = new Set<number>();
  for (const row of assignRows) {
    const cl = classById.get(row.classroom_id);
    if (!cl) continue;
    if (matchesTeacherSubject(row, cl.class_type, cl.assigned_subjects, teacherId)) {
      let set = matchingAssignIdsByClass.get(row.classroom_id);
      if (!set) {
        set = new Set<number>();
        matchingAssignIdsByClass.set(row.classroom_id, set);
      }
      set.add(row.id);
      allMatchingAssignIds.add(row.id);
    }
  }

  const examIdsArr = Array.from(allMatchingExamIds);
  const assignIdsArr = options?.includeAssignmentStats ? Array.from(allMatchingAssignIds) : [];

  const [examSubRows, assignSubAggRows] = await Promise.all([
    examIdsArr.length > 0
      ? db.all<{
          exam_id: number;
          student_user_id: number | null;
          student_class: string | null;
          score: number;
        }>(
          `SELECT exam_id, student_user_id, student_class, score
           FROM exam_submissions
           WHERE exam_id IN (${examIdsArr.map(() => "?").join(",")})`,
          ...examIdsArr
        )
      : Promise.resolve([]),
    assignIdsArr.length > 0
      ? db.all<{
          assignment_id: number;
          submission_count: number;
          graded_count: number;
          graded_sum: number;
        }>(
          `SELECT assignment_id,
                  COUNT(*) as submission_count,
                  SUM(CASE WHEN status = 'graded' AND score IS NOT NULL THEN 1 ELSE 0 END) as graded_count,
                  SUM(CASE WHEN status = 'graded' AND score IS NOT NULL THEN score ELSE 0 END) as graded_sum
           FROM assignment_submissions
           WHERE assignment_id IN (${assignIdsArr.map(() => "?").join(",")})
           GROUP BY assignment_id`,
          ...assignIdsArr
        )
      : Promise.resolve([]),
  ]);

  const examSubsByExam = new Map<
    number,
    Array<{ student_user_id: number | null; student_class_norm: string; score: number }>
  >();
  for (const s of examSubRows) {
    let arr = examSubsByExam.get(s.exam_id);
    if (!arr) {
      arr = [];
      examSubsByExam.set(s.exam_id, arr);
    }
    arr.push({
      student_user_id: s.student_user_id,
      student_class_norm: (s.student_class || "").trim().toLowerCase(),
      score: s.score,
    });
  }

  const assignAggById = new Map(assignSubAggRows.map((r) => [r.assignment_id, r]));

  for (const cl of classrooms) {
    const clNameNorm = cl.name.trim().toLowerCase();
    const enrolledUsers = studentUsersByClass.get(cl.id);
    const matchingExams = matchingExamIdsByClass.get(cl.id);
    const matchingAssigns = matchingAssignIdsByClass.get(cl.id);

    let examSubCount = 0;
    let examScoreSum = 0;
    if (matchingExams) {
      for (const eid of matchingExams) {
        const subs = examSubsByExam.get(eid);
        if (!subs) continue;
        for (const sub of subs) {
          if (
            sub.student_class_norm === clNameNorm ||
            (sub.student_user_id !== null && enrolledUsers?.has(sub.student_user_id))
          ) {
            examSubCount += 1;
            examScoreSum += sub.score;
          }
        }
      }
    }

    let assignSubCount = 0;
    let assignGradedCount = 0;
    let assignGradedSum = 0;
    if (options?.includeAssignmentStats && matchingAssigns) {
      for (const aid of matchingAssigns) {
        const agg = assignAggById.get(aid);
        if (!agg) continue;
        assignSubCount += agg.submission_count;
        assignGradedCount += agg.graded_count;
        assignGradedSum += agg.graded_sum;
      }
    }

    result.set(cl.id, {
      student_count: studentCountMap.get(cl.id) ?? 0,
      exam_count: matchingExams?.size ?? 0,
      assignment_count: matchingAssigns?.size ?? 0,
      exam_submission_count: examSubCount,
      avg_exam_score:
        examSubCount > 0 ? Math.round((examScoreSum / examSubCount) * 100) / 100 : null,
      assignment_submission_count: assignSubCount,
      avg_assignment_score:
        assignGradedCount > 0
          ? Math.round((assignGradedSum / assignGradedCount) * 100) / 100
          : null,
    });
  }

  return result;
}

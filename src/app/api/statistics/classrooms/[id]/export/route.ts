import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import {
  buildTeacherSubjectFilterSql,
  getTeacherClassroomAccess,
} from "@/lib/classroom-access";

function toAsciiSlug(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Standard competition ranking (1, 2, 2, 4...) descending by score.
 * Entries with null score receive null rank.
 */
function computeRanks(values: Array<number | null>): Array<number | null> {
  const indexed = values
    .map((val, idx) => ({ val, idx }))
    .filter((item): item is { val: number; idx: number } => item.val !== null)
    .sort((a, b) => b.val - a.val);

  const ranks: Array<number | null> = Array(values.length).fill(null);
  let prevVal: number | null = null;
  let currentRank = 0;

  indexed.forEach((item, pos) => {
    if (prevVal === null || item.val !== prevVal) {
      currentRank = pos + 1;
      prevVal = item.val;
    }
    ranks[item.idx] = currentRank;
  });

  return ranks;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const isAdmin = isAdminRole(user.role);
  if (!isAdmin && !user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  let classroom: { id: number; name: string } | undefined;
  let examFilter: { clause: string; params: (string | number)[] } = {
    clause: "1 = 1",
    params: [],
  };

  if (isAdmin) {
    classroom = await db.get<{ id: number; name: string }>(
      "SELECT id, name FROM classrooms WHERE id = ?",
      classroomId
    );
  } else {
    const access = await getTeacherClassroomAccess(db, classroomId, user.id);
    if (access) {
      classroom = { id: access.id, name: access.name };
      examFilter = buildTeacherSubjectFilterSql(
        "e",
        access.class_type,
        access.assigned_subjects,
        user.id
      );
    }
  }

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const rawIds: number[] = Array.isArray(body.examIds)
    ? body.examIds.map(Number).filter((n: number) => !Number.isNaN(n) && n > 0)
    : [];

  if (rawIds.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng chọn ít nhất 1 đề thi để xuất Excel." },
      { status: 400 }
    );
  }

  // Fetch selected exams in the exact order chosen (verified within classroom + subject scope)
  const placeholders = rawIds.map(() => "?").join(",");
  const examRows = await db.all<{
    id: number;
    title: string;
    max_attempts: number;
  }>(
    `SELECT DISTINCT e.id, e.title, e.max_attempts
     FROM exams e
     LEFT JOIN exam_classrooms ec ON ec.exam_id = e.id
     WHERE e.id IN (${placeholders})
       AND (e.classroom_id = ? OR ec.classroom_id = ?)
       AND ${examFilter.clause}`,
    ...rawIds,
    classroomId,
    classroomId,
    ...examFilter.params
  );

  const examById = new Map(examRows.map((e) => [e.id, e]));
  const selectedExams = rawIds
    .map((eid) => examById.get(eid))
    .filter((e): e is { id: number; title: string; max_attempts: number } => Boolean(e));

  if (selectedExams.length === 0) {
    return NextResponse.json({ error: "Không tìm thấy đề thi hợp lệ." }, { status: 404 });
  }

  // Load classroom roster
  const roster = await db.all<{
    id: number;
    user_id: number | null;
    full_name: string;
  }>(
    `SELECT id, user_id, full_name
     FROM students
     WHERE classroom_id = ?
     ORDER BY id ASC`,
    classroomId
  );

  interface StudentEntry {
    key: string;
    userId: number | null;
    fullName: string;
  }

  const studentList: StudentEntry[] = [];
  const studentByUserId = new Map<number, StudentEntry>();
  const studentByNameLower = new Map<string, StudentEntry>();

  for (const st of roster) {
    const entry: StudentEntry = {
      key: st.user_id ? `u:${st.user_id}` : `n:${st.full_name.trim().toLowerCase()}`,
      userId: st.user_id,
      fullName: st.full_name.trim(),
    };
    studentList.push(entry);
    if (st.user_id) studentByUserId.set(st.user_id, entry);
    studentByNameLower.set(entry.fullName.toLowerCase(), entry);
  }

  // Load chronological submissions for all selected exams in a single batched query
  const examSubsByStudent = new Map<number, Map<string, number[]>>();
  const examAttemptCounts = new Map<number, number>();

  const selectedExamIds = selectedExams.map((e) => e.id);
  const allSubs =
    selectedExamIds.length > 0
      ? await db.all<{
          id: number;
          exam_id: number;
          student_user_id: number | null;
          student_name: string;
          score: number;
        }>(
          `SELECT id, exam_id, student_user_id, student_name, score
           FROM exam_submissions
           WHERE exam_id IN (${selectedExamIds.map(() => "?").join(",")})
             AND (
               LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))
               OR student_user_id IN (
                 SELECT s.user_id FROM students s WHERE s.classroom_id = ? AND s.user_id IS NOT NULL
               )
             )
           ORDER BY id ASC`,
          ...selectedExamIds,
          classroom.name,
          classroomId
        )
      : [];

  const subsGroupedByExam = new Map<
    number,
    Array<{ id: number; student_user_id: number | null; student_name: string; score: number }>
  >();
  for (const s of allSubs) {
    let arr = subsGroupedByExam.get(s.exam_id);
    if (!arr) {
      arr = [];
      subsGroupedByExam.set(s.exam_id, arr);
    }
    arr.push(s);
  }

  for (const exam of selectedExams) {
    const subs = subsGroupedByExam.get(exam.id) || [];

    const perStudent = new Map<string, number[]>();
    let maxRecorded = 0;

    for (const sub of subs) {
      let entry: StudentEntry | undefined;
      if (sub.student_user_id && studentByUserId.has(sub.student_user_id)) {
        entry = studentByUserId.get(sub.student_user_id);
      } else {
        const nameLower = (sub.student_name || "").trim().toLowerCase();
        entry = studentByNameLower.get(nameLower);
        if (!entry && nameLower) {
          entry = {
            key: sub.student_user_id ? `u:${sub.student_user_id}` : `n:${nameLower}`,
            userId: sub.student_user_id,
            fullName: sub.student_name.trim(),
          };
          studentList.push(entry);
          if (entry.userId) studentByUserId.set(entry.userId, entry);
          studentByNameLower.set(nameLower, entry);
        }
      }

      if (!entry) continue;
      if (!perStudent.has(entry.key)) perStudent.set(entry.key, []);
      const arr = perStudent.get(entry.key)!;
      arr.push(sub.score);
      if (arr.length > maxRecorded) maxRecorded = arr.length;
    }

    const configured = Number(exam.max_attempts ?? 1);
    const attemptCols = Math.max(
      maxRecorded,
      configured > 0 ? Math.min(configured, 20) : 1,
      1
    );
    examSubsByStudent.set(exam.id, perStudent);
    examAttemptCounts.set(exam.id, attemptCols);
  }

  // Precompute per-student stats for both sheets (0 points if an exam has 0 submissions)
  const studentComputed = studentList.map((st) => {
    const perExamScores: number[][] = [];
    const perExamAvgs: number[] = [];
    const perExamBests: number[] = [];

    for (const exam of selectedExams) {
      const scores = examSubsByStudent.get(exam.id)?.get(st.key) || [];
      perExamScores.push(scores);
      if (scores.length > 0) {
        const avg = round2(scores.reduce((sum, v) => sum + v, 0) / scores.length);
        const best = Math.max(...scores);
        perExamAvgs.push(avg);
        perExamBests.push(best);
      } else {
        perExamAvgs.push(0);
        perExamBests.push(0);
      }
    }

    const examCount = selectedExams.length;
    const overallAvgOfAvgs =
      examCount > 0 ? round2(perExamAvgs.reduce((sum, v) => sum + v, 0) / examCount) : 0;
    const overallAvgOfBests =
      examCount > 0 ? round2(perExamBests.reduce((sum, v) => sum + v, 0) / examCount) : 0;

    return {
      student: st,
      perExamScores,
      perExamAvgs,
      perExamBests,
      overallAvgOfAvgs,
      overallAvgOfBests,
    };
  });

  const avgRanks = computeRanks(studentComputed.map((s) => s.overallAvgOfAvgs));
  const bestRanks = computeRanks(studentComputed.map((s) => s.overallAvgOfBests));

  // =========================================================================
  // SHEET 1: Điểm từng lần, Trung bình từng bài, TB chung & Xếp hạng
  // =========================================================================
  const s1HeaderRow1: (string | number)[] = ["STT", "Họ và tên", "Lớp"];
  const s1HeaderRow2: (string | number)[] = ["", "", ""];
  const s1Merges: XLSX.Range[] = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
    { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } },
  ];
  const s1ColWidths: XLSX.ColInfo[] = [{ wch: 6 }, { wch: 28 }, { wch: 18 }];

  let colCursor = 3;
  for (const exam of selectedExams) {
    const attemptCols = examAttemptCounts.get(exam.id) ?? 1;
    const totalSpan = attemptCols + 1; // Lần 1..N + Trung bình

    s1HeaderRow1.push(exam.title);
    for (let i = 1; i < totalSpan; i++) {
      s1HeaderRow1.push("");
    }

    for (let k = 1; k <= attemptCols; k++) {
      s1HeaderRow2.push(`Lần ${k}`);
      s1ColWidths.push({ wch: 10 });
    }
    s1HeaderRow2.push("Trung bình");
    s1ColWidths.push({ wch: 12 });

    s1Merges.push({
      s: { r: 0, c: colCursor },
      e: { r: 0, c: colCursor + totalSpan - 1 },
    });
    colCursor += totalSpan;
  }

  // Final columns: TB chung & Hạng (merged vertically across rows 0..1)
  s1HeaderRow1.push("TB chung", "Hạng");
  s1HeaderRow2.push("", "");
  s1Merges.push(
    { s: { r: 0, c: colCursor }, e: { r: 1, c: colCursor } },
    { s: { r: 0, c: colCursor + 1 }, e: { r: 1, c: colCursor + 1 } }
  );
  s1ColWidths.push({ wch: 12 }, { wch: 8 });

  const s1Rows: (string | number)[][] = [s1HeaderRow1, s1HeaderRow2];
  studentComputed.forEach((item, idx) => {
    const row: (string | number)[] = [idx + 1, item.student.fullName, classroom.name];
    selectedExams.forEach((exam, eIdx) => {
      const attemptCols = examAttemptCounts.get(exam.id) ?? 1;
      const scores = item.perExamScores[eIdx];
      for (let k = 0; k < attemptCols; k++) {
        row.push(scores[k] !== undefined ? scores[k] : "");
      }
      row.push(item.perExamAvgs[eIdx]);
    });
    row.push(item.overallAvgOfAvgs);
    row.push(avgRanks[idx] ?? "");
    s1Rows.push(row);
  });

  const sheet1 = XLSX.utils.aoa_to_sheet(s1Rows);
  sheet1["!merges"] = s1Merges;
  sheet1["!cols"] = s1ColWidths;

  // =========================================================================
  // SHEET 2: Điểm cao nhất từng đề thi, Trung bình điểm cao nhất & Xếp hạng
  // =========================================================================
  const s2Header: (string | number)[] = [
    "STT",
    "Họ và tên",
    "Lớp",
    ...selectedExams.map((e) => e.title),
    "TB điểm cao nhất",
    "Hạng",
  ];
  const s2ColWidths: XLSX.ColInfo[] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 18 },
    ...selectedExams.map((e) => ({ wch: Math.max(16, Math.min(32, e.title.length + 4)) })),
    { wch: 17 },
    { wch: 8 },
  ];

  const s2Rows: (string | number)[][] = [s2Header];
  studentComputed.forEach((item, idx) => {
    const row: (string | number)[] = [
      idx + 1,
      item.student.fullName,
      classroom.name,
      ...item.perExamBests,
      item.overallAvgOfBests,
      bestRanks[idx] ?? "",
    ];
    s2Rows.push(row);
  });

  const sheet2 = XLSX.utils.aoa_to_sheet(s2Rows);
  sheet2["!cols"] = s2ColWidths;

  // Assemble workbook with 2 sheets
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet1, "Diem_Trung_Binh");
  XLSX.utils.book_append_sheet(wb, sheet2, "Diem_Cao_Nhat");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const slug = toAsciiSlug(classroom.name) || `lop-${classroom.id}`;
  const filename = `thong-ke-${slug}.xlsx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import { formatDateTime, formatDuration } from "@/lib/utils";
import { finalizeExpiredAttemptsForExam } from "@/lib/exam-attempt-finalize";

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

interface SubmissionRow {
  id: number;
  student_user_id: number | null;
  student_name: string;
  student_class: string;
  correct_count: number;
  total_questions: number;
  score: number;
  duration_seconds: number;
  submitted_at: string;
}

interface RankedSubmissionRow extends SubmissionRow {
  attempt_number: number;
  total_attempts: number;
}

interface AssignedStudentRow {
  id: number;
  user_id: number | null;
  student_code: string;
  full_name: string;
  classroom_id: number;
  classroom_name: string;
}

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

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const isAdmin = isAdminRole(user.role);
  if (!isAdmin && !user.permissions.exams) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Đề thi Trắc nghiệm Online." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const examId = Number(id);
  if (Number.isNaN(examId) || examId <= 0) {
    return NextResponse.json({ error: "Mã đề thi không hợp lệ." }, { status: 400 });
  }

  const db = await getDb();
  const exam = isAdmin
    ? await db.get<{
        id: number;
        title: string;
        subject_name: string;
        scope: string;
        target_grade: string;
        classroom_id: number | null;
      }>(
        "SELECT id, title, COALESCE(subject_name, '') as subject_name, COALESCE(scope, 'class') as scope, COALESCE(target_grade, '') as target_grade, classroom_id FROM exams WHERE id = ?",
        examId
      )
    : await db.get<{
        id: number;
        title: string;
        subject_name: string;
        scope: string;
        target_grade: string;
        classroom_id: number | null;
      }>(
        "SELECT id, title, COALESCE(subject_name, '') as subject_name, COALESCE(scope, 'class') as scope, COALESCE(target_grade, '') as target_grade, classroom_id FROM exams WHERE id = ? AND teacher_id = ?",
        examId,
        user.id
      );

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  await finalizeExpiredAttemptsForExam(db, examId);

  const url = new URL(request.url);
  const attemptParam = (url.searchParams.get("attempt") || "best").trim().toLowerCase();
  const classFilter = (url.searchParams.get("class") || "ALL").trim();

  const assignedClassrooms = await db.all<{ id: number; name: string }>(
    `SELECT cl.id, cl.name
     FROM exam_classrooms ec
     JOIN classrooms cl ON cl.id = ec.classroom_id
     WHERE ec.exam_id = ?
     ORDER BY cl.name ASC`,
    examId
  );

  const classroomIds =
    assignedClassrooms.length > 0
      ? assignedClassrooms.map((c) => c.id)
      : exam.classroom_id
      ? [Number(exam.classroom_id)]
      : [];

  let assignedStudents: AssignedStudentRow[] = [];
  if (classroomIds.length > 0) {
    const placeholders = classroomIds.map(() => "?").join(", ");
    assignedStudents = await db.all<AssignedStudentRow>(
      `SELECT s.id, s.user_id, s.student_code, s.full_name, s.classroom_id, cl.name as classroom_name
       FROM students s
       JOIN classrooms cl ON cl.id = s.classroom_id
       WHERE s.classroom_id IN (${placeholders})
       ORDER BY cl.name ASC, s.full_name ASC`,
      ...classroomIds
    );
  }

  const allSubmissions = await db.all<SubmissionRow>(
    `SELECT id, student_user_id, student_name, student_class, correct_count,
            total_questions, score, duration_seconds, submitted_at
     FROM exam_submissions
     WHERE exam_id = ?
     ORDER BY id ASC`,
    examId
  );

  // Group chronologically per student to compute attempt numbers and best attempt
  const byStudent = new Map<string, SubmissionRow[]>();
  for (const sub of allSubmissions) {
    const sKey = sub.student_user_id
      ? `u:${sub.student_user_id}`
      : `n:${(sub.student_name || "").trim().toLowerCase()}`;
    if (!byStudent.has(sKey)) byStudent.set(sKey, []);
    byStudent.get(sKey)!.push(sub);
  }

  const selectedSubs: RankedSubmissionRow[] = [];
  const requestedAttemptNum = attemptParam === "best" ? null : Math.max(1, Number(attemptParam) || 1);

  for (const list of byStudent.values()) {
    const totalAttempts = list.length;
    if (requestedAttemptNum === null) {
      let bestIdx = 0;
      for (let i = 1; i < list.length; i++) {
        if (
          list[i].score > list[bestIdx].score ||
          (list[i].score === list[bestIdx].score &&
            list[i].duration_seconds < list[bestIdx].duration_seconds)
        ) {
          bestIdx = i;
        }
      }
      selectedSubs.push({
        ...list[bestIdx],
        attempt_number: bestIdx + 1,
        total_attempts: totalAttempts,
      });
    } else if (list[requestedAttemptNum - 1]) {
      selectedSubs.push({
        ...list[requestedAttemptNum - 1],
        attempt_number: requestedAttemptNum,
        total_attempts: totalAttempts,
      });
    }
  }

  // Map student_code by user_id or (class + name)
  const studentCodeByUid = new Map<number, string>();
  const studentCodeByClassName = new Map<string, string>();
  for (const st of assignedStudents) {
    if (st.user_id) studentCodeByUid.set(st.user_id, st.student_code || "");
    studentCodeByClassName.set(
      `${st.classroom_name.toLowerCase()}||${st.full_name.trim().toLowerCase()}`,
      st.student_code || ""
    );
  }

  // Filter submissions by classFilter
  const filteredSubs =
    classFilter === "ALL"
      ? selectedSubs
      : selectedSubs.filter(
          (s) => (s.student_class || "Chưa ghi lớp").trim() === classFilter
        );

  const submittedUserIds = new Set<number>();
  const submittedNames = new Set<string>();
  for (const s of filteredSubs) {
    if (s.student_user_id) submittedUserIds.add(s.student_user_id);
    submittedNames.add(
      `${(s.student_class || "").trim().toLowerCase()}||${s.student_name.trim().toLowerCase()}`
    );
  }

  const filteredAssigned =
    classFilter === "ALL"
      ? assignedStudents
      : assignedStudents.filter((st) => st.classroom_name === classFilter);

  const unsubmittedStudents = filteredAssigned.filter((st) => {
    if (st.user_id && submittedUserIds.has(st.user_id)) return false;
    const key = `${st.classroom_name.toLowerCase()}||${st.full_name.trim().toLowerCase()}`;
    if (submittedNames.has(key)) return false;
    return true;
  });

  // Sort submitted rows by class ASC, score DESC, duration ASC, name ASC
  filteredSubs.sort((a, b) => {
    const cCmp = (a.student_class || "Chưa ghi lớp").localeCompare(
      b.student_class || "Chưa ghi lớp",
      "vi"
    );
    if (cCmp !== 0) return cCmp;
    if (b.score !== a.score) return b.score - a.score;
    if (a.duration_seconds !== b.duration_seconds) return a.duration_seconds - b.duration_seconds;
    return a.student_name.localeCompare(b.student_name, "vi");
  });

  // Compute global ranks among filtered submissions
  const ranks = computeRanks(filteredSubs.map((s) => s.score));

  const scopeLabel =
    exam.scope === "school"
      ? "Toàn trường"
      : exam.scope === "grade"
      ? `Cấp khối (${exam.target_grade || "Khối"})`
      : "Theo lớp";

  const attemptLabel =
    requestedAttemptNum === null ? "Điểm cao nhất" : `Lần ${requestedAttemptNum}`;

  const avgScore =
    filteredSubs.length > 0
      ? round2(filteredSubs.reduce((sum, s) => sum + s.score, 0) / filteredSubs.length)
      : "—";
  const maxScore =
    filteredSubs.length > 0 ? Math.max(...filteredSubs.map((s) => s.score)) : "—";
  const minScore =
    filteredSubs.length > 0 ? Math.min(...filteredSubs.map((s) => s.score)) : "—";

  const sheet1Rows: Array<Array<string | number>> = [
    [`BẢNG ĐIỂM ĐỀ THI: ${exam.title}`],
    [
      `Phạm vi: ${scopeLabel}`,
      exam.subject_name ? `Môn: ${exam.subject_name}` : "",
      `Lọc lớp: ${classFilter === "ALL" ? "Tất cả lớp" : classFilter}`,
      `Chế độ: ${attemptLabel}`,
    ],
    [
      `Đã nộp: ${filteredSubs.length}`,
      `Chưa nộp: ${unsubmittedStudents.length}`,
      `Điểm TB: ${avgScore}`,
      `Cao nhất: ${maxScore}`,
      `Thấp nhất: ${minScore}`,
    ],
    [],
    [
      "STT",
      "Mã HS",
      "Họ và tên",
      "Lớp",
      "Trạng thái",
      "Số câu đúng",
      "Tổng câu",
      "Điểm",
      "Xếp hạng",
      "Thời gian làm",
      "Lần nộp",
      "Thời điểm nộp",
    ],
  ];

  let rowNo = 1;
  for (let i = 0; i < filteredSubs.length; i++) {
    const s = filteredSubs[i];
    const cls = (s.student_class || "Chưa ghi lớp").trim();
    const code =
      (s.student_user_id ? studentCodeByUid.get(s.student_user_id) : undefined) ||
      studentCodeByClassName.get(`${cls.toLowerCase()}||${s.student_name.trim().toLowerCase()}`) ||
      "";
    sheet1Rows.push([
      rowNo++,
      code,
      s.student_name,
      cls,
      "Đã nộp",
      s.correct_count,
      s.total_questions,
      round2(s.score),
      ranks[i] ?? "",
      formatDuration(s.duration_seconds),
      `${s.attempt_number}/${s.total_attempts}`,
      formatDateTime(s.submitted_at),
    ]);
  }

  for (const st of unsubmittedStudents) {
    sheet1Rows.push([
      rowNo++,
      st.student_code || "",
      st.full_name,
      st.classroom_name,
      "Chưa nộp",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
  }

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Rows);
  ws1["!cols"] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 26 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 14 },
    { wch: 10 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, ws1, "Bảng điểm");

  // Sheet 2: Per-class summary when exporting all classes
  if (classFilter === "ALL") {
    const classNames = new Set<string>();
    for (const c of assignedClassrooms) classNames.add(c.name);
    for (const s of filteredSubs) {
      classNames.add((s.student_class || "Chưa ghi lớp").trim());
    }
    const sortedClasses = [...classNames].sort((a, b) => a.localeCompare(b, "vi"));

    if (sortedClasses.length > 0) {
      const sheet2Rows: Array<Array<string | number>> = [
        [`THỐNG KÊ THEO LỚP — ${exam.title} (${attemptLabel})`],
        [],
        [
          "STT",
          "Lớp",
          "Sĩ số",
          "Đã nộp",
          "Chưa nộp",
          "Điểm TB",
          "Cao nhất",
          "Thấp nhất",
          "Giỏi (>= 8)",
          "Khá (6.5 - < 8)",
          "TB (5 - < 6.5)",
          "Yếu (< 5)",
        ],
      ];

      sortedClasses.forEach((clsName, idx) => {
        const clsSubs = filteredSubs.filter(
          (s) => (s.student_class || "Chưa ghi lớp").trim() === clsName
        );
        const clsAssigned = assignedStudents.filter((st) => st.classroom_name === clsName);
        const clsUnsub = unsubmittedStudents.filter((st) => st.classroom_name === clsName);
        const totalSize = clsAssigned.length > 0 ? clsAssigned.length : clsSubs.length;
        const avg =
          clsSubs.length > 0
            ? round2(clsSubs.reduce((sum, s) => sum + s.score, 0) / clsSubs.length)
            : "";
        const hi = clsSubs.length > 0 ? round2(Math.max(...clsSubs.map((s) => s.score))) : "";
        const lo = clsSubs.length > 0 ? round2(Math.min(...clsSubs.map((s) => s.score))) : "";
        const gioi = clsSubs.filter((s) => s.score >= 8).length;
        const kha = clsSubs.filter((s) => s.score >= 6.5 && s.score < 8).length;
        const tb = clsSubs.filter((s) => s.score >= 5 && s.score < 6.5).length;
        const yeu = clsSubs.filter((s) => s.score < 5).length;

        sheet2Rows.push([
          idx + 1,
          clsName,
          totalSize,
          clsSubs.length,
          clsUnsub.length,
          avg,
          hi,
          lo,
          gioi,
          kha,
          tb,
          yeu,
        ]);
      });

      const ws2 = XLSX.utils.aoa_to_sheet(sheet2Rows);
      ws2["!cols"] = [
        { wch: 6 },
        { wch: 16 },
        { wch: 10 },
        { wch: 10 },
        { wch: 10 },
        { wch: 11 },
        { wch: 11 },
        { wch: 11 },
        { wch: 12 },
        { wch: 15 },
        { wch: 15 },
        { wch: 12 },
      ];
      XLSX.utils.book_append_sheet(wb, ws2, "Thống kê theo lớp");
    }
  }

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const slug = toAsciiSlug(exam.title) || `de-thi-${exam.id}`;
  const classSuffix = classFilter === "ALL" ? "tat-ca-lop" : toAsciiSlug(classFilter);
  const filename = `bang-diem-${slug}-${classSuffix}.xlsx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

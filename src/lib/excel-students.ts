import * as XLSX from "xlsx";

export interface ParsedExcelStudent {
  rowNumber: number;
  full_name: string;
  username: string;
  password: string;
  student_code: string;
}

export interface ExcelParseResult {
  sheetName: string;
  students: ParsedExcelStudent[];
  warnings: string[];
}

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function matchHeaderColumns(row: unknown[]) {
  let fullNameIdx = -1;
  let usernameIdx = -1;
  let passwordIdx = -1;
  let studentCodeIdx = -1;
  let sttIdx = -1;

  row.forEach((cell, idx) => {
    const norm = normalizeHeader(cell);
    if (!norm) return;

    if (
      fullNameIdx === -1 &&
      (norm === "ho va ten" ||
        norm === "ho ten" ||
        norm === "ten hoc sinh" ||
        norm === "hoc sinh" ||
        norm === "full name" ||
        norm === "fullname" ||
        norm === "ten")
    ) {
      fullNameIdx = idx;
      return;
    }

    if (
      usernameIdx === -1 &&
      (norm === "ten dang nhap" ||
        norm === "tai khoan" ||
        norm === "username" ||
        norm === "user name" ||
        norm === "email" ||
        norm === "tendangnhap")
    ) {
      usernameIdx = idx;
      return;
    }

    if (
      passwordIdx === -1 &&
      (norm === "mat khau" ||
        norm === "matkhau" ||
        norm === "password" ||
        norm === "pass" ||
        norm === "mk")
    ) {
      passwordIdx = idx;
      return;
    }

    if (
      studentCodeIdx === -1 &&
      (norm === "ma hs" ||
        norm === "ma hoc sinh" ||
        norm === "mahs" ||
        norm === "student code" ||
        norm === "ma sv" ||
        norm === "ma")
    ) {
      studentCodeIdx = idx;
      return;
    }

    if (sttIdx === -1 && (norm === "stt" || norm === "tt" || norm === "no")) {
      sttIdx = idx;
    }
  });

  const score =
    (fullNameIdx !== -1 ? 2 : 0) +
    (usernameIdx !== -1 ? 2 : 0) +
    (passwordIdx !== -1 ? 1 : 0) +
    (studentCodeIdx !== -1 ? 1 : 0) +
    (sttIdx !== -1 ? 1 : 0);

  return { fullNameIdx, usernameIdx, passwordIdx, studentCodeIdx, sttIdx, score };
}

export function parseStudentsFromExcelBuffer(buffer: Buffer): ExcelParseResult {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error("File Excel không có trang tính (sheet) nào.");
  }

  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  });

  // Legacy .xls files often have formatting on all 65,536 rows; keep only non-empty rows
  const nonEmptyRows: Array<{ rowNumber: number; cells: unknown[] }> = [];
  for (let i = 0; i < rawRows.length; i++) {
    const cells = rawRows[i];
    if (Array.isArray(cells) && cells.some((c) => cellToString(c) !== "")) {
      nonEmptyRows.push({ rowNumber: i + 1, cells });
    }
  }

  if (nonEmptyRows.length === 0) {
    throw new Error("File Excel không có dữ liệu.");
  }

  // Detect header row within the first 10 non-empty rows
  let headerRowIdx = -1;
  let mapping = {
    fullNameIdx: -1,
    usernameIdx: -1,
    passwordIdx: -1,
    studentCodeIdx: -1,
    sttIdx: -1,
    score: 0,
  };

  const searchLimit = Math.min(10, nonEmptyRows.length);
  for (let i = 0; i < searchLimit; i++) {
    const candidate = matchHeaderColumns(nonEmptyRows[i].cells);
    if (candidate.score >= 2 && candidate.score > mapping.score) {
      mapping = candidate;
      headerRowIdx = i;
    }
  }

  const warnings: string[] = [];

  // Fallback to default structure: [STT, Họ và tên, Tên đăng nhập, Mật khẩu]
  if (headerRowIdx === -1) {
    warnings.push(
      "Không tìm thấy dòng tiêu đề chuẩn, hệ thống tự đọc theo thứ tự: STT | Họ và tên | Tên đăng nhập | Mật khẩu."
    );
    mapping = {
      sttIdx: 0,
      fullNameIdx: 1,
      usernameIdx: 2,
      passwordIdx: 3,
      studentCodeIdx: -1,
      score: 0,
    };
  }

  const startIdx = headerRowIdx === -1 ? 0 : headerRowIdx + 1;
  const students: ParsedExcelStudent[] = [];

  for (let i = startIdx; i < nonEmptyRows.length; i++) {
    const { rowNumber, cells } = nonEmptyRows[i];
    const fullName = mapping.fullNameIdx >= 0 ? cellToString(cells[mapping.fullNameIdx]) : "";
    const username = mapping.usernameIdx >= 0 ? cellToString(cells[mapping.usernameIdx]) : "";
    const password = mapping.passwordIdx >= 0 ? cellToString(cells[mapping.passwordIdx]) : "";
    const rawCode = mapping.studentCodeIdx >= 0 ? cellToString(cells[mapping.studentCodeIdx]) : "";

    if (!fullName && !username) {
      continue;
    }

    if (!fullName) {
      warnings.push(`Dòng ${rowNumber}: Thiếu họ và tên (bỏ qua).`);
      continue;
    }

    students.push({
      rowNumber,
      full_name: fullName,
      username,
      password,
      student_code: rawCode || username,
    });
  }

  return { sheetName, students, warnings };
}

export function buildStudentTemplateWorkbook(): Buffer {
  const rows = [
    ["STT", "Họ và tên", "Tên đăng nhập", "Mật khẩu"],
    [1, "Nguyễn Văn An", "12A101", "12@A101"],
    [2, "Trần Thị Bình", "12A102", "12@A102"],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [{ wch: 6 }, { wch: 28 }, { wch: 18 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "DanhSachHocSinh");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

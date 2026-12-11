const VIETNAM_TIME_ZONE = "Asia/Ho_Chi_Minh";
const HAS_TZ_SUFFIX_RE = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const SQLITE_UTC_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?(?:\.\d+)?$/;
const LOCAL_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?$/;

function parseToDate(dateStr: string, defaultZone: "utc" | "vn"): Date | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  let iso = trimmed;
  if (!HAS_TZ_SUFFIX_RE.test(trimmed)) {
    if (SQLITE_UTC_RE.test(trimmed)) {
      // SQLite datetime('now') strings ("YYYY-MM-DD HH:MM:SS") are stored in UTC
      iso = `${trimmed.replace(" ", "T")}Z`;
    } else if (LOCAL_DATETIME_RE.test(trimmed)) {
      // HTML datetime-local strings ("YYYY-MM-DDTHH:MM") are entered in Vietnam time (UTC+7)
      iso = `${trimmed}+07:00`;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      iso = `${trimmed}T00:00:00${defaultZone === "utc" ? "Z" : "+07:00"}`;
    } else {
      iso = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
    }
  }

  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return "Không giới hạn";
  const d = parseToDate(dateStr, "utc");
  if (!d) return dateStr;
  return d.toLocaleString("vi-VN", {
    timeZone: VIETNAM_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function parseDueDateMs(dateStr?: string | null): number | null {
  if (!dateStr || !dateStr.trim()) return null;
  const trimmed = dateStr.trim();
  if (!HAS_TZ_SUFFIX_RE.test(trimmed)) {
    const normalized = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
    const withVnOffset = /^\d{4}-\d{2}-\d{2}$/.test(normalized)
      ? `${normalized}T23:59:59+07:00`
      : `${normalized}+07:00`;
    const d = new Date(withVnOffset);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function parseStartTimeMs(dateStr?: string | null): number | null {
  if (!dateStr || !dateStr.trim()) return null;
  const trimmed = dateStr.trim();
  if (!HAS_TZ_SUFFIX_RE.test(trimmed)) {
    const normalized = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
    const withVnOffset = /^\d{4}-\d{2}-\d{2}$/.test(normalized)
      ? `${normalized}T00:00:00+07:00`
      : `${normalized}+07:00`;
    const d = new Date(withVnOffset);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs} giây`;
  return `${mins} phút ${secs.toString().padStart(2, "0")} giây`;
}

/**
 * Exam result visibility modes stored in `exams.show_answers`:
 * - 0: Tắt kết quả (ẩn điểm, đáp án & hướng dẫn giải)
 * - 1: Bật kết quả (hiện điểm, đáp án & hướng dẫn giải ngay sau khi nộp)
 * - 2: Bật điểm (chỉ hiện điểm số, ẩn đáp án & hướng dẫn giải)
 * - 3: Mở đáp án & hướng dẫn giải sau hạn nộp (hiện điểm ngay; tự động mở đáp án & HDG khi qua `due_date`)
 */
export type ExamResultMode = 0 | 1 | 2 | 3;

export function normalizeExamResultMode(val: unknown): ExamResultMode {
  if (val === 3 || val === "3" || val === "after_due") return 3;
  if (val === 2 || val === "2" || val === "score_only") return 2;
  if (val === 1 || val === "1" || val === true || val === "all") return 1;
  return 0;
}

export function canShowExamScore(mode: unknown): boolean {
  const m = normalizeExamResultMode(mode);
  return m === 1 || m === 2 || m === 3;
}

export function canShowExamAnswers(
  mode: unknown,
  dueDate?: string | null,
  nowMs: number = Date.now()
): boolean {
  const m = normalizeExamResultMode(mode);
  if (m === 1) return true;
  if (m === 3) {
    const dueMs = parseDueDateMs(dueDate);
    if (dueMs === null) return true;
    return nowMs >= dueMs;
  }
  return false;
}

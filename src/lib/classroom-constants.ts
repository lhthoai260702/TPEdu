export type ClassroomType = "regular" | "review";

export const GRADE_OPTIONS = ["Khối 10", "Khối 11", "Khối 12"] as const;

export const ACADEMIC_YEAR_OPTIONS = [
  "2024-2025",
  "2025-2026",
  "2026-2027",
  "2027-2028",
  "2028-2029",
] as const;

export const DEFAULT_ACADEMIC_YEAR = "2026-2027";

export const DEFAULT_THPT_SUBJECTS = [
  "Toán",
  "Ngữ văn",
  "Tiếng Anh",
  "Vật lý",
  "Hóa học",
  "Sinh học",
  "Lịch sử",
  "Địa lý",
  "GDKT&PL",
  "Tin học",
  "Công nghệ",
  "GDTC",
  "GDQP-AN",
] as const;

export function isValidGrade(grade: string): boolean {
  return (GRADE_OPTIONS as readonly string[]).includes(grade);
}

export function isValidAcademicYear(year: string): boolean {
  return (ACADEMIC_YEAR_OPTIONS as readonly string[]).includes(year);
}

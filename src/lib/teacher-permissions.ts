export type TeacherPermissionKey =
  | "classes"
  | "classroom_games"
  | "exams"
  | "school_exams"
  | "assignments"
  | "exam_mixer"
  | "omr_grader";

export type TeacherPermissions = Record<TeacherPermissionKey, boolean>;

export interface TeacherPermissionMeta {
  key: TeacherPermissionKey;
  label: string;
  shortLabel: string;
  description: string;
  group: string;
  requires?: TeacherPermissionKey;
}

export const TEACHER_PERMISSION_LIST: TeacherPermissionMeta[] = [
  {
    key: "classes",
    label: "Quản lý Lớp học & Học sinh",
    shortLabel: "Quản lý lớp",
    description: "Xem lớp & môn được phân công, hỗ trợ đổi mật khẩu HS và xem thống kê bảng điểm môn dạy.",
    group: "Lớp học & Tương tác",
  },
  {
    key: "classroom_games",
    label: "Gọi tên trả bài & Đấu trường Quiz Game",
    shortLabel: "Tương tác lớp",
    description: "Quay ngẫu nhiên học sinh (Đua vịt, Đua bi) và tổ chức Đấu trường lấy điểm trên lớp.",
    group: "Lớp học & Tương tác",
    requires: "classes",
  },
  {
    key: "exams",
    label: "Đề thi Trắc nghiệm Online",
    shortLabel: "Đề thi Online",
    description: "Upload đề Word (.docx), cấu hình thi trực tuyến, xem bảng điểm và sửa đáp án tự chấm lại.",
    group: "Kiểm tra & Đánh giá Online",
  },
  {
    key: "school_exams",
    label: "Tạo & giao đề thi cấp Khối / Toàn trường",
    shortLabel: "Đề cấp Khối/Trường",
    description: "Chọn giao đề thi chung cho các lớp chính khóa theo khối hoặc toàn trường (tùy chọn từng lớp, VD: ban Tự nhiên / Xã hội).",
    group: "Kiểm tra & Đánh giá Online",
    requires: "exams",
  },
  {
    key: "assignments",
    label: "Bài tập về nhà (Tự luận / Nộp ảnh)",
    shortLabel: "Bài tập",
    description: "Giao bài tập tự luận cho lớp, nhận ảnh/file bài làm và chấm điểm kèm nhận xét.",
    group: "Kiểm tra & Đánh giá Online",
  },
  {
    key: "exam_mixer",
    label: "Thi giấy: Trộn đề Word (.docx) QM 2025",
    shortLabel: "Trộn đề Word",
    description: "Trộn đề gốc Word thành nhiều mã đề, xuất file Excel đáp án QM 2025 và phiếu tô A4.",
    group: "Thi giấy & Chấm OMR",
  },
  {
    key: "omr_grader",
    label: "Thi giấy: Chấm phiếu OMR tự động",
    shortLabel: "Chấm OMR",
    description: "Chấm hàng loạt ảnh chụp/scan phiếu trắc nghiệm QM 2025 và xuất bảng điểm Excel.",
    group: "Thi giấy & Chấm OMR",
  },
];

export const EMPTY_TEACHER_PERMISSIONS: TeacherPermissions = {
  classes: false,
  classroom_games: false,
  exams: false,
  school_exams: false,
  assignments: false,
  exam_mixer: false,
  omr_grader: false,
};

export const ALL_TEACHER_PERMISSIONS: TeacherPermissions = {
  classes: true,
  classroom_games: true,
  exams: true,
  school_exams: true,
  assignments: true,
  exam_mixer: true,
  omr_grader: true,
};

/**
 * Normalize an incoming permissions payload (from API or UI).
 * Missing/invalid keys default to `defaultValue` (false for new teachers).
 * Also enforces dependency: `classroom_games` requires `classes`.
 */
export function normalizeTeacherPermissions(
  input: unknown,
  defaultValue = false
): TeacherPermissions {
  const base: TeacherPermissions = defaultValue
    ? { ...ALL_TEACHER_PERMISSIONS }
    : { ...EMPTY_TEACHER_PERMISSIONS };

  if (input && typeof input === "object" && !Array.isArray(input)) {
    const obj = input as Record<string, unknown>;
    for (const item of TEACHER_PERMISSION_LIST) {
      if (item.key in obj) {
        base[item.key] = Boolean(obj[item.key]);
      }
    }
  }

  // Dependency enforcement
  if (base.classroom_games && !base.classes) {
    base.classes = true;
  }
  if (base.school_exams && !base.exams) {
    base.exams = true;
  }

  return base;
}

/**
 * Parse `permissions_json` column stored in DB for a user.
 * - Non-teacher roles return ALL_TEACHER_PERMISSIONS (unused for students/admins).
 * - Legacy teachers where `permissions_json` is NULL/empty retain full access for backward compatibility.
 */
export function parseTeacherPermissions(
  permissionsJson: string | null | undefined,
  role?: string
): TeacherPermissions {
  if (role && role !== "teacher") {
    return { ...ALL_TEACHER_PERMISSIONS };
  }
  if (!permissionsJson || !permissionsJson.trim()) {
    return { ...ALL_TEACHER_PERMISSIONS };
  }
  try {
    const parsed = JSON.parse(permissionsJson);
    return normalizeTeacherPermissions(parsed, false);
  } catch {
    return { ...EMPTY_TEACHER_PERMISSIONS };
  }
}

export function hasTeacherPermission(
  permissions: TeacherPermissions | undefined | null,
  key: TeacherPermissionKey
): boolean {
  if (!permissions) return false;
  return Boolean(permissions[key]);
}

export function hasAnyPaperExamPermission(
  permissions: TeacherPermissions | undefined | null
): boolean {
  if (!permissions) return false;
  return Boolean(permissions.exam_mixer || permissions.omr_grader);
}

export function countEnabledTeacherPermissions(
  permissions: TeacherPermissions | undefined | null
): number {
  if (!permissions) return 0;
  return TEACHER_PERMISSION_LIST.filter((item) => permissions[item.key]).length;
}

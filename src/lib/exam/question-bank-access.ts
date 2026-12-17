import { getCurrentUser, type AuthUser } from "@/lib/auth/auth";
import { DEFAULT_THPT_SUBJECTS } from "@/lib/classroom/classroom-constants";
import type { DbClient } from "@/lib/db/db";

export interface QuestionBankFolderRow {
  id: number;
  teacher_id: number;
  subject_name: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  teacher_name?: string;
  teacher_email?: string;
}

export interface QuestionBankQuestionRow {
  id: number;
  folder_id: number;
  teacher_id: number;
  part: "I" | "II" | "III" | "IV";
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
  context_group_key: string;
  context_order: number;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
  assets_json: string;
  created_at: string;
  updated_at: string;
}

export type QuestionAccessResult =
  | {
      ok: true;
      question: QuestionBankQuestionRow;
    }
  | {
      ok: false;
      status: 403 | 404;
      error: string;
    };

export type QuestionBankActorResult =
  | {
      ok: true;
      user: AuthUser;
      isSuperAdmin: boolean;
      readOnly: boolean;
    }
  | {
      ok: false;
      status: 401 | 403;
      error: string;
    };

export type FolderAccessResult =
  | {
      ok: true;
      folder: QuestionBankFolderRow;
      readOnly: boolean;
    }
  | {
      ok: false;
      status: 403 | 404;
      error: string;
    };

export function isValidBankSubject(subject: string): boolean {
  const trimmed = subject.trim();
  return (DEFAULT_THPT_SUBJECTS as readonly string[]).includes(trimmed);
}

export async function getQuestionBankActor(
  mode: "read" | "write"
): Promise<QuestionBankActorResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  if (user.role === "superadmin") {
    if (mode === "read") {
      return { ok: true, user, isSuperAdmin: true, readOnly: true };
    }
    return {
      ok: false,
      status: 403,
      error: "Superadmin chỉ có quyền xem (chỉ đọc) đối với Kho đề của giáo viên.",
    };
  }

  if (user.role === "teacher") {
    if (!user.permissions.exams) {
      return {
        ok: false,
        status: 403,
        error: "Tài khoản chưa được cấp quyền Đề thi / Kho đề.",
      };
    }
    return { ok: true, user, isSuperAdmin: false, readOnly: false };
  }

  return {
    ok: false,
    status: 403,
    error: "Bạn không có quyền truy cập Kho đề.",
  };
}

export async function assertFolderOwner(
  db: DbClient,
  folderId: number,
  user: AuthUser
): Promise<FolderAccessResult> {
  const folder = await db.get<QuestionBankFolderRow>(
    `SELECT f.id, f.teacher_id, f.subject_name, f.name, f.description, f.created_at, f.updated_at,
            u.name AS teacher_name, u.email AS teacher_email
     FROM question_bank_folders f
     JOIN users u ON u.id = f.teacher_id
     WHERE f.id = ?`,
    folderId
  );

  if (!folder) {
    return { ok: false, status: 404, error: "Không tìm thấy thư mục kho đề." };
  }

  if (folder.teacher_id !== user.id) {
    return {
      ok: false,
      status: 403,
      error: "Bạn không có quyền chỉnh sửa hoặc xóa thư mục của giáo viên khác.",
    };
  }

  return { ok: true, folder, readOnly: false };
}

export async function assertFolderReadable(
  db: DbClient,
  folderId: number,
  user: AuthUser
): Promise<FolderAccessResult> {
  const folder = await db.get<QuestionBankFolderRow>(
    `SELECT f.id, f.teacher_id, f.subject_name, f.name, f.description, f.created_at, f.updated_at,
            u.name AS teacher_name, u.email AS teacher_email
     FROM question_bank_folders f
     JOIN users u ON u.id = f.teacher_id
     WHERE f.id = ?`,
    folderId
  );

  if (!folder) {
    return { ok: false, status: 404, error: "Không tìm thấy thư mục kho đề." };
  }

  if (user.role === "superadmin") {
    return { ok: true, folder, readOnly: true };
  }

  if (folder.teacher_id !== user.id) {
    return {
      ok: false,
      status: 403,
      error: "Bạn không có quyền truy cập thư mục của giáo viên khác.",
    };
  }

  return { ok: true, folder, readOnly: false };
}

export async function assertQuestionOwner(
  db: DbClient,
  questionId: number,
  user: AuthUser
): Promise<QuestionAccessResult> {
  const question = await db.get<QuestionBankQuestionRow>(
    `SELECT id, folder_id, teacher_id, part, question_type, context_group_key, context_order,
            content, option_a, option_b, option_c, option_d, correct_option, explanation,
            points, assets_json, created_at, updated_at
     FROM question_bank_questions
     WHERE id = ?`,
    questionId
  );

  if (!question) {
    return { ok: false, status: 404, error: "Không tìm thấy câu hỏi trong kho đề." };
  }

  if (question.teacher_id !== user.id) {
    return {
      ok: false,
      status: 403,
      error: "Bạn không có quyền chỉnh sửa hoặc xóa câu hỏi của giáo viên khác.",
    };
  }

  return { ok: true, question };
}

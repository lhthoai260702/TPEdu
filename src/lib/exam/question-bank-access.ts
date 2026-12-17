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

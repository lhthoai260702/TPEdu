import type { DbExecutor } from "@/lib/db/db";
import { runWaitUntil } from "@/lib/shared/cf-wait-until";

export type AuditEntityType =
  | "exam"
  | "question_bank"
  | "quiz_game"
  | "assignment"
  | "classroom"
  | "student"
  | "user"
  | "system";

export interface AuditActor {
  id: number;
  name: string;
  email: string;
  role: string;
}

export interface RecordAuditLogInput {
  actor: AuditActor;
  action: string;
  entityType: AuditEntityType;
  entityId?: string | number | null;
  entityTitle?: string;
  summary: string;
  details?: Record<string, unknown>;
}

export const AUDIT_ENTITY_LABELS: Record<AuditEntityType, string> = {
  exam: "Đề thi",
  question_bank: "Kho đề",
  quiz_game: "Đấu trường",
  assignment: "Bài tập",
  classroom: "Lớp học",
  student: "Học sinh",
  user: "Tài khoản",
  system: "Hệ thống",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "exam.create": "Tạo đề thi",
  "exam.update": "Cập nhật đề thi",
  "exam.delete": "Xóa đề thi",
  "quiz_game.create": "Tạo đấu trường",
  "quiz_game.status": "Điều khiển đấu trường",
  "quiz_game.delete": "Xóa đấu trường",
  "assignment.create": "Tạo bài tập",
  "assignment.delete": "Xóa bài tập",
  "classroom.create": "Tạo lớp học",
  "classroom.update": "Cập nhật lớp học",
  "classroom.delete": "Xóa lớp học",
  "student.add": "Thêm học sinh vào lớp",
  "student.import": "Nhập học sinh từ Excel",
  "student.remove": "Xóa học sinh khỏi lớp",
  "student.reset_password": "Đổi mật khẩu học sinh",
  "user.create": "Tạo tài khoản",
  "user.update": "Cập nhật tài khoản",
  "user.reset_password": "Đổi mật khẩu tài khoản",
  "user.delete": "Xóa tài khoản",
  "system.prune_logs": "Dọn nhật ký cũ",
  "exam_archive.download": "Tải bản mã hóa đề trộn",
  "exam_archive.delete": "Xóa bản lưu đề trộn",
  "question_bank.import": "Nhập câu hỏi vào kho đề",
  "question_bank.generate_exam": "Tạo đề thi từ kho đề",
};

/**
 * Lightweight, non-blocking audit log writer for teacher/admin actions.
 * Never throws so it cannot disrupt the primary business action.
 */
export async function recordAuditLog(
  db: DbExecutor,
  input: RecordAuditLogInput
): Promise<void> {
  try {
    let detailsStr = "{}";
    if (input.details && Object.keys(input.details).length > 0) {
      const serialized = JSON.stringify(input.details);
      detailsStr = serialized.length > 2000 ? serialized.slice(0, 2000) : serialized;
    }

    runWaitUntil(
      db.run(
        `INSERT INTO audit_logs
         (actor_id, actor_name, actor_email, actor_role, action, entity_type, entity_id, entity_title, summary, details_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        input.actor.id,
        String(input.actor.name || "").slice(0, 160),
        String(input.actor.email || "").slice(0, 160),
        String(input.actor.role || "").slice(0, 40),
        String(input.action || "").slice(0, 80),
        input.entityType,
        input.entityId !== undefined && input.entityId !== null ? String(input.entityId) : "",
        String(input.entityTitle || "").slice(0, 240),
        String(input.summary || "").slice(0, 400),
        detailsStr
      )
    );
  } catch (err) {
    console.error("[audit-log] Failed to record audit log:", err);
  }
}

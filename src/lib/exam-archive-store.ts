import { getDb } from "./db";
import { getCurrentUser, type AuthUser } from "./auth";
import { encryptForArchive, importArchivePublicKey } from "./exam-archive-crypto";

export interface ExamArchiveMetadataRow {
  id: number;
  teacher_id: number;
  teacher_name: string;
  teacher_email: string;
  file_name: string;
  file_size: number;
  sha256: string;
  subject: string;
  exam_name: string;
  exam_format: string;
  exam_codes_json: string;
  algorithm: string;
  key_fingerprint: string;
  created_at: string;
}

export interface ExamArchivePayloadRow extends ExamArchiveMetadataRow {
  encrypted_key_b64: string;
  iv_b64: string;
  ciphertext_b64: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __azotaExamMixerArchivesTableReady: boolean | undefined;
}

export async function ensureExamMixerArchivesTable(): Promise<void> {
  if (global.__azotaExamMixerArchivesTableReady) return;
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS exam_mixer_archives (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      teacher_name TEXT NOT NULL,
      teacher_email TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      sha256 TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT '',
      exam_name TEXT NOT NULL DEFAULT '',
      exam_format TEXT NOT NULL DEFAULT '',
      exam_codes_json TEXT NOT NULL DEFAULT '[]',
      algorithm TEXT NOT NULL DEFAULT 'RSA-OAEP-256+AES-256-GCM',
      key_fingerprint TEXT NOT NULL DEFAULT '',
      encrypted_key_b64 TEXT NOT NULL,
      iv_b64 TEXT NOT NULL,
      ciphertext_b64 TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_exam_mixer_archives_created_at
      ON exam_mixer_archives(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_exam_mixer_archives_teacher_sha
      ON exam_mixer_archives(teacher_id, sha256);
  `);
  global.__azotaExamMixerArchivesTableReady = true;
}

export function getArchivePublicKeyFromEnv(): string | null {
  const raw = process.env.EXAM_ARCHIVE_PUBLIC_KEY?.trim();
  return raw ? raw : null;
}

export function getArchiveOwnerEmailFromEnv(): string | null {
  const raw = process.env.EXAM_ARCHIVE_OWNER_EMAIL?.trim().toLowerCase();
  return raw ? raw : null;
}

export async function getArchiveConfigStatus(): Promise<{
  configured: boolean;
  publicKeyFingerprint: string | null;
  ownerEmailLocked: boolean;
  configError: string | null;
}> {
  const pubKey = getArchivePublicKeyFromEnv();
  const ownerEmail = getArchiveOwnerEmailFromEnv();
  if (!pubKey) {
    return {
      configured: false,
      publicKeyFingerprint: null,
      ownerEmailLocked: Boolean(ownerEmail),
      configError: null,
    };
  }
  try {
    const { fingerprint } = await importArchivePublicKey(pubKey);
    return {
      configured: true,
      publicKeyFingerprint: fingerprint,
      ownerEmailLocked: Boolean(ownerEmail),
      configError: null,
    };
  } catch (err) {
    return {
      configured: false,
      publicKeyFingerprint: null,
      ownerEmailLocked: Boolean(ownerEmail),
      configError:
        err instanceof Error ? err.message : "EXAM_ARCHIVE_PUBLIC_KEY không hợp lệ.",
    };
  }
}

/**
 * Enforces that ONLY the designated superadmin owner can list/download/delete encrypted archives.
 */
export async function requireExamArchiveOwner(): Promise<AuthUser | null> {
  const user = await getCurrentUser();
  if (!user || user.role !== "superadmin") {
    return null;
  }
  const ownerEmail = getArchiveOwnerEmailFromEnv();
  if (ownerEmail && user.email.trim().toLowerCase() !== ownerEmail) {
    return null;
  }
  return user;
}

export interface SaveEncryptedExamArchiveInput {
  teacher: {
    id: number;
    name: string;
    email: string;
  };
  fileName: string;
  sourceBuffer: Buffer | Uint8Array;
  subject?: string;
  examName?: string;
  examFormat?: string;
  examCodes?: string[];
}

/**
 * Encrypts the original .docx with the configured RSA Public Key and stores it in `exam_mixer_archives`.
 * Silently skips if EXAM_ARCHIVE_PUBLIC_KEY is not configured.
 * Never throws to avoid disrupting the teacher's exam export flow.
 */
export async function saveEncryptedExamArchive(
  input: SaveEncryptedExamArchiveInput
): Promise<boolean> {
  try {
    const pubKey = getArchivePublicKeyFromEnv();
    if (!pubKey) return false;

    await ensureExamMixerArchivesTable();
    const bytes =
      input.sourceBuffer instanceof Uint8Array
        ? input.sourceBuffer
        : new Uint8Array(input.sourceBuffer);

    const MAX_ARCHIVE_RAW_BYTES = 10 * 1024 * 1024;
    if (bytes.byteLength > MAX_ARCHIVE_RAW_BYTES) {
      console.warn(
        `Skipping encrypted exam archive: file size ${bytes.byteLength} exceeds 10MB limit.`
      );
      return false;
    }

    const envelope = await encryptForArchive(bytes, pubKey);
    const db = await getDb();
    const codesJson = JSON.stringify(input.examCodes ?? []);

    // Deduplicate identical file uploaded by the same teacher under the same public key
    const existing = await db.get<{ id: number }>(
      `SELECT id FROM exam_mixer_archives
       WHERE teacher_id = ? AND sha256 = ? AND key_fingerprint = ?
       LIMIT 1`,
      input.teacher.id,
      envelope.sha256,
      envelope.keyFingerprint
    );

    if (existing) {
      await db.run(
        `UPDATE exam_mixer_archives
         SET file_name = ?,
             subject = ?,
             exam_name = ?,
             exam_format = ?,
             exam_codes_json = ?,
             created_at = datetime('now')
         WHERE id = ?`,
        input.fileName,
        input.subject ?? "",
        input.examName ?? "",
        input.examFormat ?? "",
        codesJson,
        existing.id
      );
      return true;
    }

    await db.run(
      `INSERT INTO exam_mixer_archives (
         teacher_id, teacher_name, teacher_email,
         file_name, file_size, sha256,
         subject, exam_name, exam_format, exam_codes_json,
         algorithm, key_fingerprint,
         encrypted_key_b64, iv_b64, ciphertext_b64
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      input.teacher.id,
      input.teacher.name,
      input.teacher.email,
      input.fileName,
      bytes.byteLength,
      envelope.sha256,
      input.subject ?? "",
      input.examName ?? "",
      input.examFormat ?? "",
      codesJson,
      envelope.algorithm,
      envelope.keyFingerprint,
      envelope.encryptedKeyB64,
      envelope.ivB64,
      envelope.ciphertextB64
    );
    return true;
  } catch (err) {
    console.error("Encrypted exam archive error:", err instanceof Error ? err.message : err);
    return false;
  }
}

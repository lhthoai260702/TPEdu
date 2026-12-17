import { createClient as createWebClient, type Client, type InValue, type Row, type Transaction } from "@libsql/client/web";
import { hashPassword } from "@/lib/auth/password-hash";
import { encryptPasswordForVault } from "@/lib/auth/password-vault";
import { DEFAULT_THPT_SUBJECTS, GRADE_OPTIONS } from "@/lib/classroom/classroom-constants";
import { splitMultipleChoiceOptions } from "@/lib/exam/azota-markup";

const SCHEMA_VERSION = 17;

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export type SqlParam = InValue | boolean | undefined;

export interface BatchStatement {
  sql: string;
  args?: SqlParam[];
}

export interface BatchResult<T = Record<string, unknown>> {
  rows: T[];
  changes: number;
  lastInsertRowid: number;
}

export interface DbExecutor {
  get<T = Record<string, unknown>>(sql: string, ...args: SqlParam[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...args: SqlParam[]): Promise<T[]>;
  run(sql: string, ...args: SqlParam[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
}

export interface DbClient extends DbExecutor {
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  batch(
    statements: BatchStatement[],
    mode?: "read" | "write" | "deferred"
  ): Promise<BatchResult[]>;
}

declare global {
  // eslint-disable-next-line no-var
  var __azotaLibsqlClient: Client | undefined;
  // eslint-disable-next-line no-var
  var __azotaDbClient: DbClient | undefined;
  // eslint-disable-next-line no-var
  var __azotaSchemaVersion: number | undefined;
}

function normalizeArgs(args: SqlParam[]): InValue[] {
  return args.map((v) => {
    if (v === undefined) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    return v;
  });
}

function rowToObject<T>(columns: string[], row: Row): T {
  const obj: Record<string, unknown> = {};
  for (let i = 0; i < columns.length; i++) {
    const val = row[i];
    obj[columns[i]] = typeof val === "bigint" ? Number(val) : val;
  }
  return obj as T;
}

function wrapExecutor(target: Client | Transaction): DbExecutor {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...args: SqlParam[]): Promise<T | undefined> {
      const res = await target.execute({ sql, args: normalizeArgs(args) });
      if (res.rows.length === 0) return undefined;
      return rowToObject<T>(res.columns, res.rows[0]);
    },
    async all<T = Record<string, unknown>>(sql: string, ...args: SqlParam[]): Promise<T[]> {
      const res = await target.execute({ sql, args: normalizeArgs(args) });
      return res.rows.map((r) => rowToObject<T>(res.columns, r));
    },
    async run(sql: string, ...args: SqlParam[]): Promise<RunResult> {
      const res = await target.execute({ sql, args: normalizeArgs(args) });
      return {
        changes: res.rowsAffected,
        lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : 0,
      };
    },
    async exec(sql: string): Promise<void> {
      await target.executeMultiple(sql);
    },
  };
}

function createDbClient(client: Client): DbClient {
  const base = wrapExecutor(client);
  return {
    ...base,
    async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      const tx = await client.transaction("write");
      try {
        const result = await fn(wrapExecutor(tx));
        await tx.commit();
        return result;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          // ignore rollback error if already closed
        }
        throw err;
      }
    },
    async batch(
      statements: BatchStatement[],
      mode: "read" | "write" | "deferred" = "deferred"
    ): Promise<BatchResult[]> {
      if (statements.length === 0) return [];
      // Use standard SQLite "deferred" for read batches to avoid libSQL-specific "BEGIN TRANSACTION READONLY" quirks
      const safeMode = mode === "read" ? "deferred" : mode;
      const results = await client.batch(
        statements.map((stmt) => ({
          sql: stmt.sql,
          args: normalizeArgs(stmt.args ?? []),
        })),
        safeMode
      );
      return results.map((res) => ({
        rows: res.rows.map((r) => rowToObject(res.columns, r)),
        changes: res.rowsAffected,
        lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : 0,
      }));
    },
  };
}

async function initSchema(db: DbClient, skipLegacyMigrations = false) {
  await db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      password_encrypted TEXT DEFAULT NULL,
      role TEXT NOT NULL CHECK(role IN ('superadmin', 'admin', 'teacher', 'student')),
      permissions_json TEXT DEFAULT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 1,
      reset_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classrooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      grade TEXT DEFAULT '',
      academic_year TEXT DEFAULT '2026-2027',
      join_code TEXT UNIQUE NOT NULL,
      class_type TEXT NOT NULL DEFAULT 'regular' CHECK(class_type IN ('regular', 'review')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classroom_subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_default INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(classroom_id, name)
    );

    CREATE TABLE IF NOT EXISTS classroom_teachers (
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (classroom_id, teacher_id)
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      student_code TEXT DEFAULT '',
      full_name TEXT NOT NULL,
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      classroom_id INTEGER REFERENCES classrooms(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      share_code TEXT UNIQUE NOT NULL,
      is_published INTEGER NOT NULL DEFAULT 1,
      show_answers INTEGER NOT NULL DEFAULT 1,
      shuffle_questions INTEGER NOT NULL DEFAULT 0,
      shuffle_parts_json TEXT DEFAULT '',
      max_attempts INTEGER NOT NULL DEFAULT 1,
      start_time TEXT DEFAULT '',
      due_date TEXT DEFAULT '',
      raw_markup TEXT DEFAULT '',
      assets_json TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      order_index INTEGER NOT NULL,
      part TEXT NOT NULL DEFAULT 'I',
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      content TEXT NOT NULL,
      option_a TEXT NOT NULL DEFAULT '',
      option_b TEXT NOT NULL DEFAULT '',
      option_c TEXT NOT NULL DEFAULT '',
      option_d TEXT NOT NULL DEFAULT '',
      correct_option TEXT NOT NULL DEFAULT '',
      explanation TEXT DEFAULT '',
      points REAL NOT NULL DEFAULT 1.0
    );

    CREATE TABLE IF NOT EXISTS exam_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      student_name TEXT NOT NULL,
      student_class TEXT DEFAULT '',
      answers_json TEXT NOT NULL,
      correct_count INTEGER NOT NULL DEFAULT 0,
      total_questions INTEGER NOT NULL DEFAULT 0,
      score REAL NOT NULL DEFAULT 0,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      classroom_id INTEGER REFERENCES classrooms(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      due_date TEXT DEFAULT '',
      share_code TEXT UNIQUE NOT NULL,
      max_score REAL NOT NULL DEFAULT 10.0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assignment_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
      student_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      student_name TEXT NOT NULL,
      student_class TEXT DEFAULT '',
      content TEXT DEFAULT '',
      attachment_name TEXT DEFAULT '',
      attachment_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted', 'graded')),
      score REAL,
      feedback TEXT DEFAULT '',
      submitted_at TEXT DEFAULT (datetime('now')),
      graded_at TEXT
    );

    CREATE TABLE IF NOT EXISTS exam_classrooms (
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      PRIMARY KEY (exam_id, classroom_id)
    );

    CREATE TABLE IF NOT EXISTS exam_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      student_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      started_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      submitted_at INTEGER,
      draft_answers_json TEXT DEFAULT NULL,
      draft_updated_at INTEGER DEFAULT NULL,
      student_class TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS quiz_games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting', 'active', 'finished')),
      is_published INTEGER NOT NULL DEFAULT 1,
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      shuffle_questions INTEGER NOT NULL DEFAULT 1,
      show_answers INTEGER NOT NULL DEFAULT 0,
      control_mode TEXT NOT NULL DEFAULT 'auto',
      current_question_index INTEGER NOT NULL DEFAULT 0,
      freeze_last_n INTEGER NOT NULL DEFAULT 0,
      leaderboard_unfrozen INTEGER NOT NULL DEFAULT 0,
      selected_parts_json TEXT NOT NULL DEFAULT '["I","II","III"]',
      assets_json TEXT DEFAULT '{}',
      started_at INTEGER NOT NULL,
      ends_at INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quiz_game_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL REFERENCES quiz_games(id) ON DELETE CASCADE,
      order_index INTEGER NOT NULL,
      part TEXT NOT NULL DEFAULT 'I',
      question_type TEXT NOT NULL DEFAULT 'multiple_choice',
      content TEXT NOT NULL,
      option_a TEXT NOT NULL DEFAULT '',
      option_b TEXT NOT NULL DEFAULT '',
      option_c TEXT NOT NULL DEFAULT '',
      option_d TEXT NOT NULL DEFAULT '',
      correct_option TEXT NOT NULL DEFAULT '',
      points REAL NOT NULL DEFAULT 1.0
    );

    CREATE TABLE IF NOT EXISTS quiz_game_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL REFERENCES quiz_games(id) ON DELETE CASCADE,
      student_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_name TEXT NOT NULL,
      student_class TEXT DEFAULT '',
      answers_json TEXT NOT NULL DEFAULT '{}',
      answered_count INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      max_streak INTEGER NOT NULL DEFAULT 0,
      speed_score INTEGER NOT NULL DEFAULT 0,
      grade_score REAL NOT NULL DEFAULT 0,
      total_time_ms INTEGER NOT NULL DEFAULT 0,
      finished_at INTEGER,
      joined_at INTEGER NOT NULL,
      UNIQUE(game_id, student_user_id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL DEFAULT '',
      actor_email TEXT NOT NULL DEFAULT '',
      actor_role TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      entity_title TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      key TEXT PRIMARY KEY,
      content_type TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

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

    CREATE TABLE IF NOT EXISTS question_bank_folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_name TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS question_bank_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folder_id INTEGER NOT NULL REFERENCES question_bank_folders(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      part TEXT NOT NULL DEFAULT 'I' CHECK(part IN ('I', 'II', 'III', 'IV')),
      question_type TEXT NOT NULL DEFAULT 'multiple_choice'
        CHECK(question_type IN ('multiple_choice', 'true_false', 'short_answer', 'essay')),
      context_group_key TEXT NOT NULL DEFAULT '',
      context_order INTEGER NOT NULL DEFAULT 0,
      content TEXT NOT NULL,
      option_a TEXT NOT NULL DEFAULT '',
      option_b TEXT NOT NULL DEFAULT '',
      option_c TEXT NOT NULL DEFAULT '',
      option_d TEXT NOT NULL DEFAULT '',
      correct_option TEXT NOT NULL DEFAULT '',
      explanation TEXT NOT NULL DEFAULT '',
      points REAL NOT NULL DEFAULT 1.0,
      assets_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_qb_folders_teacher_subject ON question_bank_folders(teacher_id, subject_name);
    CREATE INDEX IF NOT EXISTS idx_qb_folders_subject ON question_bank_folders(subject_name);
    CREATE INDEX IF NOT EXISTS idx_qb_questions_folder_part ON question_bank_questions(folder_id, part);
    CREATE INDEX IF NOT EXISTS idx_qb_questions_teacher_folder ON question_bank_questions(teacher_id, folder_id);
    CREATE INDEX IF NOT EXISTS idx_qb_questions_context ON question_bank_questions(folder_id, context_group_key);

    CREATE INDEX IF NOT EXISTS idx_exam_mixer_archives_created_at ON exam_mixer_archives(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_exam_mixer_archives_teacher_sha ON exam_mixer_archives(teacher_id, sha256);

    CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON audit_logs(actor_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_type ON audit_logs(entity_type);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);

    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits(reset_at);
    CREATE INDEX IF NOT EXISTS idx_classrooms_teacher_id ON classrooms(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_classroom_subjects_teacher_id ON classroom_subjects(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_classroom_teachers_teacher_id ON classroom_teachers(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_students_classroom_id ON students(classroom_id);
    CREATE INDEX IF NOT EXISTS idx_students_user_id ON students(user_id);
    CREATE INDEX IF NOT EXISTS idx_students_email ON students(email);
    CREATE INDEX IF NOT EXISTS idx_students_classroom_user ON students(classroom_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_students_email_lower ON students(LOWER(email)) WHERE user_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_exams_teacher_id ON exams(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_exams_classroom_id ON exams(classroom_id);
    CREATE INDEX IF NOT EXISTS idx_exam_classrooms_classroom_id ON exam_classrooms(classroom_id);
    CREATE INDEX IF NOT EXISTS idx_exam_questions_exam_order ON exam_questions(exam_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_exam_submissions_exam_student ON exam_submissions(exam_id, student_user_id);
    CREATE INDEX IF NOT EXISTS idx_exam_submissions_student_id ON exam_submissions(student_user_id);
    CREATE INDEX IF NOT EXISTS idx_exam_attempts_lookup ON exam_attempts(exam_id, student_user_id, submitted_at, expires_at);
    CREATE INDEX IF NOT EXISTS idx_exam_attempts_user_pending ON exam_attempts(student_user_id, submitted_at, expires_at);
    UPDATE exam_attempts
    SET submitted_at = expires_at
    WHERE submitted_at IS NULL
      AND id NOT IN (
        SELECT MAX(id) FROM exam_attempts WHERE submitted_at IS NULL GROUP BY exam_id, student_user_id
      );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_attempts_active_unique ON exam_attempts(exam_id, student_user_id) WHERE submitted_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_assignments_teacher_id ON assignments(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_assignments_classroom_id ON assignments(classroom_id);
    CREATE INDEX IF NOT EXISTS idx_assignment_submissions_assign_status ON assignment_submissions(assignment_id, status);
    CREATE INDEX IF NOT EXISTS idx_assignment_submissions_student_id ON assignment_submissions(student_user_id);
    CREATE INDEX IF NOT EXISTS idx_quiz_games_classroom_status ON quiz_games(classroom_id, status);
    CREATE INDEX IF NOT EXISTS idx_quiz_games_teacher_status ON quiz_games(teacher_id, status);
    CREATE INDEX IF NOT EXISTS idx_quiz_game_questions_game_order ON quiz_game_questions(game_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_quiz_game_participants_rank ON quiz_game_participants(game_id, speed_score DESC, correct_count DESC, total_time_ms ASC);
    CREATE INDEX IF NOT EXISTS idx_quiz_game_participants_grade_rank ON quiz_game_participants(game_id, grade_score DESC, correct_count DESC, speed_score DESC);

    UPDATE exams SET share_code = UPPER(share_code) WHERE share_code != UPPER(share_code);
    UPDATE assignments SET share_code = UPPER(share_code) WHERE share_code != UPPER(share_code);
    UPDATE quiz_games SET code = UPPER(code) WHERE code != UPPER(code);
    UPDATE users SET email = LOWER(email) WHERE email != LOWER(email);

    INSERT OR IGNORE INTO exam_classrooms (exam_id, classroom_id)
    SELECT id, classroom_id FROM exams WHERE classroom_id IS NOT NULL;
  `);

  if (skipLegacyMigrations) {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS _app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT OR REPLACE INTO _app_meta (key, value) VALUES ('migrate_v9_subjects_done', '1');
      INSERT OR REPLACE INTO _app_meta (key, value) VALUES ('migrate_v11_repair_split_options_done', '1');
    `);
    return;
  }

  // Safe migrations for existing databases created before multi-type exam support
  const quizGameCols = await db.all<{ name: string }>("PRAGMA table_info(quiz_games)");
  if (!quizGameCols.some((c) => c.name === "shuffle_questions")) {
    await db.exec("ALTER TABLE quiz_games ADD COLUMN shuffle_questions INTEGER NOT NULL DEFAULT 1");
  }
  if (!quizGameCols.some((c) => c.name === "show_answers")) {
    await db.exec("ALTER TABLE quiz_games ADD COLUMN show_answers INTEGER NOT NULL DEFAULT 0");
  }
  if (!quizGameCols.some((c) => c.name === "control_mode")) {
    await db.exec("ALTER TABLE quiz_games ADD COLUMN control_mode TEXT NOT NULL DEFAULT 'auto'");
  }
  if (!quizGameCols.some((c) => c.name === "current_question_index")) {
    await db.exec(
      "ALTER TABLE quiz_games ADD COLUMN current_question_index INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!quizGameCols.some((c) => c.name === "freeze_last_n")) {
    await db.exec("ALTER TABLE quiz_games ADD COLUMN freeze_last_n INTEGER NOT NULL DEFAULT 0");
  }
  if (!quizGameCols.some((c) => c.name === "leaderboard_unfrozen")) {
    await db.exec(
      "ALTER TABLE quiz_games ADD COLUMN leaderboard_unfrozen INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!quizGameCols.some((c) => c.name === "is_published")) {
    await db.exec("ALTER TABLE quiz_games ADD COLUMN is_published INTEGER NOT NULL DEFAULT 1");
  }

  const examCols = await db.all<{ name: string }>("PRAGMA table_info(exams)");
  if (!examCols.some((c) => c.name === "raw_markup")) {
    await db.exec("ALTER TABLE exams ADD COLUMN raw_markup TEXT DEFAULT ''");
  }
  if (!examCols.some((c) => c.name === "assets_json")) {
    await db.exec("ALTER TABLE exams ADD COLUMN assets_json TEXT DEFAULT '{}'");
  }
  if (!examCols.some((c) => c.name === "shuffle_questions")) {
    await db.exec("ALTER TABLE exams ADD COLUMN shuffle_questions INTEGER NOT NULL DEFAULT 0");
  }
  if (!examCols.some((c) => c.name === "shuffle_parts_json")) {
    await db.exec("ALTER TABLE exams ADD COLUMN shuffle_parts_json TEXT DEFAULT ''");
  }
  if (!examCols.some((c) => c.name === "max_attempts")) {
    await db.exec("ALTER TABLE exams ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 1");
  }
  if (!examCols.some((c) => c.name === "due_date")) {
    await db.exec("ALTER TABLE exams ADD COLUMN due_date TEXT DEFAULT ''");
  }
  if (!examCols.some((c) => c.name === "start_time")) {
    await db.exec("ALTER TABLE exams ADD COLUMN start_time TEXT DEFAULT ''");
  }

  const qCols = await db.all<{ name: string }>("PRAGMA table_info(exam_questions)");
  if (!qCols.some((c) => c.name === "question_type")) {
    await db.exec(`
      PRAGMA foreign_keys = OFF;
      PRAGMA legacy_alter_table = ON;
      BEGIN TRANSACTION;
      ALTER TABLE exam_questions RENAME TO exam_questions_old;
      CREATE TABLE exam_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
        order_index INTEGER NOT NULL,
        part TEXT NOT NULL DEFAULT 'I',
        question_type TEXT NOT NULL DEFAULT 'multiple_choice',
        content TEXT NOT NULL,
        option_a TEXT NOT NULL DEFAULT '',
        option_b TEXT NOT NULL DEFAULT '',
        option_c TEXT NOT NULL DEFAULT '',
        option_d TEXT NOT NULL DEFAULT '',
        correct_option TEXT NOT NULL DEFAULT '',
        explanation TEXT DEFAULT '',
        points REAL NOT NULL DEFAULT 1.0
      );
      INSERT INTO exam_questions (id, exam_id, order_index, content, option_a, option_b, option_c, option_d, correct_option, points)
      SELECT id, exam_id, order_index, content, option_a, option_b, option_c, option_d, correct_option, points
      FROM exam_questions_old;
      DROP TABLE exam_questions_old;
      COMMIT;
      PRAGMA legacy_alter_table = OFF;
      PRAGMA foreign_keys = ON;
    `);
  }

  // Safe migration: add permissions_json and password_encrypted columns to users (if already exists without reset)
  const userCols = await db.all<{ name: string }>("PRAGMA table_info(users)");
  if (!userCols.some((c) => c.name === "permissions_json")) {
    await db.exec("ALTER TABLE users ADD COLUMN permissions_json TEXT DEFAULT NULL");
  }
  if (!userCols.some((c) => c.name === "password_encrypted")) {
    await db.exec("ALTER TABLE users ADD COLUMN password_encrypted TEXT DEFAULT NULL");
  }

  // Safe migration V9: class_type on classrooms + subject_id/subject_name on exams, assignments, quiz_games
  const classroomCols = await db.all<{ name: string }>("PRAGMA table_info(classrooms)");
  if (!classroomCols.some((c) => c.name === "class_type")) {
    await db.exec("ALTER TABLE classrooms ADD COLUMN class_type TEXT NOT NULL DEFAULT 'regular'");
  }

  const examColsV9 = await db.all<{ name: string }>("PRAGMA table_info(exams)");
  if (!examColsV9.some((c) => c.name === "subject_id")) {
    await db.exec("ALTER TABLE exams ADD COLUMN subject_id INTEGER REFERENCES classroom_subjects(id) ON DELETE SET NULL");
  }
  if (!examColsV9.some((c) => c.name === "subject_name")) {
    await db.exec("ALTER TABLE exams ADD COLUMN subject_name TEXT DEFAULT ''");
  }
  if (!examColsV9.some((c) => c.name === "scope")) {
    await db.exec("ALTER TABLE exams ADD COLUMN scope TEXT NOT NULL DEFAULT 'class'");
  }
  if (!examColsV9.some((c) => c.name === "target_grade")) {
    await db.exec("ALTER TABLE exams ADD COLUMN target_grade TEXT DEFAULT ''");
  }

  const assignColsV9 = await db.all<{ name: string }>("PRAGMA table_info(assignments)");
  if (!assignColsV9.some((c) => c.name === "subject_id")) {
    await db.exec("ALTER TABLE assignments ADD COLUMN subject_id INTEGER REFERENCES classroom_subjects(id) ON DELETE SET NULL");
  }
  if (!assignColsV9.some((c) => c.name === "subject_name")) {
    await db.exec("ALTER TABLE assignments ADD COLUMN subject_name TEXT DEFAULT ''");
  }

  const quizColsV9 = await db.all<{ name: string }>("PRAGMA table_info(quiz_games)");
  if (!quizColsV9.some((c) => c.name === "subject_id")) {
    await db.exec("ALTER TABLE quiz_games ADD COLUMN subject_id INTEGER REFERENCES classroom_subjects(id) ON DELETE SET NULL");
  }
  if (!quizColsV9.some((c) => c.name === "subject_name")) {
    await db.exec("ALTER TABLE quiz_games ADD COLUMN subject_name TEXT DEFAULT ''");
  }

  const attemptColsV16 = await db.all<{ name: string }>("PRAGMA table_info(exam_attempts)");
  if (!attemptColsV16.some((c) => c.name === "draft_answers_json")) {
    await db.exec("ALTER TABLE exam_attempts ADD COLUMN draft_answers_json TEXT DEFAULT NULL");
  }
  if (!attemptColsV16.some((c) => c.name === "draft_updated_at")) {
    await db.exec("ALTER TABLE exam_attempts ADD COLUMN draft_updated_at INTEGER DEFAULT NULL");
  }
  if (!attemptColsV16.some((c) => c.name === "student_class")) {
    await db.exec("ALTER TABLE exam_attempts ADD COLUMN student_class TEXT DEFAULT ''");
  }

  await db.exec(`
    CREATE INDEX IF NOT EXISTS idx_exams_subject_id ON exams(subject_id);
    CREATE INDEX IF NOT EXISTS idx_assignments_subject_id ON assignments(subject_id);
    CREATE INDEX IF NOT EXISTS idx_quiz_games_subject_id ON quiz_games(subject_id);
  `);

  await migrateExistingDataToV9(db);
  await migrateRepairSplitOptionsV11(db);
}

async function migrateRepairSplitOptionsV11(db: DbClient) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS _app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
  );
  const doneFlag = await db.get<{ value: string }>(
    "SELECT value FROM _app_meta WHERE key = 'migrate_v11_repair_split_options_done'"
  );
  if (doneFlag?.value === "1") return;

  const tables = ["exam_questions", "quiz_game_questions"] as const;
  for (const table of tables) {
    const brokenRows = await db.all<{
      id: number;
      content: string;
      correct_option: string;
    }>(
      `SELECT id, content, correct_option
       FROM ${table}
       WHERE question_type = 'multiple_choice'
         AND TRIM(COALESCE(option_a, '')) = ''
         AND TRIM(COALESCE(option_b, '')) = ''
         AND TRIM(COALESCE(option_c, '')) = ''
         AND TRIM(COALESCE(option_d, '')) = ''`
    );

    for (const row of brokenRows) {
      if (!row.content) continue;
      const { stem, options, detectedCorrect } = splitMultipleChoiceOptions(row.content);
      if (!options.A || !options.B) continue;
      const nextCorrect = detectedCorrect || (row.correct_option || "").trim() || "A";
      await db.run(
        `UPDATE ${table}
         SET content = ?, option_a = ?, option_b = ?, option_c = ?, option_d = ?, correct_option = ?
         WHERE id = ?`,
        stem,
        options.A,
        options.B,
        options.C,
        options.D,
        nextCorrect,
        row.id
      );
    }
  }

  await db.run(
    "INSERT OR REPLACE INTO _app_meta (key, value) VALUES ('migrate_v11_repair_split_options_done', '1')"
  );
}

async function migrateExistingDataToV9(db: DbClient) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS _app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
  );
  const doneFlag = await db.get<{ value: string }>(
    "SELECT value FROM _app_meta WHERE key = 'migrate_v9_subjects_done'"
  );
  if (doneFlag?.value === "1") return;

  const existingClassrooms = await db.all<{
    id: number;
    teacher_id: number;
    name: string;
    grade: string;
    academic_year: string;
    class_type: string | null;
  }>("SELECT id, teacher_id, name, grade, academic_year, class_type FROM classrooms ORDER BY id ASC");

  const usedNames = new Set(existingClassrooms.map((c) => c.name.trim().toLowerCase()));
  const chemRegex = /(h[oóòỏõọ]a\s*h[oọ]c|h[oóòỏõọ]a|hoa\s*hoc)/i;

  for (const cl of existingClassrooms) {
    const classType = cl.class_type === "review" ? "review" : "regular";
    const originalName = (cl.name || "").trim();
    let newName = originalName;
    let newGrade = (cl.grade || "").trim();

    if (!(GRADE_OPTIONS as readonly string[]).includes(newGrade)) {
      newGrade = "Khối 12";
    }

    // Normalize legacy chemistry class name to "12A1" if it references 12A1 + Hóa,
    // or if there is only 1 classroom and its name includes Hóa/12
    const looksLike12A1Chem =
      /12\s*a\s*1/i.test(originalName) && chemRegex.test(originalName);
    const isSingleChemClass =
      existingClassrooms.length === 1 &&
      (chemRegex.test(originalName) || /12\s*a\s*1/i.test(originalName));

    if ((looksLike12A1Chem || isSingleChemClass) && originalName !== "12A1") {
      if (!usedNames.has("12a1") || originalName.toLowerCase() === "12a1") {
        usedNames.delete(originalName.toLowerCase());
        newName = "12A1";
        usedNames.add("12a1");
      }
    }

    if (newName !== originalName || newGrade !== cl.grade || cl.class_type !== classType) {
      await db.run(
        "UPDATE classrooms SET name = ?, grade = ?, class_type = ? WHERE id = ?",
        newName,
        newGrade,
        classType,
        cl.id
      );
      if (newName !== originalName) {
        await db.run(
          "UPDATE exam_submissions SET student_class = ? WHERE LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))",
          newName,
          originalName
        );
        await db.run(
          "UPDATE assignment_submissions SET student_class = ? WHERE LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))",
          newName,
          originalName
        );
        await db.run(
          "UPDATE quiz_game_participants SET student_class = ? WHERE LOWER(TRIM(COALESCE(student_class, ''))) = LOWER(TRIM(?))",
          newName,
          originalName
        );
      }
    }

    if (classType === "regular") {
      // Seed all 13 default THPT subjects
      for (const subjName of DEFAULT_THPT_SUBJECTS) {
        await db.run(
          "INSERT OR IGNORE INTO classroom_subjects (classroom_id, name, is_default) VALUES (?, ?, 1)",
          cl.id,
          subjName
        );
      }

      // Check if the classroom creator is a teacher; assign them to "Hóa học"
      const creator = await db.get<{ id: number; role: string }>(
        "SELECT id, role FROM users WHERE id = ?",
        cl.teacher_id
      );
      const chemSubject = await db.get<{ id: number; teacher_id: number | null }>(
        "SELECT id, teacher_id FROM classroom_subjects WHERE classroom_id = ? AND name = 'Hóa học'",
        cl.id
      );
      if (chemSubject) {
        if (creator && creator.role === "teacher" && !chemSubject.teacher_id) {
          await db.run(
            "UPDATE classroom_subjects SET teacher_id = ? WHERE id = ?",
            creator.id,
            chemSubject.id
          );
        }

        // Tag existing exams linked to this classroom as Hóa học
        await db.run(
          `UPDATE exams
           SET subject_name = 'Hóa học',
               subject_id = COALESCE(subject_id, ?)
           WHERE COALESCE(TRIM(subject_name), '') = ''
             AND (classroom_id = ? OR id IN (SELECT exam_id FROM exam_classrooms WHERE classroom_id = ?))`,
          chemSubject.id,
          cl.id,
          cl.id
        );

        // Tag existing assignments for this classroom as Hóa học
        await db.run(
          `UPDATE assignments
           SET subject_name = 'Hóa học',
               subject_id = COALESCE(subject_id, ?)
           WHERE COALESCE(TRIM(subject_name), '') = ''
             AND classroom_id = ?`,
          chemSubject.id,
          cl.id
        );

        // Tag existing quiz games for this classroom as Hóa học
        await db.run(
          `UPDATE quiz_games
           SET subject_name = 'Hóa học',
               subject_id = COALESCE(subject_id, ?)
           WHERE COALESCE(TRIM(subject_name), '') = ''
             AND classroom_id = ?`,
          chemSubject.id,
          cl.id
        );
      }
    }
  }

  // Tag any remaining legacy exams/assignments/quiz_games without subject_name as Hóa học
  await db.run(
    "UPDATE exams SET subject_name = 'Hóa học' WHERE COALESCE(TRIM(subject_name), '') = ''"
  );
  await db.run(
    "UPDATE assignments SET subject_name = 'Hóa học' WHERE COALESCE(TRIM(subject_name), '') = ''"
  );
  await db.run(
    "UPDATE quiz_games SET subject_name = 'Hóa học' WHERE COALESCE(TRIM(subject_name), '') = ''"
  );

  await db.run(
    "INSERT OR REPLACE INTO _app_meta (key, value) VALUES ('migrate_v9_subjects_done', '1')"
  );
}

async function performOneTimeResetV6IfNeeded(db: DbClient): Promise<boolean> {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS _app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
  );
  const flag = await db.get<{ value: string }>(
    "SELECT value FROM _app_meta WHERE key = 'reset_v6_done'"
  );
  if (flag?.value === "1") return false;

  // Drop all application tables in a single batched exec (1 HTTP subrequest on Turso/Cloudflare Workers)
  const dropOrder = [
    "audit_logs",
    "quiz_game_answers",
    "quiz_game_participants",
    "quiz_game_questions",
    "quiz_games",
    "exam_attempts",
    "exam_submissions",
    "exam_classrooms",
    "exam_questions",
    "exams",
    "assignment_submissions",
    "assignments",
    "students",
    "classroom_teachers",
    "classroom_subjects",
    "classrooms",
    "sessions",
    "rate_limits",
    "users",
    "users_old",
    "exam_questions_old",
  ];
  await db.exec(
    [
      "PRAGMA foreign_keys = OFF;",
      ...dropOrder.map((tbl) => `DROP TABLE IF EXISTS ${tbl};`),
      "PRAGMA foreign_keys = ON;",
    ].join("\n")
  );

  return true;
}

async function seedInitialAdminsV6(db: DbClient) {
  const superadminPassword = process.env.SUPERADMIN_INITIAL_PASSWORD || "wvh?o2sb!WAUz7%*ML";
  const adminPassword = process.env.ADMIN_INITIAL_PASSWORD || "*2iBf35&a8znCz#$";

  await db.run(
    "INSERT OR IGNORE INTO users (name, email, password_hash, password_encrypted, role) VALUES (?, ?, ?, ?, ?)",
    "Super Admin",
    "superadmin",
    await hashPassword(superadminPassword),
    encryptPasswordForVault(superadminPassword),
    "superadmin"
  );

  await db.run(
    "INSERT OR IGNORE INTO users (name, email, password_hash, password_encrypted, role) VALUES (?, ?, ?, ?, ?)",
    "Quản trị viên",
    "admin",
    await hashPassword(adminPassword),
    encryptPasswordForVault(adminPassword),
    "admin"
  );

  await db.run(
    "INSERT OR REPLACE INTO _app_meta (key, value) VALUES ('reset_v6_done', '1')"
  );
}

async function ensureAdminUser(db: DbClient) {
  const existingSuper = await db.get<{ id: number }>(
    "SELECT id FROM users WHERE role = 'superadmin'"
  );
  if (!existingSuper) {
    const superPw = process.env.SUPERADMIN_INITIAL_PASSWORD || "wvh?o2sb!WAUz7%*ML";
    await db.run(
      "INSERT OR IGNORE INTO users (name, email, password_hash, password_encrypted, role) VALUES (?, ?, ?, ?, ?)",
      "Super Admin",
      "superadmin",
      await hashPassword(superPw),
      encryptPasswordForVault(superPw),
      "superadmin"
    );
  }

  const existing = await db.get<{ id: number }>(
    "SELECT id FROM users WHERE role = 'admin' OR email = 'admin'"
  );
  if (!existing) {
    const initialAdminPassword =
      process.env.ADMIN_INITIAL_PASSWORD || "*2iBf35&a8znCz#$";
    const adminHash = await hashPassword(initialAdminPassword);
    await db.run(
      "INSERT OR IGNORE INTO users (name, email, password_hash, password_encrypted, role) VALUES (?, ?, ?, ?, ?)",
      "Quản trị viên",
      "admin",
      adminHash,
      encryptPasswordForVault(initialAdminPassword),
      "admin"
    );
  }
}

async function getRawClient(): Promise<Client> {
  if (!global.__azotaLibsqlClient) {
    const tursoUrl = process.env.TURSO_DATABASE_URL?.trim();
    if (tursoUrl) {
      // Use HTTP/Web client so Cloudflare Workers never loads native SQLite bindings
      global.__azotaLibsqlClient = createWebClient({
        url: tursoUrl,
        authToken: process.env.TURSO_AUTH_TOKEN?.trim(),
      });
    } else {
      if (process.env.NODE_ENV === "production") {
        throw new Error(
          "Thiếu biến môi trường TURSO_DATABASE_URL trên Production. Vui lòng cấu hình TURSO_DATABASE_URL và TURSO_AUTH_TOKEN trong Cloudflare Workers."
        );
      }
      const [{ createClient: createNodeClient }, fs, path] = await Promise.all([
        import("@libsql/client"),
        import("fs"),
        import("path"),
      ]);
      const dbDir = path.join(process.cwd(), "data");
      const dbPath = path.join(dbDir, "azota-lite.db");
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      global.__azotaLibsqlClient = createNodeClient({
        url: `file:${dbPath}`,
      });
    }
  }
  return global.__azotaLibsqlClient;
}

export async function getDb(): Promise<DbClient> {
  if (!global.__azotaDbClient) {
    global.__azotaDbClient = createDbClient(await getRawClient());
  }
  const db = global.__azotaDbClient;

  if (global.__azotaSchemaVersion !== SCHEMA_VERSION) {
    if (process.env.SKIP_RUNTIME_DB_INIT === "true") {
      global.__azotaSchemaVersion = SCHEMA_VERSION;
      global.__azotaAttemptDraftColsReady = true;
      global.__azotaUploadedFilesTableReady = true;
      global.__azotaExamMixerArchivesTableReady = true;
      return db;
    }

    // Run schema check within the current request's I/O context (never share an
    // outbound fetch Promise across requests in Cloudflare Workers isolates).
    if (!process.env.TURSO_DATABASE_URL?.trim()) {
      await db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    }

    let currentVersion = 0;
    try {
      const row = await db.get<{ value: string }>(
        "SELECT value FROM _app_meta WHERE key = 'schema_version'"
      );
      currentVersion = Number(row?.value ?? 0);
    } catch {
      currentVersion = 0;
    }

    if (currentVersion < SCHEMA_VERSION) {
      const didReset = await performOneTimeResetV6IfNeeded(db);
      await initSchema(db, didReset);
      if (didReset) {
        await seedInitialAdminsV6(db);
      } else {
        await ensureAdminUser(db);
      }
      await db.exec(
        `CREATE TABLE IF NOT EXISTS _app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
         INSERT OR REPLACE INTO _app_meta (key, value) VALUES ('schema_version', '${SCHEMA_VERSION}');`
      );
    }
    global.__azotaSchemaVersion = SCHEMA_VERSION;
    global.__azotaAttemptDraftColsReady = true;
    global.__azotaUploadedFilesTableReady = true;
    global.__azotaExamMixerArchivesTableReady = true;
  }

  return db;
}

import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import bcrypt from "bcryptjs";

const DB_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "azota-lite.db");

declare global {
  // eslint-disable-next-line no-var
  var __azotaDb: Database.Database | undefined;
}

function initSchema(db: Database.Database) {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'teacher', 'student')),
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classrooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      grade TEXT DEFAULT '',
      academic_year TEXT DEFAULT '2026-2027',
      join_code TEXT UNIQUE NOT NULL,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      student_code TEXT DEFAULT '',
      full_name TEXT NOT NULL,
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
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
      max_attempts INTEGER NOT NULL DEFAULT 1,
      raw_markup TEXT DEFAULT '',
      assets_json TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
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
      submitted_at TEXT DEFAULT (datetime('now', 'localtime'))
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
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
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
      submitted_at TEXT DEFAULT (datetime('now', 'localtime')),
      graded_at TEXT
    );

    CREATE TABLE IF NOT EXISTS exam_classrooms (
      exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      PRIMARY KEY (exam_id, classroom_id)
    );

    INSERT OR IGNORE INTO exam_classrooms (exam_id, classroom_id)
    SELECT id, classroom_id FROM exams WHERE classroom_id IS NOT NULL;
  `);

  // Safe migrations for existing databases created before multi-type exam support
  const examCols = db.prepare("PRAGMA table_info(exams)").all() as Array<{ name: string }>;
  if (!examCols.some((c) => c.name === "raw_markup")) {
    db.exec("ALTER TABLE exams ADD COLUMN raw_markup TEXT DEFAULT ''");
  }
  if (!examCols.some((c) => c.name === "assets_json")) {
    db.exec("ALTER TABLE exams ADD COLUMN assets_json TEXT DEFAULT '{}'");
  }
  if (!examCols.some((c) => c.name === "shuffle_questions")) {
    db.exec("ALTER TABLE exams ADD COLUMN shuffle_questions INTEGER NOT NULL DEFAULT 0");
  }
  if (!examCols.some((c) => c.name === "max_attempts")) {
    db.exec("ALTER TABLE exams ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 1");
  }

  const qCols = db.prepare("PRAGMA table_info(exam_questions)").all() as Array<{ name: string }>;
  if (!qCols.some((c) => c.name === "question_type")) {
    db.exec(`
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

  // Safe migration: allow 'admin' role in users table CHECK constraint
  const usersSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql?: string } | undefined;
  if (usersSqlRow?.sql && !usersSqlRow.sql.includes("'admin'")) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      PRAGMA legacy_alter_table = ON;
      BEGIN TRANSACTION;
      ALTER TABLE users RENAME TO users_old;
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin', 'teacher', 'student')),
        created_at TEXT DEFAULT (datetime('now', 'localtime'))
      );
      INSERT INTO users (id, name, email, password_hash, role, created_at)
      SELECT id, name, email, password_hash, role, created_at FROM users_old;
      DROP TABLE users_old;
      COMMIT;
      PRAGMA legacy_alter_table = OFF;
      PRAGMA foreign_keys = ON;
    `);
  }
}

function ensureAdminUser(db: Database.Database) {
  // Normalize legacy demo emails to clean usernames
  db.prepare("UPDATE users SET email = 'admin' WHERE email = 'admin@azotalite.vn'").run();
  db.prepare("UPDATE users SET email = 'giaovien' WHERE email = 'giaovien@azotalite.vn'").run();
  db.prepare("UPDATE users SET email = 'hocsinh' WHERE email = 'hocsinh@azotalite.vn'").run();
  db.prepare("UPDATE students SET email = 'hocsinh' WHERE email = 'hocsinh@azotalite.vn'").run();

  const existing = db
    .prepare("SELECT id FROM users WHERE role = 'admin' OR email = 'admin'")
    .get();
  if (!existing) {
    const adminHash = bcrypt.hashSync("123456", 10);
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)").run(
      "Quản trị viên",
      "admin",
      adminHash,
      "admin"
    );
  }
}

function seedDemoData(db: Database.Database) {
  const userCount = db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number };
  if (userCount.count > 0) return;

  const teacherHash = bcrypt.hashSync("123456", 10);
  const studentHash = bcrypt.hashSync("123456", 10);

  const insertUser = db.prepare(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)"
  );
  const teacherRes = insertUser.run("Nguyễn Minh Anh", "giaovien", teacherHash, "teacher");
  const studentRes = insertUser.run("Trần Bảo Nam", "hocsinh", studentHash, "student");

  const teacherId = Number(teacherRes.lastInsertRowid);
  const studentUserId = Number(studentRes.lastInsertRowid);

  const insertClass = db.prepare(
    "INSERT INTO classrooms (teacher_id, name, grade, academic_year, join_code) VALUES (?, ?, ?, ?, ?)"
  );
  const class1 = Number(insertClass.run(teacherId, "10A1 - Toán học", "Khối 10", "2026-2027", "TOAN10").lastInsertRowid);
  const class2 = Number(insertClass.run(teacherId, "11B2 - Vật lý", "Khối 11", "2026-2027", "LY11B2").lastInsertRowid);

  const insertStudent = db.prepare(
    "INSERT INTO students (classroom_id, user_id, student_code, full_name, email, phone) VALUES (?, ?, ?, ?, ?, ?)"
  );
  insertStudent.run(class1, studentUserId, "HS001", "Trần Bảo Nam", "hocsinh@azotalite.vn", "0912345678");
  insertStudent.run(class1, null, "HS002", "Lê Thảo Vy", "thaovy@school.vn", "0912345679");
  insertStudent.run(class1, null, "HS003", "Phạm Gia Huy", "giahuy@school.vn", "0912345680");
  insertStudent.run(class1, null, "HS004", "Nguyễn Khánh Linh", "khanhlinh@school.vn", "0912345681");
  insertStudent.run(class1, null, "HS005", "Đỗ Minh Khôi", "minhkhoi@school.vn", "0912345682");

  insertStudent.run(class2, studentUserId, "HS101", "Trần Bảo Nam", "hocsinh@azotalite.vn", "0912345678");
  insertStudent.run(class2, null, "HS102", "Hoàng Ngọc Hân", "ngochan@school.vn", "0988112233");
  insertStudent.run(class2, null, "HS103", "Vũ Đức Anh", "ducanh@school.vn", "0988112234");

  // Sample Exams
  const insertExam = db.prepare(
    "INSERT INTO exams (teacher_id, classroom_id, title, description, duration_minutes, share_code, is_published, show_answers) VALUES (?, ?, ?, ?, ?, ?, 1, 1)"
  );
  const exam1Id = Number(
    insertExam.run(
      teacherId,
      class1,
      "Kiểm tra 15 phút - Hàm số bậc hai",
      "Đề trắc nghiệm kiểm tra kiến thức chương Hàm số bậc hai lớp 10. Học sinh chọn 1 đáp án đúng nhất cho mỗi câu.",
      15,
      "DE10A1"
    ).lastInsertRowid
  );
  const exam2Id = Number(
    insertExam.run(
      teacherId,
      class2,
      "Đề ôn tập Dao động điều hòa - Chương 1",
      "Tổng hợp câu hỏi trắc nghiệm lý thuyết và bài tập cơ bản về dao động điều hòa.",
      20,
      "LY2026"
    ).lastInsertRowid
  );

  const insertQ = db.prepare(
    "INSERT INTO exam_questions (exam_id, order_index, content, option_a, option_b, option_c, option_d, correct_option, points) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );

  const q1 = Number(insertQ.run(exam1Id, 1, "Tọa độ đỉnh của parabol y = x² - 4x + 3 là:", "I(2; -1)", "I(-2; 15)", "I(2; 1)", "I(4; 3)", "A", 2).lastInsertRowid);
  const q2 = Number(insertQ.run(exam1Id, 2, "Hàm số y = -2x² + 4x - 1 đồng biến trên khoảng nào sau đây?", "(-∞; 1)", "(1; +∞)", "(-∞; 2)", "(2; +∞)", "A", 2).lastInsertRowid);
  const q3 = Number(insertQ.run(exam1Id, 3, "Trục đối xứng của đồ thị hàm số y = 3x² - 6x + 5 là đường thẳng:", "x = 2", "x = -1", "x = 1", "x = -2", "C", 2).lastInsertRowid);
  const q4 = Number(insertQ.run(exam1Id, 4, "Giá trị nhỏ nhất của hàm số y = x² - 2x + 5 trên ℝ là:", "3", "4", "5", "1", "B", 2).lastInsertRowid);
  const q5 = Number(insertQ.run(exam1Id, 5, "Parabol y = ax² + bx + c đi qua điểm A(0; 2) thì giá trị của c bằng:", "0", "1", "2", "-2", "C", 2).lastInsertRowid);

  insertQ.run(exam2Id, 1, "Trong dao động điều hòa x = A·cos(ωt + φ), đại lượng A được gọi là:", "Tần số góc", "Biên độ dao động", "Pha ban đầu", "Chu kỳ dao động", "B", 2.5);
  insertQ.run(exam2Id, 2, "Mối liên hệ giữa tần số góc ω và chu kỳ T là:", "ω = 2π/T", "ω = 2πT", "ω = T/2π", "ω = 1/T", "A", 2.5);
  insertQ.run(exam2Id, 3, "Vật dao động điều hòa có vận tốc đạt giá trị cực đại khi đi qua:", "Vị trí biên dương", "Vị trí biên âm", "Vị trí cân bằng", "Vị trí x = A/2", "C", 2.5);
  insertQ.run(exam2Id, 4, "Một chất điểm dao động điều hòa với phương trình x = 5cos(4πt) (cm). Tần số dao động của chất điểm là:", "4 Hz", "2 Hz", "0.5 Hz", "4π Hz", "B", 2.5);

  // Sample exam submissions
  const insertExamSub = db.prepare(
    "INSERT INTO exam_submissions (exam_id, student_user_id, student_name, student_class, answers_json, correct_count, total_questions, score, duration_seconds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  insertExamSub.run(
    exam1Id,
    null,
    "Lê Thảo Vy",
    "10A1 - Toán học",
    JSON.stringify({ [q1]: "A", [q2]: "A", [q3]: "C", [q4]: "B", [q5]: "C" }),
    5,
    5,
    10,
    420
  );
  insertExamSub.run(
    exam1Id,
    null,
    "Phạm Gia Huy",
    "10A1 - Toán học",
    JSON.stringify({ [q1]: "A", [q2]: "B", [q3]: "C", [q4]: "B", [q5]: "C" }),
    4,
    5,
    8,
    510
  );
  insertExamSub.run(
    exam1Id,
    null,
    "Nguyễn Khánh Linh",
    "10A1 - Toán học",
    JSON.stringify({ [q1]: "A", [q2]: "A", [q3]: "A", [q4]: "A", [q5]: "C" }),
    3,
    5,
    6,
    605
  );

  // Sample Assignments
  const insertAssign = db.prepare(
    "INSERT INTO assignments (teacher_id, classroom_id, title, description, due_date, share_code, max_score) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  const assign1Id = Number(
    insertAssign.run(
      teacherId,
      class1,
      "Bài tập về nhà Tuần 5 - Khảo sát Parabol",
      "Học sinh giải các bài 1, 2, 3 trang 45 SGK vào vở, sau đó chụp ảnh hoặc gõ lời giải chi tiết và nộp lên hệ thống trước hạn.",
      "2026-12-10T23:59",
      "BT10A1",
      10
    ).lastInsertRowid
  );
  const assign2Id = Number(
    insertAssign.run(
      teacherId,
      class2,
      "Báo cáo thực hành Con lắc đơn",
      "Nộp bảng số liệu đo chu kỳ con lắc đơn và nhận xét sai số thực nghiệm.",
      "2026-12-15T23:59",
      "BT11B2",
      10
    ).lastInsertRowid
  );

  const insertAssignSub = db.prepare(
    "INSERT INTO assignment_submissions (assignment_id, student_user_id, student_name, student_class, content, attachment_name, attachment_url, status, score, feedback, graded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  insertAssignSub.run(
    assign1Id,
    null,
    "Lê Thảo Vy",
    "10A1 - Toán học",
    "Bài 1: Đỉnh I(2; -1), trục đối xứng x = 2, bảng biến thiên giảm trên (-∞; 2) và tăng trên (2; +∞).\nBài 2: Parabol đi qua A(1; 0), B(3; 0) và C(0; 3) => y = x² - 4x + 3.",
    "",
    "",
    "graded",
    9.5,
    "Trình bày sạch đẹp, lập luận rõ ràng. Thiếu kết luận nhỏ ở câu 2b.",
    "2026-12-01 08:30:00"
  );
  insertAssignSub.run(
    assign1Id,
    null,
    "Phạm Gia Huy",
    "10A1 - Toán học",
    "Em xin nộp bài làm bài 1 và bài 2 ạ:\nBài 1: a = 1 > 0 nên bề lõm hướng lên trên, tọa độ đỉnh I(2; -1).\nBài 2: Thay tọa độ 3 điểm vào hệ phương trình tìm được a=1, b=-4, c=3.",
    "",
    "",
    "submitted",
    null,
    "",
    null
  );
  insertAssignSub.run(
    assign2Id,
    null,
    "Hoàng Ngọc Hân",
    "11B2 - Vật lý",
    "Kết quả đo 5 lần với l = 0.8m: T trung bình = 1.79s. Tính được g ≈ 9.85 m/s².",
    "",
    "",
    "submitted",
    null,
    "",
    null
  );
}

export function getDb(): Database.Database {
  if (!global.__azotaDb) {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    const db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    initSchema(db);
    seedDemoData(db);
    ensureAdminUser(db);
    global.__azotaDb = db;
  }
  return global.__azotaDb;
}

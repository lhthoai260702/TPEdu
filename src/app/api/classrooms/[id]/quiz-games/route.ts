import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { generateCode, getCurrentUser, isAdminRole } from "@/lib/auth";
import {
  buildTeacherSubjectFilterSql,
  getTeacherClassroomAccess,
} from "@/lib/classroom-access";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "teacher" && !user.permissions.classroom_games) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Đấu trường Quiz Game." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const classroomId = Number(id);
  const db = await getDb();

  const isAdmin = isAdminRole(user.role);
  let classroom: { id: number; name: string; teacher_id: number } | undefined;
  let subjectFilter: { clause: string; params: (string | number)[] } | null = null;

  if (isAdmin) {
    classroom = await db.get<{ id: number; name: string; teacher_id: number }>(
      "SELECT id, name, teacher_id FROM classrooms WHERE id = ?",
      classroomId
    );
  } else {
    const access = await getTeacherClassroomAccess(db, classroomId, user.id);
    if (access) {
      classroom = { id: access.id, name: access.name, teacher_id: access.teacher_id };
      subjectFilter = buildTeacherSubjectFilterSql(
        "g",
        access.class_type,
        access.assigned_subjects,
        user.id
      );
    }
  }

  if (!classroom) {
    return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
  }

  // Auto-mark expired active games as finished (only for auto-paced games)
  const now = Date.now();
  await db.run(
    "UPDATE quiz_games SET status = 'finished' WHERE classroom_id = ? AND status = 'active' AND COALESCE(control_mode, 'auto') != 'teacher' AND ends_at <= ?",
    classroomId,
    now
  );

  const games = subjectFilter
    ? await db.all(
        `SELECT g.*,
          (SELECT COUNT(*) FROM quiz_game_questions q WHERE q.game_id = g.id) as question_count,
          (SELECT COUNT(*) FROM quiz_game_participants p WHERE p.game_id = g.id) as participant_count,
          (SELECT ROUND(AVG(p.grade_score), 2) FROM quiz_game_participants p WHERE p.game_id = g.id) as avg_grade
         FROM quiz_games g
         WHERE g.classroom_id = ? AND (${subjectFilter.clause} OR g.teacher_id = ?)
         ORDER BY g.id DESC`,
        classroomId,
        ...subjectFilter.params,
        user.id
      )
    : await db.all(
        `SELECT g.*,
          (SELECT COUNT(*) FROM quiz_game_questions q WHERE q.game_id = g.id) as question_count,
          (SELECT COUNT(*) FROM quiz_game_participants p WHERE p.game_id = g.id) as participant_count,
          (SELECT ROUND(AVG(p.grade_score), 2) FROM quiz_game_participants p WHERE p.game_id = g.id) as avg_grade
         FROM quiz_games g
         WHERE g.classroom_id = ?
         ORDER BY g.id DESC`,
        classroomId
      );

  return NextResponse.json({ classroom, games });
}

interface IncomingQuestion {
  part?: string;
  question_type?: "multiple_choice" | "true_false" | "short_answer";
  content: string;
  option_a?: string;
  option_b?: string;
  option_c?: string;
  option_d?: string;
  correct_option?: string;
  points?: number;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role === "teacher" && !user.permissions.classroom_games) {
      return NextResponse.json(
        { error: "Tài khoản chưa được cấp quyền Đấu trường Quiz Game." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const classroomId = Number(id);
    const db = await getDb();

    const isAdmin = isAdminRole(user.role);
    let classroom: { id: number; name: string } | undefined;
    let resolvedSubjectId: number | null = null;
    let resolvedSubjectName = "";

    if (isAdmin) {
      classroom = await db.get<{ id: number; name: string }>(
        "SELECT id, name FROM classrooms WHERE id = ?",
        classroomId
      );
    } else {
      const access = await getTeacherClassroomAccess(db, classroomId, user.id);
      if (access) {
        classroom = { id: access.id, name: access.name };
        if (access.class_type === "regular" && access.assigned_subjects.length > 0) {
          resolvedSubjectId = access.assigned_subjects[0].id;
          resolvedSubjectName = access.assigned_subjects[0].name;
        }
      }
    }

    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }

    const body = await request.json();
    if (body.subject_id && Number(body.subject_id) > 0) {
      resolvedSubjectId = Number(body.subject_id);
    }
    if (typeof body.subject_name === "string" && body.subject_name.trim()) {
      resolvedSubjectName = body.subject_name.trim();
    }
    const title = String(body.title || "").trim() || `Đấu trường lấy điểm - ${classroom.name}`;
    const controlMode: "auto" | "teacher" = body.control_mode === "teacher" ? "teacher" : "auto";
    // Teacher-paced mode is unlimited time by default (duration_minutes = 0)
    const durationMinutes =
      controlMode === "teacher"
        ? 0
        : Math.min(180, Math.max(1, Math.round(Number(body.duration_minutes) || 15)));
    // When teacher controls question transitions, question shuffling is automatically disabled
    const shuffleQuestions =
      controlMode === "teacher"
        ? 0
        : body.shuffle_questions === undefined
          ? 1
          : body.shuffle_questions
            ? 1
            : 0;
    // When teacher controls question transitions, per-question student answer reveal is also disabled
    const showAnswers = controlMode === "teacher" ? 0 : body.show_answers ? 1 : 0;
    const startImmediately =
      body.start_immediately === undefined ? true : Boolean(body.start_immediately);
    // Always start in 'waiting' (Lobby) so students can join first before teacher clicks Start.
    // startImmediately = true => Lobby is open & visible to students; false => hidden draft prepared at home.
    const isPublished = startImmediately ? 1 : 0;
    const initialStatus: "waiting" | "active" = "waiting";
    const selectedParts: string[] = Array.isArray(body.selected_parts)
      ? body.selected_parts.map(String)
      : ["I", "II", "III"];
    const assets = body.assets && typeof body.assets === "object" ? body.assets : {};
    const questions: IncomingQuestion[] = Array.isArray(body.questions) ? body.questions : [];
    const rawFreeze = Math.floor(Number(body.freeze_last_n) || 0);
    const freezeLastN = Math.max(0, Math.min(rawFreeze, Math.max(0, questions.length - 1)));

    if (questions.length === 0) {
      return NextResponse.json(
        { error: "Cần ít nhất 1 câu hỏi để bắt đầu trò chơi." },
        { status: 400 }
      );
    }

    let code = generateCode("GM", 4);
    while (await db.get("SELECT id FROM quiz_games WHERE code = ?", code)) {
      code = generateCode("GM", 4);
    }

    const startedAt = Date.now();
    const endsAt = controlMode === "teacher" ? 0 : startedAt + durationMinutes * 60 * 1000;

    const gameId = await db.transaction(async (tx) => {
      const res = await tx.run(
        `INSERT INTO quiz_games
         (classroom_id, teacher_id, subject_id, subject_name, title, code, status, is_published, duration_minutes, shuffle_questions, show_answers, control_mode, current_question_index, freeze_last_n, leaderboard_unfrozen, selected_parts_json, assets_json, started_at, ends_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?, ?)`,
        classroomId,
        user.id,
        resolvedSubjectId,
        resolvedSubjectName,
        title,
        code,
        initialStatus,
        isPublished,
        durationMinutes,
        shuffleQuestions,
        showAnswers,
        controlMode,
        freezeLastN,
        JSON.stringify(selectedParts),
        JSON.stringify(assets),
        startedAt,
        endsAt
      );

      const createdGameId = Number(res.lastInsertRowid);
      const insertQSql = `INSERT INTO quiz_game_questions
         (game_id, order_index, part, question_type, content, option_a, option_b, option_c, option_d, correct_option, points)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

      const equalPoint = Math.round((10 / questions.length) * 1000) / 1000;
      for (let idx = 0; idx < questions.length; idx++) {
        const q = questions[idx];
        const qType =
          q.question_type === "true_false" || q.question_type === "short_answer"
            ? q.question_type
            : "multiple_choice";
        const pts = Number(q.points);
        await tx.run(
          insertQSql,
          createdGameId,
          idx + 1,
          q.part || (qType === "true_false" ? "II" : qType === "short_answer" ? "III" : "I"),
          qType,
          String(q.content || "").trim(),
          String(q.option_a || "").trim(),
          String(q.option_b || "").trim(),
          String(q.option_c || "").trim(),
          String(q.option_d || "").trim(),
          String(q.correct_option || "").trim(),
          Number.isFinite(pts) && pts > 0 ? pts : equalPoint
        );
      }

      return createdGameId;
    });

    const created = await db.get("SELECT * FROM quiz_games WHERE id = ?", gameId);

    await recordAuditLog(db, {
      actor: user,
      action: "quiz_game.create",
      entityType: "quiz_game",
      entityId: code,
      entityTitle: title,
      summary: `Tạo đấu trường "${title}" cho lớp ${classroom.name} (${questions.length} câu, mã ${code}).`,
      details: {
        classroom_id: classroomId,
        classroom_name: classroom.name,
        code,
        control_mode: controlMode,
        question_count: questions.length,
      },
    });

    return NextResponse.json({ game: created }, { status: 201 });
  } catch (err) {
    console.error("Create quiz game error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể khởi tạo trò chơi." },
      { status: 500 }
    );
  }
}

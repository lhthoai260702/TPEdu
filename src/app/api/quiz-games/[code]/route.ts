import { NextResponse } from "next/server";
import { getDb, type DbExecutor } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit-log";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import { shuffleArray } from "@/lib/exam-shuffle";
import {
  buildQuizLeaderboardState,
  type RawParticipantRow,
} from "@/lib/quiz-game-leaderboard";

interface QuizQuestionRow {
  id: number;
  order_index: number;
  part: string;
  question_type: "multiple_choice" | "true_false" | "short_answer";
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  points: number;
  correct_option?: string;
}

const QUIZ_META_CACHE_TTL_MS = 60_000;
const quizQuestionsCache = new Map<string, { data: QuizQuestionRow[]; cachedAt: number }>();
const rosterCountCache = new Map<number, { count: number; cachedAt: number }>();
const enrollmentCache = new Map<string, { enrolled: boolean; cachedAt: number }>();

async function getCachedQuizGameQuestions(
  db: DbExecutor,
  gameId: number,
  isLite: boolean,
  isTeacherOwner: boolean
): Promise<QuizQuestionRow[]> {
  const key = `${gameId}:${isLite ? "L" : "F"}:${isTeacherOwner ? "T" : "S"}`;
  const now = Date.now();
  const cached = quizQuestionsCache.get(key);
  if (cached && now - cached.cachedAt < QUIZ_META_CACHE_TTL_MS) {
    return cached.data;
  }
  const rows = await db.all<QuizQuestionRow>(
    isLite
      ? `SELECT id, order_index, part, question_type, points
                ${isTeacherOwner ? ", correct_option" : ""}
         FROM quiz_game_questions
         WHERE game_id = ?
         ORDER BY order_index ASC`
      : `SELECT id, order_index, part, question_type, content,
                option_a, option_b, option_c, option_d, points
                ${isTeacherOwner ? ", correct_option" : ""}
         FROM quiz_game_questions
         WHERE game_id = ?
         ORDER BY order_index ASC`,
    gameId
  );
  if (quizQuestionsCache.size >= 16) {
    const oldestKey = quizQuestionsCache.keys().next().value;
    if (oldestKey !== undefined) quizQuestionsCache.delete(oldestKey);
  }
  quizQuestionsCache.set(key, { data: rows, cachedAt: now });
  return rows;
}

async function getCachedRosterCount(db: DbExecutor, classroomId: number): Promise<number> {
  const now = Date.now();
  const cached = rosterCountCache.get(classroomId);
  if (cached && now - cached.cachedAt < QUIZ_META_CACHE_TTL_MS) {
    return cached.count;
  }
  const row = await db.get<{ c: number }>(
    "SELECT COUNT(*) as c FROM students WHERE classroom_id = ?",
    classroomId
  );
  const count = row?.c ?? 0;
  if (rosterCountCache.size >= 30) {
    const oldestKey = rosterCountCache.keys().next().value;
    if (oldestKey !== undefined) rosterCountCache.delete(oldestKey);
  }
  rosterCountCache.set(classroomId, { count, cachedAt: now });
  return count;
}

async function getCachedEnrollment(
  db: DbExecutor,
  classroomId: number,
  userId: number,
  email: string
): Promise<boolean> {
  const key = `${classroomId}:${userId}`;
  const now = Date.now();
  const cached = enrollmentCache.get(key);
  if (cached && now - cached.cachedAt < QUIZ_META_CACHE_TTL_MS) {
    return cached.enrolled;
  }
  const row = await db.get(
    `SELECT id FROM students
     WHERE classroom_id = ? AND (user_id = ? OR (user_id IS NULL AND LOWER(email) = LOWER(?)))`,
    classroomId,
    userId,
    email
  );
  const enrolled = Boolean(row);
  if (enrollmentCache.size >= 300) {
    const oldestKey = enrollmentCache.keys().next().value;
    if (oldestKey !== undefined) enrollmentCache.delete(oldestKey);
  }
  enrollmentCache.set(key, { enrolled, cachedAt: now });
  return enrolled;
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface QuizGameRow {
  id: number;
  classroom_id: number;
  teacher_id: number;
  title: string;
  code: string;
  status: "waiting" | "active" | "finished";
  is_published?: number;
  duration_minutes: number;
  shuffle_questions: number;
  show_answers: number;
  control_mode?: string;
  current_question_index?: number;
  freeze_last_n?: number;
  leaderboard_unfrozen?: number;
  selected_parts_json: string;
  assets_json: string;
  started_at: number;
  ends_at: number;
  created_at: string;
  classroom_name: string;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }

  const { code } = await context.params;
  const normalizedCode = code.trim().toUpperCase();
  const isLite = new URL(request.url).searchParams.get("lite") === "1";
  const db = await getDb();

  const game = await db.get<QuizGameRow>(
    `SELECT g.id, g.classroom_id, g.teacher_id, g.title, g.code, g.status, g.is_published,
            g.duration_minutes, g.shuffle_questions, g.show_answers, g.control_mode,
            g.current_question_index, g.freeze_last_n, g.leaderboard_unfrozen,
            g.selected_parts_json, ${isLite ? "'{}' as assets_json" : "g.assets_json"},
            g.started_at, g.ends_at, g.created_at, cl.name as classroom_name
     FROM quiz_games g
     JOIN classrooms cl ON cl.id = g.classroom_id
     WHERE g.code = ?`,
    normalizedCode
  );

  if (!game) {
    return NextResponse.json({ error: "Không tìm thấy phòng chơi." }, { status: 404 });
  }

  const now = Date.now();
  if (game.status === "active" && game.control_mode !== "teacher" && now >= game.ends_at) {
    await db.run("UPDATE quiz_games SET status = 'finished' WHERE id = ?", game.id);
    game.status = "finished";
  }

  const isTeacherOwner =
    isAdminRole(user.role) || (user.role === "teacher" && game.teacher_id === user.id);

  // If student, verify membership in this classroom (cached 60s to avoid 500 reads/min while polling)
  if (!isTeacherOwner) {
    const enrolled = await getCachedEnrollment(db, game.classroom_id, user.id, user.email);

    if (!enrolled) {
      return NextResponse.json(
        { error: "Bạn không thuộc lớp học đang tổ chức trò chơi này." },
        { status: 403 }
      );
    }

    const isPublished = game.is_published === undefined ? true : Boolean(game.is_published);
    if (!isPublished) {
      return NextResponse.json(
        { error: "Đấu trường này đang được giáo viên chuẩn bị, chưa mở phòng chờ." },
        { status: 403 }
      );
    }
  }

  const [rawQuestions, participants, rosterCount] = await Promise.all([
    getCachedQuizGameQuestions(db, game.id, isLite, isTeacherOwner),
    db.all<RawParticipantRow>(
      `SELECT id, student_user_id, student_name, student_class, answers_json,
              answered_count, correct_count, streak, max_streak,
              speed_score, grade_score, total_time_ms, finished_at, joined_at
       FROM quiz_game_participants
       WHERE game_id = ?
       ORDER BY grade_score DESC, correct_count DESC, speed_score DESC, total_time_ms ASC, joined_at ASC`,
      game.id
    ),
    getCachedRosterCount(db, game.classroom_id),
  ]);

  // Auto-register participant on first open while game is waiting (lobby) or active (avoids extra SELECT on every poll)
  if (
    !isTeacherOwner &&
    (game.status === "waiting" || game.status === "active") &&
    !participants.some((p) => p.student_user_id === user.id)
  ) {
    await db.run(
      `INSERT OR IGNORE INTO quiz_game_participants
       (game_id, student_user_id, student_name, student_class, joined_at)
       VALUES (?, ?, ?, ?, ?)`,
      game.id,
      user.id,
      user.name,
      game.classroom_name,
      now
    );
  }
  const rosterCountRow = { c: rosterCount };

  const controlMode: "auto" | "teacher" =
    game.control_mode === "teacher" ? "teacher" : "auto";
  const currentQuestionIndex = Math.max(
    0,
    Math.min(Number(game.current_question_index || 0), Math.max(0, rawQuestions.length - 1))
  );
  const freezeLastN = Math.max(0, Number(game.freeze_last_n || 0));
  const leaderboardUnfrozen = Boolean(game.leaderboard_unfrozen);

  // Deterministically shuffle question order per student when shuffle_questions is enabled (never in teacher control mode)
  const questions =
    isLite
      ? undefined
      : !isTeacherOwner && controlMode !== "teacher" && Boolean(game.shuffle_questions)
        ? shuffleArray(rawQuestions, createSeededRng(game.id * 100003 + user.id * 7919))
        : rawQuestions;

  const lbState = buildQuizLeaderboardState({
    questions: rawQuestions.map((q) => ({
      id: q.id,
      order_index: q.order_index,
      points: q.points,
    })),
    participants,
    controlMode,
    currentQuestionIndex,
    freezeLastN,
    leaderboardUnfrozen,
    status: game.status,
    includeReplayFrames: isTeacherOwner && !isLite,
  });

  // Parse answers_json at most once per participant for stats & myProgress
  const parsedAnswersByUserId = new Map<
    number,
    Record<string, { answer?: string; is_correct?: boolean; accuracy_ratio?: number }>
  >();
  if (isTeacherOwner || controlMode === "teacher") {
    for (const p of participants) {
      try {
        const parsed = JSON.parse(p.answers_json || "{}");
        parsedAnswersByUserId.set(
          p.student_user_id,
          parsed && typeof parsed === "object" ? parsed : {}
        );
      } catch {
        parsedAnswersByUserId.set(p.student_user_id, {});
      }
    }
  }

  // Count how many students answered the currently active question (for teacher-paced mode)
  // and build per-question answer distribution stats for the teacher screen
  let currentQuestionAnsweredCount = 0;
  const questionStats: Record<
    string,
    {
      answered_count: number;
      correct_count: number;
      option_counts: Record<string, number>;
      tf_item_correct?: number[];
      top_short_answers?: Array<{ answer: string; count: number; is_correct: boolean }>;
    }
  > = {};

  if (isTeacherOwner) {
    const qById = new Map(rawQuestions.map((q) => [String(q.id), q]));
    const shortMaps = new Map<
      string,
      Map<string, { display: string; count: number; is_correct: boolean }>
    >();

    for (const q of rawQuestions) {
      const qKey = String(q.id);
      questionStats[qKey] = {
        answered_count: 0,
        correct_count: 0,
        option_counts:
          q.question_type === "multiple_choice" ? { A: 0, B: 0, C: 0, D: 0 } : {},
        ...(q.question_type === "true_false" ? { tf_item_correct: [0, 0, 0, 0] } : {}),
      };
    }

    for (const p of participants) {
      const parsed = parsedAnswersByUserId.get(p.student_user_id) || {};

      for (const [qKey, rec] of Object.entries(parsed)) {
        const q = qById.get(qKey);
        const st = questionStats[qKey];
        if (!q || !st || !rec) continue;

        st.answered_count += 1;
        if (rec.is_correct) st.correct_count += 1;

        const ansStr = String(rec.answer || "").trim();
        if (q.question_type === "multiple_choice") {
          const letter = ansStr.toUpperCase();
          if (letter === "A" || letter === "B" || letter === "C" || letter === "D") {
            st.option_counts[letter] = (st.option_counts[letter] || 0) + 1;
          }
        } else if (q.question_type === "true_false" && st.tf_item_correct) {
          const expected = String(q.correct_option || "")
            .split(",")
            .map((s) => s.trim().toUpperCase());
          const given = ansStr.split(",").map((s) => s.trim().toUpperCase());
          for (let i = 0; i < 4; i++) {
            if (given[i] && expected[i] && given[i] === expected[i]) {
              st.tf_item_correct[i] += 1;
            }
          }
        } else if (q.question_type === "short_answer" && ansStr) {
          let m = shortMaps.get(qKey);
          if (!m) {
            m = new Map();
            shortMaps.set(qKey, m);
          }
          const normKey = ansStr.toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
          const prev = m.get(normKey);
          if (prev) {
            prev.count += 1;
          } else {
            m.set(normKey, {
              display: ansStr,
              count: 1,
              is_correct: Boolean(rec.is_correct),
            });
          }
        }
      }
    }

    for (const [qKey, m] of shortMaps.entries()) {
      const st = questionStats[qKey];
      if (!st) continue;
      st.top_short_answers = Array.from(m.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 6)
        .map((item) => ({
          answer: item.display,
          count: item.count,
          is_correct: item.is_correct,
        }));
    }

    if (controlMode === "teacher" && rawQuestions[currentQuestionIndex]) {
      const activeQId = String(rawQuestions[currentQuestionIndex].id);
      currentQuestionAnsweredCount = questionStats[activeQId]?.answered_count ?? 0;
    }
  } else if (controlMode === "teacher" && rawQuestions[currentQuestionIndex]) {
    const activeQId = String(rawQuestions[currentQuestionIndex].id);
    for (const p of participants) {
      const parsed = parsedAnswersByUserId.get(p.student_user_id);
      if (parsed && activeQId in parsed) {
        currentQuestionAnsweredCount += 1;
      }
    }
  }

  let myProgress: {
    answered_count: number;
    correct_count: number;
    streak: number;
    max_streak: number;
    speed_score: number;
    grade_score: number;
    finished_at: number | null;
    answers: Record<string, unknown>;
    rank: number | null;
    total_participants: number;
  } | null = null;

  if (!isTeacherOwner) {
    const me = participants.find((p) => p.student_user_id === user.id);

    if (me) {
      const rankEntry = lbState.leaderboard.find((p) => p.student_user_id === user.id);
      let parsedAnswers: Record<string, unknown> =
        parsedAnswersByUserId.get(me.student_user_id) || {};
      if (!parsedAnswersByUserId.has(me.student_user_id)) {
        try {
          parsedAnswers = JSON.parse(me.answers_json || "{}");
        } catch {
          parsedAnswers = {};
        }
      }
      myProgress = {
        answered_count: me.answered_count,
        correct_count: me.correct_count,
        streak: me.streak,
        max_streak: me.max_streak,
        speed_score: me.speed_score,
        grade_score: me.grade_score,
        finished_at: me.finished_at,
        answers: parsedAnswers,
        rank: rankEntry ? rankEntry.rank : null,
        total_participants: lbState.leaderboard.length,
      };
    }
  }

  let assets: Record<string, unknown> | undefined = undefined;
  if (!isLite) {
    try {
      assets = JSON.parse(game.assets_json || "{}");
    } catch {
      assets = {};
    }
  }

  return NextResponse.json({
    game: {
      id: game.id,
      classroom_id: game.classroom_id,
      classroom_name: game.classroom_name,
      title: game.title,
      code: game.code,
      status: game.status,
      is_published: game.is_published === undefined ? true : Boolean(game.is_published),
      duration_minutes: game.duration_minutes,
      shuffle_questions: controlMode !== "teacher" && Boolean(game.shuffle_questions),
      show_answers: controlMode !== "teacher" && Boolean(game.show_answers),
      control_mode: controlMode,
      current_question_index: currentQuestionIndex,
      current_question_answered_count: currentQuestionAnsweredCount,
      freeze_last_n: lbState.freeze_last_n,
      freeze_threshold: lbState.freeze_threshold,
      leaderboard_unfrozen: leaderboardUnfrozen,
      is_frozen: lbState.is_frozen,
      started_at: game.started_at,
      ends_at: game.ends_at,
      remaining_ms:
        controlMode === "teacher"
          ? 0
          : game.status === "waiting"
            ? game.duration_minutes * 60 * 1000
            : Math.max(0, game.ends_at - now),
      total_questions: rawQuestions.length,
      roster_count: rosterCountRow?.c ?? 0,
    },
    ...(assets !== undefined ? { assets } : {}),
    ...(questions !== undefined
      ? { questions: !isTeacherOwner && game.status === "waiting" ? [] : questions }
      : {}),
    leaderboard: lbState.leaderboard,
    ...(lbState.replay_frames !== undefined ? { replay_frames: lbState.replay_frames } : {}),
    question_stats: isTeacherOwner ? questionStats : undefined,
    myProgress,
    isTeacher: isTeacherOwner,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { code } = await context.params;
  const db = await getDb();

  const game = await db.get<{
    id: number;
    teacher_id: number;
    title: string;
    status: string;
    duration_minutes: number;
    control_mode?: string;
    current_question_index: number;
  }>(
    "SELECT id, teacher_id, title, status, duration_minutes, control_mode, current_question_index FROM quiz_games WHERE code = ?",
    code.trim().toUpperCase()
  );

  if (!game || (!isAdminRole(user.role) && game.teacher_id !== user.id)) {
    return NextResponse.json({ error: "Không tìm thấy phòng chơi." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const now = Date.now();

  if (body.action === "open_lobby") {
    await db.run(
      "UPDATE quiz_games SET is_published = 1, status = 'waiting' WHERE id = ?",
      game.id
    );
  } else if (body.action === "hide") {
    await db.run(
      "UPDATE quiz_games SET is_published = 0, status = 'waiting' WHERE id = ?",
      game.id
    );
  } else if (body.action === "start") {
    const isTeacherMode = game.control_mode === "teacher";
    const endsAt = isTeacherMode
      ? 0
      : now + Math.max(1, Number(game.duration_minutes || 15)) * 60 * 1000;
    await db.run(
      "UPDATE quiz_games SET is_published = 1, status = 'active', started_at = ?, ends_at = ?, current_question_index = 0 WHERE id = ?",
      now,
      endsAt,
      game.id
    );
  } else if (body.action === "pause") {
    await db.run("UPDATE quiz_games SET is_published = 0, status = 'waiting' WHERE id = ?", game.id);
  } else if (body.action === "next_question") {
    const qCountRow = await db.get<{ c: number }>(
      "SELECT COUNT(*) as c FROM quiz_game_questions WHERE game_id = ?",
      game.id
    );
    const maxIdx = Math.max(0, (qCountRow?.c ?? 1) - 1);
    const nextIdx = Math.min(maxIdx, Number(game.current_question_index || 0) + 1);
    await db.run("UPDATE quiz_games SET current_question_index = ? WHERE id = ?", nextIdx, game.id);
  } else if (body.action === "prev_question") {
    const prevIdx = Math.max(0, Number(game.current_question_index || 0) - 1);
    await db.run("UPDATE quiz_games SET current_question_index = ? WHERE id = ?", prevIdx, game.id);
  } else if (body.action === "set_question") {
    const qCountRow = await db.get<{ c: number }>(
      "SELECT COUNT(*) as c FROM quiz_game_questions WHERE game_id = ?",
      game.id
    );
    const maxIdx = Math.max(0, (qCountRow?.c ?? 1) - 1);
    const targetIdx = Math.max(0, Math.min(maxIdx, Math.floor(Number(body.question_index) || 0)));
    await db.run(
      "UPDATE quiz_games SET current_question_index = ? WHERE id = ?",
      targetIdx,
      game.id
    );
  } else if (body.action === "unfreeze") {
    await db.run("UPDATE quiz_games SET leaderboard_unfrozen = 1 WHERE id = ?", game.id);
  } else if (body.action === "finish") {
    await db.run(
      "UPDATE quiz_games SET status = 'finished', ends_at = MIN(ends_at, ?) WHERE id = ?",
      now,
      game.id
    );
  }

  const statusActionLabels: Record<string, string> = {
    open_lobby: "Mở phòng chờ đấu trường",
    hide: "Ẩn phòng chờ đấu trường",
    start: "Bắt đầu đấu trường",
    pause: "Tạm tắt đấu trường",
    finish: "Kết thúc đấu trường",
    unfreeze: "Giải băng bảng xếp hạng đấu trường",
  };
  if (typeof body.action === "string" && statusActionLabels[body.action]) {
    await recordAuditLog(db, {
      actor: user,
      action: "quiz_game.status",
      entityType: "quiz_game",
      entityId: code,
      entityTitle: game.title,
      summary: `${statusActionLabels[body.action]} "${game.title}" (${code}).`,
      details: { sub_action: body.action, code },
    });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "teacher" && !isAdminRole(user.role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { code } = await context.params;
  const db = await getDb();

  const game = await db.get<{ id: number; teacher_id: number; title: string }>(
    "SELECT id, teacher_id, title FROM quiz_games WHERE code = ?",
    code.trim().toUpperCase()
  );

  if (!game || (!isAdminRole(user.role) && game.teacher_id !== user.id)) {
    return NextResponse.json({ error: "Không tìm thấy phòng chơi." }, { status: 404 });
  }

  await db.run("DELETE FROM quiz_games WHERE id = ?", game.id);
  await recordAuditLog(db, {
    actor: user,
    action: "quiz_game.delete",
    entityType: "quiz_game",
    entityId: code,
    entityTitle: game.title,
    summary: `Xóa đấu trường "${game.title}" (${code}).`,
    details: { code },
  });
  return NextResponse.json({ ok: true });
}

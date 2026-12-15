import { NextResponse } from "next/server";
import { getDb, type DbExecutor } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import {
  buildQuizLeaderboardState,
  type RawParticipantRow,
} from "@/lib/quiz-game-leaderboard";

interface SlimQuizQuestion {
  id: number;
  order_index: number;
  question_type: "multiple_choice" | "true_false" | "short_answer";
  correct_option: string;
  points: number;
}

const QUIZ_Q_CACHE_TTL_MS = 60_000;
const quizQuestionsCache = new Map<number, { data: SlimQuizQuestion[]; cachedAt: number }>();

async function getCachedQuizQuestions(
  db: DbExecutor,
  gameId: number
): Promise<SlimQuizQuestion[]> {
  const now = Date.now();
  const cached = quizQuestionsCache.get(gameId);
  if (cached && now - cached.cachedAt < QUIZ_Q_CACHE_TTL_MS) {
    return cached.data;
  }
  const rows = await db.all<SlimQuizQuestion>(
    `SELECT id, order_index, question_type, correct_option, points
     FROM quiz_game_questions
     WHERE game_id = ?
     ORDER BY order_index ASC`,
    gameId
  );
  if (quizQuestionsCache.size >= 10) {
    const oldestKey = quizQuestionsCache.keys().next().value;
    if (oldestKey !== undefined) quizQuestionsCache.delete(oldestKey);
  }
  quizQuestionsCache.set(gameId, { data: rows, cachedAt: now });
  return rows;
}

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

interface AnswerRecord {
  answer: string;
  is_correct: boolean;
  accuracy_ratio: number;
  earned_points: number;
  speed_points: number;
  time_ms: number;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const [{ code }, user, db, body] = await Promise.all([
    context.params,
    getCurrentUser(),
    getDb(),
    request.json().catch(() => ({})),
  ]);
  if (!user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }

  const game = await db.get<{
    id: number;
    classroom_id: number;
    classroom_name: string;
    status: string;
    ends_at: number;
    show_answers: number;
    control_mode?: string;
    current_question_index?: number;
    freeze_last_n?: number;
    leaderboard_unfrozen?: number;
  }>(
    `SELECT g.id, g.classroom_id, g.status, g.ends_at, g.show_answers, g.control_mode,
            g.current_question_index, g.freeze_last_n, g.leaderboard_unfrozen,
            cl.name as classroom_name
     FROM quiz_games g
     JOIN classrooms cl ON cl.id = g.classroom_id
     WHERE g.code = ?`,
    code.trim().toUpperCase()
  );

  if (!game) {
    return NextResponse.json({ error: "Không tìm thấy phòng chơi." }, { status: 404 });
  }

  const now = Date.now();
  const isTimedExpired = game.control_mode !== "teacher" && now >= game.ends_at;
  if (game.status !== "active" || isTimedExpired) {
    if (game.status === "active" && isTimedExpired) {
      await db.run("UPDATE quiz_games SET status = 'finished' WHERE id = ?", game.id);
    }
    return NextResponse.json(
      { error: "Trò chơi đã kết thúc hoặc hết thời gian." },
      { status: 409 }
    );
  }

  const questionId = Number(body.question_id);
  const answerRaw = String(body.answer || "").trim();
  const timeMs = Math.max(200, Math.min(300_000, Math.round(Number(body.time_ms) || 5000)));

  const isStaff = isAdminRole(user.role) || user.role === "teacher";

  // Parallelize enrollment check, cached slim questions, and participant lookup
  const [enrolled, questions, existingParticipant] = await Promise.all([
    isStaff
      ? Promise.resolve({ id: 1 })
      : db.get(
          `SELECT id FROM students
           WHERE classroom_id = ? AND (user_id = ? OR (user_id IS NULL AND LOWER(email) = LOWER(?)))`,
          game.classroom_id,
          user.id,
          user.email
        ),
    getCachedQuizQuestions(db, game.id),
    db.get<{
      id: number;
      answers_json: string;
      streak: number;
      max_streak: number;
    }>(
      `SELECT id, answers_json, streak, max_streak
       FROM quiz_game_participants
       WHERE game_id = ? AND student_user_id = ?`,
      game.id,
      user.id
    ),
  ]);

  if (!enrolled && !isStaff) {
    return NextResponse.json(
      { error: "Bạn không thuộc lớp học đang tổ chức trò chơi này." },
      { status: 403 }
    );
  }

  const question = questions.find((q) => q.id === questionId);
  if (!question) {
    return NextResponse.json({ error: "Câu hỏi không hợp lệ." }, { status: 400 });
  }

  if (game.control_mode === "teacher") {
    const activeIdx = Math.max(
      0,
      Math.min(Number(game.current_question_index || 0), Math.max(0, questions.length - 1))
    );
    const activeQuestion = questions[activeIdx];
    if (activeQuestion && activeQuestion.id !== question.id) {
      return NextResponse.json(
        { error: "Giáo viên đang mở câu hỏi khác. Vui lòng chờ đồng bộ câu hiện tại." },
        { status: 409 }
      );
    }
  }

  let participant = existingParticipant;
  if (!participant) {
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
    participant = await db.get<{
      id: number;
      answers_json: string;
      streak: number;
      max_streak: number;
    }>(
      `SELECT id, answers_json, streak, max_streak
       FROM quiz_game_participants
       WHERE game_id = ? AND student_user_id = ?`,
      game.id,
      user.id
    );
  }

  if (!participant) {
    return NextResponse.json({ error: "Không thể khởi tạo người chơi." }, { status: 500 });
  }

  let answersMap: Record<string, AnswerRecord> = {};
  try {
    answersMap = JSON.parse(participant.answers_json || "{}");
  } catch {
    answersMap = {};
  }

  // Idempotency: if already answered this question, return existing record
  if (answersMap[String(question.id)]) {
    const existing = answersMap[String(question.id)];
    const refreshed = await db.get<{
      answered_count: number;
      correct_count: number;
      streak: number;
      speed_score: number;
      grade_score: number;
      finished_at: number | null;
    }>("SELECT * FROM quiz_game_participants WHERE id = ?", participant.id);
    return NextResponse.json({
      already_answered: true,
      result: existing,
      totals: refreshed,
    });
  }

  // Evaluate accuracy ratio (0..1)
  let accuracyRatio = 0;
  let isFullCorrect = false;

  if (question.question_type === "multiple_choice") {
    isFullCorrect =
      Boolean(answerRaw) &&
      answerRaw.toUpperCase() === question.correct_option.trim().toUpperCase();
    accuracyRatio = isFullCorrect ? 1 : 0;
  } else if (question.question_type === "true_false") {
    const expected = question.correct_option.split(",").map((s) => s.trim().toUpperCase());
    const given = answerRaw.split(",").map((s) => s.trim().toUpperCase());
    let matched = 0;
    for (let i = 0; i < 4; i++) {
      if (given[i] && expected[i] && given[i] === expected[i]) matched++;
    }
    const ratioMap: Record<number, number> = { 0: 0, 1: 0.1, 2: 0.25, 3: 0.5, 4: 1.0 };
    accuracyRatio = ratioMap[matched] ?? 0;
    isFullCorrect = matched === 4;
  } else {
    isFullCorrect =
      Boolean(answerRaw) &&
      normalizeShortAnswer(answerRaw) === normalizeShortAnswer(question.correct_option);
    accuracyRatio = isFullCorrect ? 1 : 0;
  }

  const earnedPoints = Math.round(question.points * accuracyRatio * 1000) / 1000;
  const newStreak = isFullCorrect ? participant.streak + 1 : 0;
  const newMaxStreak = Math.max(participant.max_streak, newStreak);

  // Ranking Score: prioritize accuracy (100 base pts/question) with small speed tie-breaker (0..15)
  let speedPoints = 0;
  if (accuracyRatio > 0) {
    const basePts = Math.round(100 * accuracyRatio);
    const timeFactor = Math.max(0, 1 - timeMs / 30_000);
    const timeBonus = Math.round(15 * accuracyRatio * timeFactor);
    speedPoints = basePts + timeBonus;
  }

  const orderStep = Object.keys(answersMap).length + 1;
  const record: AnswerRecord & { order_step: number } = {
    answer: answerRaw,
    is_correct: isFullCorrect,
    accuracy_ratio: accuracyRatio,
    earned_points: earnedPoints,
    speed_points: speedPoints,
    time_ms: timeMs,
    order_step: orderStep,
  };
  answersMap[String(question.id)] = record;

  // Recompute aggregate totals cleanly from answersMap
  const totalPossiblePoints = questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
  let totalEarned = 0;
  let totalSpeedScore = 0;
  let totalCorrect = 0;
  let totalTimeMs = 0;
  const answeredCount = Object.keys(answersMap).length;

  for (const rec of Object.values(answersMap)) {
    totalEarned += rec.earned_points;
    totalSpeedScore += rec.speed_points;
    if (rec.is_correct) totalCorrect += 1;
    totalTimeMs += rec.time_ms;
  }

  const gradeScore =
    totalPossiblePoints > 0
      ? Math.min(10, Math.round((totalEarned / totalPossiblePoints) * 10 * 100) / 100)
      : 0;
  const finishedAt = answeredCount >= questions.length ? now : null;

  await db.run(
    `UPDATE quiz_game_participants
     SET answers_json = ?,
         answered_count = ?,
         correct_count = ?,
         streak = ?,
         max_streak = ?,
         speed_score = ?,
         grade_score = ?,
         total_time_ms = ?,
         finished_at = COALESCE(finished_at, ?)
     WHERE id = ?`,
    JSON.stringify(answersMap),
    answeredCount,
    totalCorrect,
    newStreak,
    newMaxStreak,
    totalSpeedScore,
    gradeScore,
    totalTimeMs,
    finishedAt,
    participant.id
  );

  const showAnswers = game.control_mode !== "teacher" && Boolean(game.show_answers);

  // Compute student's live rank without pulling heavy answers_json unless freeze mode is active
  const needsFrozenAnswers =
    Number(game.freeze_last_n || 0) > 0 && !Boolean(game.leaderboard_unfrozen);
  const allParticipants = await db.all<RawParticipantRow>(
    `SELECT id, student_user_id, student_name, student_class,
            ${needsFrozenAnswers ? "answers_json" : "'{}' as answers_json"},
            answered_count, correct_count, streak, max_streak,
            speed_score, grade_score, total_time_ms, finished_at, joined_at
     FROM quiz_game_participants
     WHERE game_id = ?
     ORDER BY grade_score DESC, correct_count DESC, speed_score DESC, total_time_ms ASC, joined_at ASC`,
    game.id
  );
  const controlMode: "auto" | "teacher" =
    game.control_mode === "teacher" ? "teacher" : "auto";
  const lbState = buildQuizLeaderboardState({
    questions: questions.map((q) => ({
      id: q.id,
      order_index: q.order_index,
      points: q.points,
    })),
    participants: allParticipants,
    controlMode,
    currentQuestionIndex: Number(game.current_question_index || 0),
    freezeLastN: Number(game.freeze_last_n || 0),
    leaderboardUnfrozen: Boolean(game.leaderboard_unfrozen),
    status: (game.status as "waiting" | "active" | "finished") || "active",
    includeReplayFrames: false,
  });
  const myRankEntry = lbState.leaderboard.find((p) => p.student_user_id === user.id);

  return NextResponse.json({
    show_answers: showAnswers,
    result: showAnswers
      ? {
          ...record,
          correct_option: question.correct_option,
        }
      : {
          answer: record.answer,
          time_ms: record.time_ms,
        },
    totals: {
      answered_count: answeredCount,
      total_questions: questions.length,
      correct_count: totalCorrect,
      streak: newStreak,
      max_streak: newMaxStreak,
      speed_score: totalSpeedScore,
      grade_score: gradeScore,
      finished: Boolean(finishedAt),
      rank: myRankEntry?.rank ?? null,
      total_participants: lbState.leaderboard.length,
      is_frozen: lbState.is_frozen,
    },
  });
}

import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser, isAdminRole } from "@/lib/auth";
import { shuffleArray } from "@/lib/exam-shuffle";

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
  duration_minutes: number;
  shuffle_questions: number;
  show_answers: number;
  selected_parts_json: string;
  assets_json: string;
  started_at: number;
  ends_at: number;
  created_at: string;
  classroom_name: string;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }

  const { code } = await context.params;
  const db = await getDb();

  const game = await db.get<QuizGameRow>(
    `SELECT g.*, cl.name as classroom_name
     FROM quiz_games g
     JOIN classrooms cl ON cl.id = g.classroom_id
     WHERE UPPER(g.code) = UPPER(?)`,
    code
  );

  if (!game) {
    return NextResponse.json({ error: "Không tìm thấy phòng chơi." }, { status: 404 });
  }

  const now = Date.now();
  if (game.status === "active" && now >= game.ends_at) {
    await db.run("UPDATE quiz_games SET status = 'finished' WHERE id = ?", game.id);
    game.status = "finished";
  }

  const isTeacherOwner =
    isAdminRole(user.role) || (user.role === "teacher" && game.teacher_id === user.id);

  // If student, verify membership in this classroom
  if (!isTeacherOwner) {
    const enrolled = await db.get(
      `SELECT id FROM students
       WHERE classroom_id = ? AND (user_id = ? OR (user_id IS NULL AND LOWER(email) = LOWER(?)))`,
      game.classroom_id,
      user.id,
      user.email
    );

    if (!enrolled) {
      return NextResponse.json(
        { error: "Bạn không thuộc lớp học đang tổ chức trò chơi này." },
        { status: 403 }
      );
    }

    // Auto-register participant on first open while game is active
    const existingP = await db.get(
      "SELECT id FROM quiz_game_participants WHERE game_id = ? AND student_user_id = ?",
      game.id,
      user.id
    );
    if (!existingP && game.status === "active") {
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
  }

  const rawQuestions = await db.all<{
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
  }>(
    `SELECT id, order_index, part, question_type, content,
            option_a, option_b, option_c, option_d, points
            ${isTeacherOwner ? ", correct_option" : ""}
     FROM quiz_game_questions
     WHERE game_id = ?
     ORDER BY order_index ASC`,
    game.id
  );

  // Deterministically shuffle question order per student when shuffle_questions is enabled
  const questions =
    !isTeacherOwner && Boolean(game.shuffle_questions)
      ? shuffleArray(rawQuestions, createSeededRng(game.id * 100003 + user.id * 7919))
      : rawQuestions;

  const participants = await db.all<{
    id: number;
    student_user_id: number;
    student_name: string;
    student_class: string;
    answered_count: number;
    correct_count: number;
    streak: number;
    max_streak: number;
    speed_score: number;
    grade_score: number;
    total_time_ms: number;
    finished_at: number | null;
    joined_at: number;
  }>(
    `SELECT id, student_user_id, student_name, student_class,
            answered_count, correct_count, streak, max_streak,
            speed_score, grade_score, total_time_ms, finished_at, joined_at
     FROM quiz_game_participants
     WHERE game_id = ?
     ORDER BY speed_score DESC, correct_count DESC, total_time_ms ASC, joined_at ASC`,
    game.id
  );

  const rosterCountRow = await db.get<{ c: number }>(
    "SELECT COUNT(*) as c FROM students WHERE classroom_id = ?",
    game.classroom_id
  );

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
  } | null = null;

  if (!isTeacherOwner) {
    const me = await db.get<{
      answered_count: number;
      correct_count: number;
      streak: number;
      max_streak: number;
      speed_score: number;
      grade_score: number;
      finished_at: number | null;
      answers_json: string;
    }>(
      "SELECT * FROM quiz_game_participants WHERE game_id = ? AND student_user_id = ?",
      game.id,
      user.id
    );

    if (me) {
      const rankIdx = participants.findIndex((p) => p.student_user_id === user.id);
      let parsedAnswers: Record<string, unknown> = {};
      try {
        parsedAnswers = JSON.parse(me.answers_json || "{}");
      } catch {
        parsedAnswers = {};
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
        rank: rankIdx >= 0 ? rankIdx + 1 : null,
      };
    }
  }

  let assets: Record<string, unknown> = {};
  try {
    assets = JSON.parse(game.assets_json || "{}");
  } catch {
    assets = {};
  }

  return NextResponse.json({
    game: {
      id: game.id,
      classroom_id: game.classroom_id,
      classroom_name: game.classroom_name,
      title: game.title,
      code: game.code,
      status: game.status,
      duration_minutes: game.duration_minutes,
      shuffle_questions: Boolean(game.shuffle_questions),
      show_answers: Boolean(game.show_answers),
      started_at: game.started_at,
      ends_at: game.ends_at,
      remaining_ms: Math.max(0, game.ends_at - now),
      total_questions: questions.length,
      roster_count: rosterCountRow?.c ?? 0,
    },
    assets,
    questions,
    leaderboard: participants.map((p, idx) => ({
      rank: idx + 1,
      ...p,
    })),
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

  const game = await db.get<{ id: number; teacher_id: number }>(
    "SELECT id, teacher_id FROM quiz_games WHERE UPPER(code) = UPPER(?)",
    code
  );

  if (!game || (!isAdminRole(user.role) && game.teacher_id !== user.id)) {
    return NextResponse.json({ error: "Không tìm thấy phòng chơi." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  if (body.action === "finish") {
    await db.run(
      "UPDATE quiz_games SET status = 'finished', ends_at = MIN(ends_at, ?) WHERE id = ?",
      Date.now(),
      game.id
    );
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

  const game = await db.get<{ id: number; teacher_id: number }>(
    "SELECT id, teacher_id FROM quiz_games WHERE UPPER(code) = UPPER(?)",
    code
  );

  if (!game || (!isAdminRole(user.role) && game.teacher_id !== user.id)) {
    return NextResponse.json({ error: "Không tìm thấy phòng chơi." }, { status: 404 });
  }

  await db.run("DELETE FROM quiz_games WHERE id = ?", game.id);
  return NextResponse.json({ ok: true });
}

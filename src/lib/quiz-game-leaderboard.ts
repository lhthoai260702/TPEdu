export interface StoredAnswerRecord {
  answer: string;
  is_correct: boolean;
  accuracy_ratio: number;
  earned_points: number;
  speed_points: number;
  time_ms: number;
  order_step?: number;
}

export interface RawParticipantRow {
  id: number;
  student_user_id: number;
  student_name: string;
  student_class: string;
  answers_json: string;
  answered_count: number;
  correct_count: number;
  streak: number;
  max_streak: number;
  speed_score: number;
  grade_score: number;
  total_time_ms: number;
  finished_at: number | null;
  joined_at: number;
}

export interface QuizQuestionMeta {
  id: number;
  order_index: number;
  points: number;
}

export interface ComputedLeaderboardEntry {
  rank: number;
  id: number;
  student_user_id: number;
  student_name: string;
  student_class: string;
  answered_count: number;
  hidden_answered_count: number;
  correct_count: number;
  streak: number;
  max_streak: number;
  speed_score: number;
  grade_score: number;
  total_time_ms: number;
  finished_at: number | null;
  joined_at: number;
}

export interface LeaderboardReplayFrame {
  step: number;
  label: string;
  entries: ComputedLeaderboardEntry[];
}

function parseAnswersMap(json: string): Record<string, StoredAnswerRecord> {
  try {
    const parsed = JSON.parse(json || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function buildQuizLeaderboardState(params: {
  questions: QuizQuestionMeta[];
  participants: RawParticipantRow[];
  controlMode: "auto" | "teacher";
  currentQuestionIndex: number;
  freezeLastN: number;
  leaderboardUnfrozen: boolean;
  status: "waiting" | "active" | "finished";
  includeReplayFrames: boolean;
}) {
  const {
    questions,
    participants,
    controlMode,
    currentQuestionIndex,
    freezeLastN,
    leaderboardUnfrozen,
    status,
    includeReplayFrames,
  } = params;

  const totalQuestions = questions.length;
  const effectiveFreezeN = Math.max(0, Math.min(freezeLastN, Math.max(0, totalQuestions - 1)));
  const freezeThreshold =
    effectiveFreezeN > 0 ? Math.max(0, totalQuestions - effectiveFreezeN) : totalQuestions;

  const totalPossiblePoints = questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
  const orderIndexByQId = new Map<number, number>();
  for (const q of questions) {
    orderIndexByQId.set(q.id, q.order_index);
  }

  // Determine whether freeze has been triggered
  const freezeTriggered =
    effectiveFreezeN > 0 &&
    (status === "finished" ||
      (controlMode === "teacher"
        ? currentQuestionIndex >= freezeThreshold
        : participants.some((p) => p.answered_count > freezeThreshold)));

  const isFrozen = freezeTriggered && !leaderboardUnfrozen;
  const needsReplayFrames = includeReplayFrames && effectiveFreezeN > 0 && leaderboardUnfrozen;
  const needsAnswerParsing = isFrozen || needsReplayFrames;

  const parsedParticipants = participants.map((p) => {
    if (!needsAnswerParsing) {
      return { p, orderedRecords: [] as Array<{ qId: number; step: number; rec: StoredAnswerRecord }> };
    }
    const answersMap = parseAnswersMap(p.answers_json);
    const orderedRecords = Object.entries(answersMap).map(([qIdStr, rec], idx) => {
      const qId = Number(qIdStr);
      const step =
        controlMode === "teacher"
          ? orderIndexByQId.get(qId) ?? idx + 1
          : typeof rec.order_step === "number" && rec.order_step > 0
            ? rec.order_step
            : idx + 1;
      return { qId, step, rec };
    });
    return { p, orderedRecords };
  });

  function computeAtStep(maxStep: number): ComputedLeaderboardEntry[] {
    const rows = parsedParticipants.map(({ p, orderedRecords }) => {
      if (maxStep >= totalQuestions) {
        return {
          id: p.id,
          student_user_id: p.student_user_id,
          student_name: p.student_name,
          student_class: p.student_class,
          answered_count: p.answered_count,
          hidden_answered_count: 0,
          correct_count: p.correct_count,
          streak: p.streak,
          max_streak: p.max_streak,
          speed_score: p.speed_score,
          grade_score: p.grade_score,
          total_time_ms: p.total_time_ms,
          finished_at: p.finished_at,
          joined_at: p.joined_at,
        };
      }

      let speedScore = 0;
      let earned = 0;
      let correctCount = 0;
      let totalTimeMs = 0;
      let visibleCount = 0;

      for (const item of orderedRecords) {
        if (item.step <= maxStep) {
          visibleCount += 1;
          speedScore += Number(item.rec.speed_points || 0);
          earned += Number(item.rec.earned_points || 0);
          if (item.rec.is_correct) correctCount += 1;
          totalTimeMs += Number(item.rec.time_ms || 0);
        }
      }

      const gradeScore =
        totalPossiblePoints > 0
          ? Math.min(10, Math.round((earned / totalPossiblePoints) * 10 * 100) / 100)
          : 0;

      return {
        id: p.id,
        student_user_id: p.student_user_id,
        student_name: p.student_name,
        student_class: p.student_class,
        answered_count: visibleCount,
        hidden_answered_count: Math.max(0, orderedRecords.length - visibleCount),
        correct_count: correctCount,
        streak: p.streak,
        max_streak: p.max_streak,
        speed_score: speedScore,
        grade_score: gradeScore,
        total_time_ms: totalTimeMs,
        finished_at: null,
        joined_at: p.joined_at,
      };
    });

    rows.sort((a, b) => {
      if (b.grade_score !== a.grade_score) return b.grade_score - a.grade_score;
      if (b.correct_count !== a.correct_count) return b.correct_count - a.correct_count;
      if (b.speed_score !== a.speed_score) return b.speed_score - a.speed_score;
      if (a.total_time_ms !== b.total_time_ms) return a.total_time_ms - b.total_time_ms;
      return a.joined_at - b.joined_at;
    });

    return rows.map((row, idx) => ({
      rank: idx + 1,
      ...row,
    }));
  }

  const leaderboard = isFrozen
    ? computeAtStep(freezeThreshold)
    : computeAtStep(totalQuestions);

  let replayFrames: LeaderboardReplayFrame[] = [];
  if (includeReplayFrames && effectiveFreezeN > 0 && leaderboardUnfrozen) {
    replayFrames = [];
    for (let k = freezeThreshold; k <= totalQuestions; k++) {
      replayFrames.push({
        step: k,
        label:
          k === freezeThreshold
            ? `Trước khi đóng băng (Câu ${freezeThreshold}/${totalQuestions})`
            : k === totalQuestions
              ? `Kết quả chung cuộc (${totalQuestions}/${totalQuestions} câu)`
              : `Giải băng · Câu ${k}/${totalQuestions}`,
        entries: computeAtStep(k),
      });
    }
  }

  return {
    is_frozen: isFrozen,
    freeze_triggered: freezeTriggered,
    freeze_last_n: effectiveFreezeN,
    freeze_threshold: freezeThreshold,
    leaderboard,
    replay_frames: replayFrames,
  };
}

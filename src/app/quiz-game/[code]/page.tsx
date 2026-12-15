"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import { createQuizGameSoundEngine, type QuizGameSoundEngine } from "@/lib/quiz-game-sound";
import {
  Trophy,
  Clock,
  Flame,
  CheckCircle2,
  XCircle,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Loader2,
  Send,
  Medal,
  Snowflake,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";

interface QuizQuestion {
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
}

interface LeaderboardEntry {
  rank: number;
  id: number;
  student_user_id: number;
  student_name: string;
  answered_count: number;
  correct_count: number;
  speed_score: number;
  grade_score: number;
  finished_at: number | null;
}

interface GameInfo {
  id: number;
  classroom_name: string;
  title: string;
  code: string;
  status: "waiting" | "active" | "finished";
  duration_minutes: number;
  shuffle_questions?: boolean;
  show_answers?: boolean;
  control_mode?: "auto" | "teacher";
  current_question_index?: number;
  is_frozen?: boolean;
  remaining_ms: number;
  total_questions: number;
}

interface FeedbackState {
  show_answers: boolean;
  is_correct: boolean;
  accuracy_ratio: number;
  speed_points: number;
  correct_option: string;
  rank: number | null;
  total_participants: number;
  is_frozen: boolean;
}

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function StudentQuizGamePage() {
  const params = useParams();
  const code = String(params.code);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [game, setGame] = useState<GameInfo | null>(null);
  const [assets, setAssets] = useState<Record<string, AssetItem>>({});
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [remainingMs, setRemainingMs] = useState<number>(0);

  const [answeredIds, setAnsweredIds] = useState<Set<number>>(new Set());
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [speedScore, setSpeedScore] = useState<number>(0);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [totalParticipants, setTotalParticipants] = useState<number>(0);
  const [finished, setFinished] = useState<boolean>(false);

  // Inputs for true_false and short_answer
  const [tfSelection, setTfSelection] = useState<Array<"Đ" | "S" | "">>(["", "", "", ""]);
  const [shortInput, setShortInput] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const questionStartRef = useRef<number>(Date.now());
  const advanceTimerRef = useRef<number | null>(null);

  const [soundOn, setSoundOn] = useState<boolean>(true);
  const soundRef = useRef<QuizGameSoundEngine | null>(null);
  const soundOnRef = useRef<boolean>(true);
  const finishFanfarePlayedRef = useRef<boolean>(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("quiz_arena_student_sound");
      if (saved === "0") {
        setSoundOn(false);
        soundOnRef.current = false;
      }
    } catch {
      // ignore
    }
    return () => {
      soundRef.current?.close();
      soundRef.current = null;
    };
  }, []);

  const getSound = useCallback((): QuizGameSoundEngine | null => {
    if (!soundOnRef.current) return null;
    if (!soundRef.current) {
      soundRef.current = createQuizGameSoundEngine();
    }
    return soundRef.current;
  }, []);

  function toggleSound() {
    setSoundOn((prev) => {
      const next = !prev;
      soundOnRef.current = next;
      try {
        window.localStorage.setItem("quiz_arena_student_sound", next ? "1" : "0");
      } catch {
        // ignore
      }
      if (next) {
        if (!soundRef.current) {
          soundRef.current = createQuizGameSoundEngine();
        }
        soundRef.current.studentJoin();
      }
      return next;
    });
  }

const hasStaticQuestionsRef = useRef(false);
const pollInFlightRef = useRef(false);

  const loadGame = useCallback(
    async (isInitial = false) => {
      if (!isInitial && pollInFlightRef.current) return;
      if (!isInitial) pollInFlightRef.current = true;
      try {
      const useLite = !isInitial && hasStaticQuestionsRef.current;
      const res = await fetch(
      `/api/quiz-games/${code}${useLite ? "?lite=1" : ""}`
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể tải phòng thi đấu.");
        setLoading(false);
        return;
      }

      setGame(data.game);
      if (data.assets !== undefined) {
      setAssets(data.assets || {});
      }
      if (data.questions !== undefined) {
      const nextQs: QuizQuestion[] = data.questions || [];
      setQuestions(nextQs);
      if (nextQs.length > 0) {
      hasStaticQuestionsRef.current = true;
      }
      }
      setLeaderboard(data.leaderboard || []);
      setRemainingMs(data.game?.remaining_ms ?? 0);

      if (data.myProgress) {
        setSpeedScore(data.myProgress.speed_score || 0);
        setCorrectCount(data.myProgress.correct_count || 0);
        setStreak(data.myProgress.streak || 0);
        setMyRank(data.myProgress.rank ?? null);
        setTotalParticipants(data.myProgress.total_participants ?? (data.leaderboard?.length || 0));

        const ansKeys = Object.keys(data.myProgress.answers || {}).map(Number);
        const ansSet = new Set(ansKeys);
        setAnsweredIds(ansSet);

        const isTeacherPaced = data.game?.control_mode === "teacher";
        const totalQCount = data.game?.total_questions ?? data.questions?.length ?? 0;
        const allDone =
          !isTeacherPaced &&
          (Boolean(data.myProgress.finished_at) ||
            (totalQCount > 0 && ansSet.size >= totalQCount));

        if (allDone || data.game.status === "finished") {
          setFinished(true);
          if (!isInitial && !finishFanfarePlayedRef.current) {
            finishFanfarePlayedRef.current = true;
            getSound()?.podiumFanfare();
          }
        } else if (isTeacherPaced) {
          const teacherIdx = Number(data.game?.current_question_index || 0);
          setCurrentIdx((prev) => {
            if (prev !== teacherIdx) {
              setFeedback(null);
              setTfSelection(["", "", "", ""]);
              setShortInput("");
              questionStartRef.current = Date.now();
              if (!isInitial) {
                getSound()?.questionOpen();
              }
            }
            return teacherIdx;
          });
        } else if (isInitial && Array.isArray(data.questions)) {
          const firstUnanswered = (data.questions as QuizQuestion[]).findIndex(
            (q) => !ansSet.has(q.id)
          );
          setCurrentIdx(firstUnanswered >= 0 ? firstUnanswered : 0);
          questionStartRef.current = Date.now();
        }
      } else if (data.game.status === "finished") {
        setFinished(true);
      } else if (data.game?.control_mode === "teacher") {
        const teacherIdx = Number(data.game?.current_question_index || 0);
        setCurrentIdx((prev) => {
          if (prev !== teacherIdx) {
            setFeedback(null);
            setTfSelection(["", "", "", ""]);
            setShortInput("");
            questionStartRef.current = Date.now();
          }
          return teacherIdx;
        });
      }

      setLoading(false);
      } finally {
      if (!isInitial) pollInFlightRef.current = false;
      }
    },
    [code, getSound]
  );

  useEffect(() => {
    loadGame(true);
    return () => {
      if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
    };
  }, [loadGame]);

const gameStatus = game?.status;
const gameControlMode = game?.control_mode;

  const timerExpiredFiredRef = useRef(false);

  // Countdown timer (only in auto mode)
  useEffect(() => {
    if (gameStatus !== "active" || gameControlMode === "teacher") {
      timerExpiredFiredRef.current = false;
      return;
    }
    const iv = window.setInterval(() => {
      setRemainingMs((prev) => Math.max(0, prev - 1000));
    }, 1000);
    return () => window.clearInterval(iv);
  }, [gameStatus, gameControlMode]);

  useEffect(() => {
    if (gameStatus !== "active" || gameControlMode === "teacher") return;
    if (remainingMs > 0) {
      timerExpiredFiredRef.current = false;
      return;
    }
    if (!timerExpiredFiredRef.current) {
      timerExpiredFiredRef.current = true;
      setFinished(true);
      loadGame(false);
    }
  }, [remainingMs, gameStatus, gameControlMode, loadGame]);

  // Poll while in waiting lobby, on finish screen, or in teacher-paced mode (pauses when tab is hidden)
  useEffect(() => {
    if (!gameStatus) return;
    const shouldPoll =
      gameStatus === "waiting" ||
      (gameStatus === "active" && (finished || gameControlMode === "teacher"));
    if (!shouldPoll) return;
    const baseIntervalMs =
      gameStatus === "waiting"
        ? 4000
        : gameControlMode === "teacher"
          ? 3500
          : 10000;
    // Spread requests across clients (±15% jitter) to avoid burst spikes on Cloudflare/Turso
    const intervalMs = Math.round(baseIntervalMs * (0.85 + Math.random() * 0.3));
    const iv = window.setInterval(() => {
    if (!document.hidden) loadGame(false);
  }, intervalMs);
  const onVisChange = () => {
  if (!document.hidden) loadGame(false);
  };
  document.addEventListener("visibilitychange", onVisChange);
  return () => {
  window.clearInterval(iv);
  document.removeEventListener("visibilitychange", onVisChange);
  };
  }, [finished, gameStatus, gameControlMode, loadGame]);

  const currentQuestion = questions[currentIdx];

  function moveToNext(updatedAnswered: Set<number>) {
    if (advanceTimerRef.current) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setFeedback(null);
    setTfSelection(["", "", "", ""]);
    setShortInput("");

    const nextIdx = questions.findIndex((q, i) => i > currentIdx && !updatedAnswered.has(q.id));
    if (nextIdx >= 0) {
      setCurrentIdx(nextIdx);
      questionStartRef.current = Date.now();
    } else {
      const anyRemaining = questions.findIndex((q) => !updatedAnswered.has(q.id));
      if (anyRemaining >= 0) {
        setCurrentIdx(anyRemaining);
        questionStartRef.current = Date.now();
      } else {
        setFinished(true);
        loadGame(false);
      }
    }
  }

  async function submitAnswer(answerStr: string) {
    if (!currentQuestion || submitting || feedback || !game || game.status !== "active") return;

    const elapsedMs = Math.max(250, Date.now() - questionStartRef.current);
    setSubmitting(true);

    try {
      const res = await fetch(`/api/quiz-games/${code}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question_id: currentQuestion.id,
          answer: answerStr,
          time_ms: elapsedMs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409) {
          setFinished(true);
          loadGame(false);
        } else {
          setError(data.error || "Không thể gửi đáp án.");
        }
        setSubmitting(false);
        return;
      }

      const nextSet = new Set(answeredIds);
      nextSet.add(currentQuestion.id);
      setAnsweredIds(nextSet);

      setSpeedScore(data.totals?.speed_score ?? speedScore);
      setCorrectCount(data.totals?.correct_count ?? correctCount);
      setStreak(data.totals?.streak ?? 0);
      if (data.totals?.rank !== undefined) {
        setMyRank(data.totals.rank);
      }
      if (data.totals?.total_participants !== undefined) {
        setTotalParticipants(data.totals.total_participants);
      }

      const revealAnswer = Boolean(data.show_answers);
      const isFrozenNow = Boolean(data.totals?.is_frozen ?? game.is_frozen);
      const isCorrectNow = Boolean(data.result?.is_correct);
      if (revealAnswer) {
        if (isCorrectNow) {
          getSound()?.studentCorrect(data.totals?.streak ?? 1);
        } else {
          getSound()?.studentWrong();
        }
      } else {
        getSound()?.studentJoin();
      }
      setFeedback({
        show_answers: revealAnswer,
        is_correct: isCorrectNow,
        accuracy_ratio: Number(data.result?.accuracy_ratio ?? 0),
        speed_points: Number(data.result?.speed_points ?? 0),
        correct_option: String(data.result?.correct_option || ""),
        rank: data.totals?.rank ?? myRank,
        total_participants: data.totals?.total_participants ?? totalParticipants,
        is_frozen: isFrozenNow,
      });

      if (game.control_mode !== "teacher") {
        advanceTimerRef.current = window.setTimeout(() => {
          if (data.totals?.finished) {
            setFeedback(null);
            setFinished(true);
            if (!finishFanfarePlayedRef.current) {
              finishFanfarePlayedRef.current = true;
              getSound()?.podiumFanfare();
            }
            loadGame(false);
          } else {
            moveToNext(nextSet);
          }
        }, 1350);
      }
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="flex items-center gap-2 text-blue-300 font-semibold">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Đang vào phòng thi đấu...</span>
        </div>
      </div>
    );
  }

  if (error && !game) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-white/10 rounded-3xl p-8 max-w-md w-full text-center space-y-4">
          <XCircle className="w-12 h-12 text-rose-400 mx-auto" />
          <h2 className="font-bold text-lg">{error}</h2>
          <Link
            href="/student"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại Cổng Học sinh</span>
          </Link>
        </div>
      </div>
    );
  }

  if (!game) return null;

  const progressPct =
    questions.length > 0 ? Math.round((answeredIds.size / questions.length) * 100) : 0;

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      {/* Top Game HUD */}
      <header className="border-b border-white/10 bg-slate-950/70 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/student"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition shrink-0"
              title="Về Cổng Học sinh"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="font-extrabold text-sm sm:text-base truncate">{game.title}</div>
              <div className="text-[11px] text-blue-300">{game.classroom_name}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleSound}
              className={`p-2 rounded-xl border transition cursor-pointer ${
                soundOn
                  ? "bg-white/10 border-white/20 text-blue-200 hover:bg-white/20"
                  : "bg-white/5 border-white/10 text-slate-500 hover:bg-white/10"
              }`}
              title={soundOn ? "Đang bật âm thanh (bấm để tắt)" : "Đang tắt tiếng (bấm để bật)"}
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {streak >= 2 && (
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-orange-500/20 border border-orange-400/40 text-orange-300 text-xs font-extrabold">
                <Flame className="w-3.5 h-3.5" />
                <span>x{streak}</span>
              </div>
            )}

            <div className="px-3 py-1 rounded-xl bg-amber-400/15 border border-amber-400/35 text-xs">
              <span className="text-amber-200/80 mr-1">Điểm XH:</span>
              <strong className="text-amber-300 font-black">
                {Math.round(speedScore).toLocaleString("vi-VN")}
              </strong>
            </div>

            {game.is_frozen ? (
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-bold">
                <Snowflake className="w-3.5 h-3.5" />
                <span>BXH đóng băng</span>
              </div>
            ) : myRank !== null ? (
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-500/25 border border-blue-400/40 text-blue-100 text-xs font-extrabold">
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                <span>
                  Hạng #{myRank}
                  {totalParticipants > 0 ? `/${totalParticipants}` : ""}
                </span>
              </div>
            ) : null}

            {game.control_mode === "teacher" ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border bg-sky-500/20 border-sky-400/40 text-sky-200">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>GV chuyển câu</span>
              </div>
            ) : (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl font-mono text-xs font-black border ${
                  remainingMs <= 60_000 && game.status === "active"
                    ? "bg-rose-500/25 border-rose-400/50 text-rose-300 animate-pulse"
                    : "bg-white/10 border-white/15 text-white"
                }`}
              >
                <Clock className="w-3.5 h-3.5 text-amber-300" />
                <span>{game.status === "finished" ? "00:00" : formatTimer(remainingMs)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 bg-white/10 w-full">
          <div
            className="h-full bg-amber-400 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 flex flex-col justify-center">
        {game.status === "waiting" ? (
          /* LIVE WAITING LOBBY SCREEN */
          <div className="max-w-xl mx-auto w-full rounded-3xl bg-white/10 backdrop-blur border border-blue-400/35 p-6 sm:p-8 text-center space-y-5 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-sky-400 text-slate-950 flex items-center justify-center mx-auto shadow-lg">
              <Users className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200">
                <span className="w-2 h-2 rounded-full bg-cyan-300 animate-pulse" />
                Phòng chờ Đấu trường · {game.code}
              </span>
              <h1 className="text-xl sm:text-2xl font-black text-white">{game.title}</h1>
              <p className="text-xs sm:text-sm text-blue-200">
                {game.total_questions} câu hỏi ·{" "}
                {game.control_mode === "teacher"
                  ? "Giáo viên điều khiển chuyển câu"
                  : `Thời gian ${game.duration_minutes} phút`}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/60 border border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-blue-200">
                <span>Các bạn đã vào phòng</span>
                <span className="text-amber-300 font-black">{leaderboard.length} bạn</span>
              </div>
              {leaderboard.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5 max-h-36 overflow-y-auto">
                  {leaderboard.map((p) => (
                    <span
                      key={p.id}
                      className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 text-xs font-semibold text-white"
                    >
                      {p.student_name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-400/15 border border-amber-400/40 text-amber-200 text-xs sm:text-sm font-bold">
              <Loader2 className="w-4 h-4 animate-spin text-amber-300 shrink-0" />
              <span>Bạn đã sẵn sàng! Đang chờ giáo viên bấm Bắt đầu...</span>
            </div>
          </div>
        ) : finished || !currentQuestion ? (
          /* FINISH & LIVE LEADERBOARD SCREEN */
          <div className="space-y-6">
            <div className="rounded-3xl bg-white/10 border border-amber-400/40 p-6 sm:p-8 text-center space-y-5 shadow-2xl">
              <div className="w-16 h-16 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center mx-auto shadow-lg">
                <Trophy className="w-9 h-9" />
              </div>
              <div>
                <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                  {game.status === "finished" ? "Vòng đấu đã kết thúc" : "Bạn đã hoàn thành!"}
                </div>
                <h2 className="text-2xl sm:text-3xl font-black mt-1">
                  {myRank ? `Đang xếp hạng #${myRank}` : "Kết quả của bạn"}
                </h2>
              </div>

              <div className="flex flex-col items-center gap-3 max-w-sm mx-auto">
                <div className="w-full p-5 rounded-2xl bg-amber-400/25 border-2 border-amber-400/60 shadow-lg">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                    Điểm xếp hạng
                  </div>
                  <div className="text-4xl sm:text-5xl font-black text-amber-300 mt-1">
                    {Math.round(speedScore).toLocaleString("vi-VN")}
                  </div>
                </div>

                <div className="w-full px-5 py-3.5 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-200">
                    Số câu đúng
                  </span>
                  <span className="text-xl font-black text-white">
                    {correctCount}/{questions.length}
                  </span>
                </div>
              </div>

              <Link
                href="/student"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-bold transition"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Quay về Cổng Học sinh</span>
              </Link>
            </div>

            {/* Live Class Leaderboard */}
            <div className="rounded-3xl bg-white/5 border border-white/10 overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Medal className="w-4 h-4 text-amber-300" />
                  <span>Bảng xếp hạng lớp ({leaderboard.length})</span>
                </h3>
                {game.status === "active" && (
                  <span className="text-[11px] text-emerald-300 font-semibold animate-pulse">
                    ● Đang cập nhật trực tiếp
                  </span>
                )}
              </div>
              <div className="divide-y divide-white/10">
                {leaderboard.slice(0, 15).map((entry) => (
                  <div
                    key={entry.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg font-black text-xs flex items-center justify-center shrink-0 ${
                          entry.rank === 1
                            ? "bg-amber-400 text-slate-950"
                            : entry.rank === 2
                            ? "bg-slate-300 text-slate-950"
                            : entry.rank === 3
                            ? "bg-orange-400 text-slate-950"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{entry.student_name}</div>
                        <div className="text-[11px] text-slate-400">
                          Số câu đúng: <strong className="text-slate-200">{entry.correct_count}/{questions.length}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="font-black text-amber-300 shrink-0">
                      {Math.round(entry.speed_score).toLocaleString("vi-VN")} đ
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* ACTIVE SINGLE-QUESTION SPEED ARENA */
          <div className="space-y-5">
            {/* Question Meta */}
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/30 border border-blue-400/40 text-blue-200 font-bold">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                Câu {game.control_mode === "teacher" ? currentIdx + 1 : answeredIds.size + 1} /{" "}
                {questions.length} (Phần {currentQuestion.part})
              </span>
              <span className="text-slate-300 font-semibold">
                {currentQuestion.question_type === "multiple_choice"
                  ? "Trắc nghiệm 1 đáp án"
                  : currentQuestion.question_type === "true_false"
                  ? "Trắc nghiệm Đúng / Sai"
                  : "Trả lời ngắn"}
              </span>
            </div>

            {/* Question Card */}
            <div className="bg-white text-slate-900 rounded-3xl p-5 sm:p-7 shadow-2xl border border-white/20">
              <div className="text-base sm:text-lg font-medium leading-relaxed">
                <AzotaRichText text={currentQuestion.content} assets={assets} />
              </div>
            </div>

            {/* Instant Feedback Banner + Live Rank */}
            {(feedback || (game.control_mode === "teacher" && answeredIds.has(currentQuestion.id))) && (
              <div
                className={`rounded-2xl p-4 border flex flex-wrap items-center justify-between gap-3 ${
                  !feedback || !feedback.show_answers
                    ? "bg-blue-500/20 border-blue-400 text-blue-100"
                    : feedback.is_correct
                    ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                    : feedback.accuracy_ratio > 0
                    ? "bg-amber-500/20 border-amber-400 text-amber-200"
                    : "bg-rose-500/20 border-rose-400 text-rose-200"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {!feedback || !feedback.show_answers || feedback.is_correct ? (
                    <CheckCircle2
                      className={`w-6 h-6 shrink-0 ${
                        !feedback || !feedback.show_answers ? "text-blue-300" : "text-emerald-400"
                      }`}
                    />
                  ) : (
                    <XCircle className="w-6 h-6 text-rose-400 shrink-0" />
                  )}
                  <div>
                    <div className="font-extrabold text-sm sm:text-base">
                      {!feedback
                        ? "Bạn đã trả lời câu này! Chờ giáo viên chuyển sang câu tiếp theo..."
                        : !feedback.show_answers
                        ? game.control_mode === "teacher"
                          ? "Đã ghi nhận đáp án! Chờ giáo viên chuyển câu tiếp theo..."
                          : "Đã ghi nhận đáp án! Đang chuyển câu tiếp theo..."
                        : feedback.is_correct
                        ? `Chính xác! +${Math.round(feedback.speed_points).toLocaleString("vi-VN")} điểm xếp hạng`
                        : feedback.accuracy_ratio > 0
                        ? `Đúng một phần! +${Math.round(feedback.speed_points).toLocaleString("vi-VN")} điểm xếp hạng`
                        : `Chưa chính xác (Đáp án: ${feedback.correct_option})`}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      {(feedback?.is_frozen ?? game.is_frozen) ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 font-bold">
                          <Snowflake className="w-3.5 h-3.5" />
                          BXH đang đóng băng — chờ GV giải băng!
                        </span>
                      ) : (feedback?.rank ?? myRank) !== null ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-400/20 border border-amber-400/40 text-amber-200 font-extrabold">
                          <Trophy className="w-3.5 h-3.5 text-amber-300" />
                          Thứ hạng hiện tại: #{feedback?.rank ?? myRank}
                          {(feedback?.total_participants ?? totalParticipants) > 0
                            ? ` / ${feedback?.total_participants ?? totalParticipants}`
                            : ""}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                {game.control_mode !== "teacher" && feedback && (
                  <button
                    type="button"
                    onClick={() => moveToNext(answeredIds)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <span>Tiếp</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Answer Controls by Question Type */}
            {currentQuestion.question_type === "multiple_choice" && (
              <div className="grid sm:grid-cols-2 gap-3">
                {(
                  [
                    { key: "A", bg: "bg-rose-600 hover:bg-rose-500 border-rose-400/50" },
                    { key: "B", bg: "bg-blue-600 hover:bg-blue-500 border-blue-400/50" },
                    { key: "C", bg: "bg-amber-600 hover:bg-amber-500 border-amber-400/50" },
                    { key: "D", bg: "bg-emerald-600 hover:bg-emerald-500 border-emerald-400/50" },
                  ] as const
                ).map((opt) => {
                  const val = currentQuestion[
                    `option_${opt.key.toLowerCase()}` as keyof QuizQuestion
                  ] as string;
                  if (!val) return null;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={
                        submitting ||
                        Boolean(feedback) ||
                        (game.control_mode === "teacher" && answeredIds.has(currentQuestion.id))
                      }
                      onClick={() => submitAnswer(opt.key)}
                      className={`text-left p-4 rounded-2xl border shadow-sm transition-colors active:scale-[0.98] disabled:opacity-60 flex items-start gap-3 cursor-pointer ${opt.bg}`}
                    >
                      <span className="w-9 h-9 rounded-xl bg-black/25 text-white font-black text-base flex items-center justify-center shrink-0">
                        {opt.key}
                      </span>
                      <span className="text-sm sm:text-base font-semibold text-white pt-1 flex-1">
                        <AzotaRichText text={val} assets={assets} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.question_type === "true_false" && (
              <div className="space-y-3">
                {(["A", "B", "C", "D"] as const).map((opt, idx) => {
                  const val = currentQuestion[
                    `option_${opt.toLowerCase()}` as keyof QuizQuestion
                  ] as string;
                  if (!val) return null;
                  const subLabel = ["a)", "b)", "c)", "d)"][idx];
                  const chosen = tfSelection[idx];
                  return (
                    <div
                      key={opt}
                      className="rounded-2xl bg-white/10 border border-white/15 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="text-sm sm:text-base text-white flex-1">
                        <strong className="text-amber-300 mr-1.5">{subLabel}</strong>
                        <AzotaRichText text={val} assets={assets} />
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={
                        submitting ||
                        Boolean(feedback) ||
                        (game.control_mode === "teacher" && answeredIds.has(currentQuestion.id))
                      }
                          onClick={() =>
                            setTfSelection((prev) => prev.map((v, i) => (i === idx ? "Đ" : v)))
                          }
                          className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                            chosen === "Đ"
                              ? "bg-emerald-500 border-emerald-300 text-slate-950 shadow"
                              : "bg-white/10 border-white/15 text-white hover:bg-white/20"
                          }`}
                        >
                          Đúng
                        </button>
                        <button
                          type="button"
                          disabled={
                        submitting ||
                        Boolean(feedback) ||
                        (game.control_mode === "teacher" && answeredIds.has(currentQuestion.id))
                      }
                          onClick={() =>
                            setTfSelection((prev) => prev.map((v, i) => (i === idx ? "S" : v)))
                          }
                          className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                            chosen === "S"
                              ? "bg-rose-500 border-rose-300 text-white shadow"
                              : "bg-white/10 border-white/15 text-white hover:bg-white/20"
                          }`}
                        >
                          Sai
                        </button>
                      </div>
                    </div>
                  );
                })}
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={
                      submitting || Boolean(feedback) || tfSelection.every((v) => v === "")
                    }
                    onClick={() => submitAnswer(tfSelection.map((v) => v || "").join(","))}
                    className="inline-flex items-center gap-2 px-7 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-extrabold text-sm shadow-lg transition cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Gửi đáp án</span>
                  </button>
                </div>
              </div>
            )}

            {currentQuestion.question_type === "short_answer" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (shortInput.trim()) submitAnswer(shortInput.trim());
                }}
                className="flex flex-col sm:flex-row gap-3"
              >
                <input
                  type="text"
                  autoFocus
                  disabled={submitting || Boolean(feedback)}
                  value={shortInput}
                  onChange={(e) => setShortInput(e.target.value)}
                  placeholder="Nhập đáp án ngắn của bạn (VD: 24 hoặc 3,1)..."
                  className="flex-1 px-4 py-3.5 rounded-2xl bg-white text-slate-900 font-bold text-base outline-none focus:ring-4 focus:ring-amber-400/50"
                />
                <button
                  type="submit"
                  disabled={submitting || Boolean(feedback) || !shortInput.trim()}
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-extrabold text-sm shadow-lg transition cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Gửi đáp án</span>
                </button>
              </form>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

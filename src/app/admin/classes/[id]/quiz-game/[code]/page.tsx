"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import { useDialog } from "@/components/DialogProvider";

const TeacherArenaFullscreenStage = dynamic(
  () => import("@/components/TeacherArenaFullscreenStage"),
  { ssr: false }
);
import { createQuizGameSoundEngine, type QuizGameSoundEngine } from "@/lib/quiz-game-sound";
import {
  ArrowLeft,
  Trophy,
  Clock,
  Users,
  Download,
  Copy,
  Check,
  StopCircle,
  Flame,
  CheckCircle2,
  Sparkles,
  RefreshCw,
  Trash2,
  Play,
  Snowflake,
  ChevronLeft,
  ChevronRight,
  Crown,
  ArrowUp,
  ArrowDown,
  Power,
  Lock,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  BarChart3,
  BookOpenCheck,
} from "lucide-react";

interface LeaderboardEntry {
  rank: number;
  id: number;
  student_user_id: number;
  student_name: string;
  student_class: string;
  answered_count: number;
  hidden_answered_count?: number;
  correct_count: number;
  streak: number;
  max_streak: number;
  speed_score: number;
  grade_score: number;
  total_time_ms: number;
  finished_at: number | null;
}

interface ReplayFrame {
  step: number;
  label: string;
  entries: LeaderboardEntry[];
}

interface QuizQuestionItem {
  id: number;
  order_index: number;
  part: string;
  question_type: "multiple_choice" | "true_false" | "short_answer";
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option?: string;
  points: number;
}

interface QuestionAnswerStats {
  answered_count: number;
  correct_count: number;
  option_counts: Record<string, number>;
  tf_item_correct?: number[];
  top_short_answers?: Array<{ answer: string; count: number; is_correct: boolean }>;
}

interface GameDetail {
  id: number;
  classroom_id: number;
  classroom_name: string;
  title: string;
  code: string;
  status: "waiting" | "active" | "finished";
  is_published?: boolean;
  duration_minutes: number;
  control_mode: "auto" | "teacher";
  current_question_index: number;
  current_question_answered_count: number;
  freeze_last_n: number;
  freeze_threshold: number;
  leaderboard_unfrozen: boolean;
  is_frozen: boolean;
  started_at: number;
  ends_at: number;
  remaining_ms: number;
  total_questions: number;
  roster_count: number;
}

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function TeacherQuizGameArenaPage() {
  const router = useRouter();
  const dialog = useDialog();
  const params = useParams();
  const classId = String(params.id);
  const code = String(params.code);

  const [game, setGame] = useState<GameDetail | null>(null);
  const [assets, setAssets] = useState<Record<string, AssetItem>>({});
  const [questions, setQuestions] = useState<QuizQuestionItem[]>([]);
  const [questionStats, setQuestionStats] = useState<Record<string, QuestionAnswerStats>>({});
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [replayFrames, setReplayFrames] = useState<ReplayFrame[]>([]);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Sound & Answer Reveal / Fullscreen Presentation Stage / Post-Game Review states
  const [soundOn, setSoundOn] = useState<boolean>(true);
  const [answerRevealed, setAnswerRevealed] = useState<boolean>(false);
  const [justRevealed, setJustRevealed] = useState<boolean>(false);
  const [presentationMode, setPresentationMode] = useState<boolean>(false);
  const [stageView, setStageView] = useState<"question" | "leaderboard">("question");
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState<boolean>(false);
  const [reviewOpen, setReviewOpen] = useState<boolean>(false);
  const [reviewIdx, setReviewIdx] = useState<number>(0);
  const [ceremonyTrigger, setCeremonyTrigger] = useState<number>(0);

  const soundRef = useRef<QuizGameSoundEngine | null>(null);
  const soundOnRef = useRef<boolean>(true);
  const prevLobbyCountRef = useRef<number | null>(null);
  const prevQuestionIdxRef = useRef<number | null>(null);
  const allAnsweredChimedIdxRef = useRef<number | null>(null);
  const revealPulseTimerRef = useRef<number | null>(null);
  const autoEnteredPresentationRef = useRef<boolean>(false);

  // Track browser native fullscreen state
  useEffect(() => {
    function onFsChange() {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const enterBrowserFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, []);

  const exitBrowserFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const toggleBrowserFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const enterPresentationMode = useCallback(
    (view: "question" | "leaderboard" = "question", tryNativeFs = true) => {
      setStageView(view);
      setPresentationMode(true);
      if (tryNativeFs) enterBrowserFullscreen();
    },
    [enterBrowserFullscreen]
  );

  const exitPresentationMode = useCallback(() => {
    setPresentationMode(false);
    setReviewOpen(false);
    exitBrowserFullscreen();
  }, [exitBrowserFullscreen]);

  // Sync sound preference from localStorage
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("quiz_arena_sound");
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
      if (revealPulseTimerRef.current) window.clearTimeout(revealPulseTimerRef.current);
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
        window.localStorage.setItem("quiz_arena_sound", next ? "1" : "0");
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

  const triggerRevealToggle = useCallback(
    (forceState?: boolean) => {
      setAnswerRevealed((prev) => {
        const next = forceState !== undefined ? forceState : !prev;
        if (next && !prev) {
          getSound()?.revealCorrect();
          setJustRevealed(true);
          if (revealPulseTimerRef.current) window.clearTimeout(revealPulseTimerRef.current);
          revealPulseTimerRef.current = window.setTimeout(() => setJustRevealed(false), 1200);
        } else if (!next) {
          setJustRevealed(false);
        }
        return next;
      });
    },
    [getSound]
  );

  // Unfreeze step-by-step replay animation state
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayIdx, setReplayIdx] = useState<number>(0);
  const replayTimerRef = useRef<number | null>(null);

  const stopReplay = useCallback(() => {
    if (replayTimerRef.current) {
      window.clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    setIsReplaying(false);
  }, []);

  useEffect(() => {
    return () => {
      if (replayTimerRef.current) window.clearInterval(replayTimerRef.current);
    };
  }, []);

  const startReplaySequence = useCallback(
    (frames: ReplayFrame[]) => {
      if (frames.length <= 1) return;
      stopReplay();
      setIsReplaying(true);
      setReplayIdx(0);
      getSound()?.replayTick(0);
      let idx = 0;
      replayTimerRef.current = window.setInterval(() => {
        idx += 1;
        if (idx >= frames.length) {
          if (replayTimerRef.current) {
            window.clearInterval(replayTimerRef.current);
            replayTimerRef.current = null;
          }
          setIsReplaying(false);
          setReplayIdx(frames.length - 1);
          setCeremonyTrigger((c) => c + 1);
          return;
        }
        setReplayIdx(idx);
        if (idx === frames.length - 1) {
          getSound()?.podiumFanfare();
        } else {
          getSound()?.replayTick(idx);
        }
      }, 1350);
    },
    [stopReplay, getSound]
  );

  const hasStaticStateRef = useRef(false);
  const pollInFlightRef = useRef(false);

  const loadState = useCallback(
    async (opts?: { lite?: boolean }) => {
      const useLite = Boolean(opts?.lite && hasStaticStateRef.current);
      if (useLite && pollInFlightRef.current) return null;
      if (useLite) pollInFlightRef.current = true;
      try {
        const res = await fetch(`/api/quiz-games/${code}${useLite ? "?lite=1" : ""}`);
        if (res.ok) {
          const data = await res.json();
          const nextGame: GameDetail | null = data.game ?? null;
          const nextLb: LeaderboardEntry[] = data.leaderboard || [];

          // Sound: new student joined waiting lobby
          if (nextGame?.status === "waiting" && nextGame.is_published !== false) {
            if (prevLobbyCountRef.current !== null && nextLb.length > prevLobbyCountRef.current) {
              getSound()?.studentJoin();
            }
            prevLobbyCountRef.current = nextLb.length;
          } else {
            prevLobbyCountRef.current = null;
          }

          // Auto-enter fullscreen presentation stage when teacher opens an active arena
          if (nextGame?.status === "active") {
            if (!autoEnteredPresentationRef.current) {
              autoEnteredPresentationRef.current = true;
              setPresentationMode(true);
              setStageView(nextGame.control_mode === "teacher" ? "question" : "leaderboard");
            }
          }
          if (nextGame?.control_mode === "teacher" && nextGame.status === "active") {
            if (
              prevQuestionIdxRef.current !== null &&
              prevQuestionIdxRef.current !== nextGame.current_question_index
            ) {
              setAnswerRevealed(false);
              setJustRevealed(false);
              allAnsweredChimedIdxRef.current = null;
            }
            prevQuestionIdxRef.current = nextGame.current_question_index;

            // Sound: 100% of students answered current question
            if (
              nextLb.length > 0 &&
              nextGame.current_question_answered_count >= nextLb.length &&
              allAnsweredChimedIdxRef.current !== nextGame.current_question_index
            ) {
              allAnsweredChimedIdxRef.current = nextGame.current_question_index;
              getSound()?.allAnswered();
            }
          }

          setGame(nextGame);
          if (data.assets !== undefined) {
            setAssets(data.assets || {});
          }
          if (data.questions !== undefined) {
            setQuestions(data.questions || []);
            hasStaticStateRef.current = true;
          }
          setQuestionStats(data.question_stats || {});
          setLeaderboard(nextLb);
          if (data.replay_frames !== undefined) {
            setReplayFrames(data.replay_frames || []);
          }
          setRemainingMs(nextGame?.remaining_ms ?? 0);
          setLoading(false);
          return data;
        }
        setLoading(false);
        return null;
      } finally {
        if (useLite) pollInFlightRef.current = false;
      }
    },
    [code, getSound]
  );

  useEffect(() => {
    loadState();
  }, [loadState]);

  const gameStatus = game?.status;
  const gameIsPublished = game?.is_published;
  const gameControlMode = game?.control_mode;

  // Poll live leaderboard every 2s while lobby is open OR while active (paused during replay or hidden tab)
  useEffect(() => {
    if (!gameStatus || isReplaying) return;
    const shouldPoll =
      gameStatus === "active" || (gameStatus === "waiting" && gameIsPublished !== false);
    if (!shouldPoll) return;
    const iv = window.setInterval(() => {
      if (!document.hidden) loadState({ lite: true });
    }, 2000);
    const onVisChange = () => {
      if (!document.hidden) loadState({ lite: true });
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisChange);
    };
  }, [gameStatus, gameIsPublished, isReplaying, loadState]);

  // Smooth 1-second local countdown (only in auto mode)
  useEffect(() => {
    if (gameStatus !== "active" || gameControlMode === "teacher") return;
    const iv = window.setInterval(() => {
      setRemainingMs((prev) => {
        const next = Math.max(0, prev - 1000);
        if (next === 0) {
          loadState();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [gameStatus, gameControlMode, loadState]);

  function copyPlayLink() {
    const url = `${window.location.origin}/quiz-game/${code}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function sendAction(payload: Record<string, unknown>) {
    setActionBusy(true);
    try {
      const action = String(payload.action || "");
      if (action === "next_question" || action === "prev_question" || action === "set_question") {
        setAnswerRevealed(false);
        setJustRevealed(false);
        setStageView("question");
        allAnsweredChimedIdxRef.current = null;
        getSound()?.questionOpen();
      } else if (action === "start") {
        setAnswerRevealed(false);
        setJustRevealed(false);
        allAnsweredChimedIdxRef.current = null;
        autoEnteredPresentationRef.current = true;
        setStageView(game?.control_mode === "teacher" ? "question" : "leaderboard");
        setPresentationMode(true);
        enterBrowserFullscreen();
        getSound()?.questionOpen();
      } else if (action === "finish") {
        setStageView("leaderboard");
        setPresentationMode(true);
      }
      await fetch(`/api/quiz-games/${code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return await loadState();
    } finally {
      setActionBusy(false);
    }
  }

  async function handleUnfreezeAndReplay() {
    const fresh = await sendAction({ action: "unfreeze" });
    const frames: ReplayFrame[] = fresh?.replay_frames || [];
    if (frames.length > 1) {
      startReplaySequence(frames);
    }
  }

  async function handleFinishEarly() {
    const ok = await dialog.confirm({
      title: "Kết thúc vòng đấu",
      message:
        "Bạn có chắc muốn kết thúc vòng đấu này? Học sinh sẽ không thể tiếp tục nộp đáp án.",
      confirmText: "Kết thúc ngay",
      variant: "danger",
    });
    if (!ok) return;
    const fresh = await sendAction({ action: "finish" });
    if (fresh && !fresh.game?.is_frozen && (fresh.leaderboard?.length || 0) > 0) {
      setCeremonyTrigger((c) => c + 1);
    } else {
      getSound()?.podiumFanfare();
    }
  }

  async function handleDeleteGame() {
    if (!game) return;
    const ok = await dialog.confirm({
      title: "Xóa đấu trường",
      message: `Bạn có chắc muốn xóa đấu trường "${game.title}" và toàn bộ bảng xếp hạng / điểm của vòng đấu này?`,
      confirmText: "Xóa đấu trường",
      variant: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/quiz-games/${code}`, { method: "DELETE" });
    if (res.ok) {
      router.push(`/admin/classes/${classId}`);
    }
  }

  // Determine which leaderboard entries to display (live vs replay frame)
  const displayedLeaderboard = useMemo(() => {
    if (isReplaying && replayFrames[replayIdx]) {
      return replayFrames[replayIdx].entries;
    }
    return leaderboard;
  }, [isReplaying, replayFrames, replayIdx, leaderboard]);

  // Compute rank delta compared to previous frame during replay
  const prevRankByStudentId = useMemo(() => {
    const map = new Map<number, number>();
    if (isReplaying && replayIdx > 0 && replayFrames[replayIdx - 1]) {
      for (const e of replayFrames[replayIdx - 1].entries) {
        map.set(e.student_user_id, e.rank);
      }
    }
    return map;
  }, [isReplaying, replayIdx, replayFrames]);

  const top1 = displayedLeaderboard[0] ?? null;
  const top2 = displayedLeaderboard[1] ?? null;
  const top3 = displayedLeaderboard[2] ?? null;
  const finishedStudents = leaderboard.filter((p) => p.finished_at !== null).length;

  const isLiveTeacherStage =
    Boolean(game) && game?.control_mode === "teacher" && game?.status === "active";
  const isLiveAutoStage =
    Boolean(game) && game?.control_mode === "auto" && game?.status === "active";
  const isPostGameReviewStage =
    Boolean(game) && game?.status === "finished" && reviewOpen && questions.length > 0;
  const showQuestionStage = isLiveTeacherStage || isPostGameReviewStage;
  const stageIndex = isLiveTeacherStage
    ? game?.current_question_index ?? 0
    : Math.max(0, Math.min(reviewIdx, Math.max(0, questions.length - 1)));
  const stageQuestion = showQuestionStage ? questions[stageIndex] ?? null : null;
  const stageStats: QuestionAnswerStats | null = stageQuestion
    ? questionStats[String(stageQuestion.id)] ?? null
    : null;

  // Helper: clicking "Chuyển câu tiếp" on Question stage -> show Leaderboard stage first
  const handleShowIntermissionLeaderboard = useCallback(() => {
    setStageView("leaderboard");
    getSound()?.replayTick(stageIndex);
  }, [getSound, stageIndex]);

  // Helper: clicking "Mở Câu tiếp theo" on Leaderboard stage -> advance server question & show Question stage
  const handleAdvanceFromLeaderboard = useCallback(() => {
    if (actionBusy) return;
    sendAction({ action: "next_question" });
  }, [actionBusy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard shortcuts in presentation / stage mode
  useEffect(() => {
    if (!showQuestionStage && !(presentationMode && stageView === "leaderboard")) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      if (e.code === "Escape" && presentationMode) {
        e.preventDefault();
        exitPresentationMode();
        return;
      }
      if (tag === "button" || tag === "a") return;

      if (presentationMode && stageView === "leaderboard") {
        if ((e.code === "Space" || e.code === "Enter") && isLiveTeacherStage && game && stageIndex < game.total_questions - 1) {
          e.preventDefault();
          handleAdvanceFromLeaderboard();
        }
        return;
      }

      if (showQuestionStage && stageQuestion) {
        if (e.code === "Space") {
          e.preventDefault();
          triggerRevealToggle();
        } else if (e.code === "Enter" && presentationMode && isLiveTeacherStage && game && stageIndex < game.total_questions - 1) {
          e.preventDefault();
          handleShowIntermissionLeaderboard();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showQuestionStage,
    stageQuestion,
    presentationMode,
    stageView,
    isLiveTeacherStage,
    game,
    stageIndex,
    triggerRevealToggle,
    exitPresentationMode,
    handleShowIntermissionLeaderboard,
    handleAdvanceFromLeaderboard,
  ]);

  function openPostGameReview() {
    setReviewIdx(0);
    setAnswerRevealed(false);
    setJustRevealed(false);
    setReviewOpen(true);
    setStageView("question");
    setPresentationMode(true);
    enterBrowserFullscreen();
    getSound()?.questionOpen();
  }

  function stepReviewQuestion(nextIdx: number) {
    const clamped = Math.max(0, Math.min(questions.length - 1, nextIdx));
    setReviewIdx(clamped);
    setAnswerRevealed(false);
    setJustRevealed(false);
    getSound()?.questionOpen();
  }

  return (
    <AdminShell title={game ? `Đấu trường · ${game.classroom_name}` : "Đấu trường lấy điểm"}>
      <div className="space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/admin/classes/${classId}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại lớp {game?.classroom_name || ""}</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {(isLiveTeacherStage || isLiveAutoStage) && (
              <button
                type="button"
                onClick={() =>
                  enterPresentationMode(isLiveTeacherStage ? "question" : "leaderboard", true)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-azota-600 hover:bg-azota-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>
                  {isLiveTeacherStage ? "Trình chiếu toàn màn hình" : "BXH toàn màn hình"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleSound}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                soundOn
                  ? "bg-violet-50 border-violet-200 text-violet-700 hover:bg-violet-100"
                  : "bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200"
              }`}
              title={soundOn ? "Đang bật hiệu ứng âm thanh (bấm để tắt)" : "Đang tắt tiếng (bấm để bật)"}
            >
              {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundOn ? "Âm thanh" : "Đã tắt tiếng"}</span>
            </button>

            {game?.status === "finished" && leaderboard.length > 0 && !game.is_frozen && (
              <button
                type="button"
                onClick={() => {
                  enterPresentationMode("leaderboard", true);
                  setCeremonyTrigger((c) => c + 1);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 text-xs font-black shadow-sm transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Vinh danh Top 3</span>
              </button>
            )}

            {game?.status === "finished" && questions.length > 0 && (
              <button
                type="button"
                onClick={() => (reviewOpen ? setReviewOpen(false) : openPostGameReview())}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                  reviewOpen
                    ? "bg-indigo-600 border-indigo-600 text-white shadow-sm"
                    : "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100"
                }`}
              >
                <BookOpenCheck className="w-3.5 h-3.5" />
                <span>{reviewOpen ? "Đóng sửa bài" : "Sửa bài từng câu"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => loadState()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Làm mới</span>
            </button>

            <button
              type="button"
              onClick={copyPlayLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-xs font-bold transition cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? "Đã copy link" : `Link phòng (${code})`}</span>
            </button>

            <a
              href={`/api/quiz-games/${code}/export`}
              download
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất Excel</span>
            </a>

            {game?.status === "waiting" && game.is_published === false && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => sendAction({ action: "open_lobby" })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Mở phòng chờ</span>
              </button>
            )}

            {game?.status === "waiting" && game.is_published !== false && (
              <>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => sendAction({ action: "hide" })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 text-xs font-bold transition cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>Ẩn phòng</span>
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => sendAction({ action: "start" })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Bắt đầu chạy!</span>
                </button>
              </>
            )}

            {game?.status === "active" && (
              <>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => sendAction({ action: "pause" })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 text-xs font-bold transition cursor-pointer"
                  title="Tạm tắt ẩn khỏi học sinh"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>Tắt tạm</span>
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleFinishEarly}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  <span>Kết thúc</span>
                </button>
              </>
            )}

            {game && (
              <button
                type="button"
                onClick={handleDeleteGame}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold transition cursor-pointer"
                title="Xóa đấu trường này"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa</span>
              </button>
            )}
          </div>
        </div>

        {loading || !game ? (
          <div className="h-64 bg-white rounded-3xl border border-slate-200 animate-pulse" />
        ) : (
          <>
            {/* Hero Status Banner */}
            <div className="relative rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white p-6 shadow-xl border border-indigo-500/30 overflow-hidden">
              <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-indigo-500/15 blur-3xl" />
              <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1 rounded-full border ${
                        game.status === "active"
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
                          : game.status === "waiting"
                            ? "bg-slate-500/25 text-slate-200 border-slate-400/40"
                            : "bg-amber-500/20 text-amber-300 border-amber-400/40"
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          game.status === "active"
                            ? "bg-emerald-400 animate-pulse"
                            : game.status === "waiting"
                              ? "bg-slate-300"
                              : "bg-amber-400"
                        }`}
                      />
                      {game.status === "active"
                        ? "ĐANG THI ĐẤU TRỰC TIẾP"
                        : game.status === "waiting"
                          ? game.is_published === false
                            ? "ĐANG TẮT (CHUẨN BỊ TRƯỚC)"
                            : "PHÒNG CHỜ · ĐANG ĐỢI HỌC SINH VÀO"
                          : "ĐÃ KẾT THÚC"}
                    </span>
                    <span className="text-xs font-semibold text-indigo-200 bg-white/10 px-2.5 py-1 rounded-full">
                      {game.total_questions} câu ·{" "}
                      {game.control_mode === "teacher"
                        ? "GV chuyển câu · Vô hạn thời gian"
                        : `HS tự làm · ${game.duration_minutes}p`}
                    </span>
                    {game.freeze_last_n > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-cyan-200 bg-cyan-500/20 border border-cyan-400/30 px-2.5 py-1 rounded-full">
                        <Snowflake className="w-3.5 h-3.5" />
                        Đóng băng {game.freeze_last_n} câu cuối
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight">{game.title}</h2>
                  <p className="text-xs sm:text-sm text-indigo-200/80">
                    {game.status === "waiting" && game.is_published === false ? (
                      <>
                        Đấu trường đang ở trạng thái <strong>Tắt (ẩn hoàn toàn với học sinh)</strong>.
                        Khi vào lớp, bấm <strong>Mở phòng chờ</strong> để học sinh vào tập trung!
                      </>
                    ) : game.status === "waiting" ? (
                      <>
                        Phòng chờ đang mở! Học sinh vào <strong>Cổng Học sinh</strong> để tập trung
                        vào phòng <code className="font-mono text-amber-300 font-bold">{game.code}</code>.
                        Khi thấy sĩ số vào đủ, bấm <strong>Bắt đầu cuộc thi ngay!</strong>
                      </>
                    ) : (
                      <>
                        Mã phòng:{" "}
                        <code className="font-mono text-amber-300 font-bold">{game.code}</code> ·
                        Học sinh vào Cổng HS sẽ thấy ngay nút <strong>Vào thi đấu</strong>.
                      </>
                    )}
                  </p>
                </div>

                {/* Right: KPI or Lobby CTA */}
                {game.status === "waiting" && game.is_published === false ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => sendAction({ action: "open_lobby" })}
                    className="inline-flex items-center justify-center gap-2 px-7 py-4 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:brightness-110 text-slate-950 font-black text-base shadow-[0_0_30px_rgba(56,189,248,0.4)] transition cursor-pointer shrink-0"
                  >
                    <Users className="w-5 h-5" />
                    <span>Mở phòng chờ cho HS vào!</span>
                  </button>
                ) : game.status === "waiting" ? (
                  <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0">
                    <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl px-5 py-3 text-center">
                      <div className="text-[11px] uppercase tracking-wider text-cyan-200 flex items-center justify-center gap-1">
                        <Users className="w-3.5 h-3.5" /> Đã vào phòng
                      </div>
                      <div className="font-black text-2xl sm:text-3xl mt-0.5 text-amber-300">
                        {leaderboard.length}
                        <span className="text-sm font-semibold text-indigo-200/70">
                          /{game.roster_count}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => sendAction({ action: "start" })}
                      className="inline-flex items-center justify-center gap-2 px-7 py-4 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 text-slate-950 font-black text-base shadow-[0_0_30px_rgba(52,211,153,0.45)] transition cursor-pointer shrink-0"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>Bắt đầu cuộc thi!</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3 shrink-0">
                    {game.control_mode === "teacher" ? (
                      <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl px-4 py-3 text-center">
                        <div className="text-[11px] uppercase tracking-wider text-indigo-200 flex items-center justify-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" /> Câu hiện tại
                        </div>
                        <div className="font-mono font-black text-xl sm:text-2xl mt-1 text-amber-300">
                          {game.status === "finished"
                            ? `${game.total_questions}/${game.total_questions}`
                            : `${game.current_question_index + 1}/${game.total_questions}`}
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl px-4 py-3 text-center">
                        <div className="text-[11px] uppercase tracking-wider text-indigo-200 flex items-center justify-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> Còn lại
                        </div>
                        <div
                          className={`font-mono font-black text-xl sm:text-2xl mt-1 ${
                            game.status === "active" && remainingMs <= 60_000
                              ? "text-rose-300 animate-pulse"
                              : "text-amber-300"
                          }`}
                        >
                          {game.status === "finished" ? "00:00" : formatTimer(remainingMs)}
                        </div>
                      </div>
                    )}
                    <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl px-4 py-3 text-center">
                      <div className="text-[11px] uppercase tracking-wider text-indigo-200 flex items-center justify-center gap-1">
                        <Users className="w-3.5 h-3.5" /> Tham gia
                      </div>
                      <div className="font-black text-xl sm:text-2xl mt-1">
                        {leaderboard.length}
                        <span className="text-xs font-semibold text-indigo-200/70">
                          /{game.roster_count}
                        </span>
                      </div>
                    </div>
                    <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl px-4 py-3 text-center">
                      <div className="text-[11px] uppercase tracking-wider text-indigo-200 flex items-center justify-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Xong bài
                      </div>
                      <div className="font-black text-xl sm:text-2xl text-emerald-300 mt-1">
                        {finishedStudents}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Live Lobby Student Roster (while status === "waiting" && is_published) */}
            {game.status === "waiting" && game.is_published !== false && (
              <div className="bg-white rounded-3xl border border-indigo-200/80 shadow-sm p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-extrabold text-slate-800 text-base flex items-center gap-2">
                      <Users className="w-5 h-5 text-indigo-600" />
                      <span>
                        Học sinh đã vào phòng chờ ({leaderboard.length}/{game.roster_count})
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Danh sách tự động cập nhật mỗi 2 giây. Khi học sinh vào đủ, bấm{" "}
                      <strong>Bắt đầu cuộc thi!</strong> để tất cả bắt đầu cùng lúc.
                    </p>
                  </div>
                  <div className="w-44">
                    <div className="flex justify-between text-[11px] font-bold text-indigo-700 mb-1">
                      <span>Tỉ lệ vào phòng</span>
                      <span>
                        {game.roster_count > 0
                          ? Math.min(100, Math.round((leaderboard.length / game.roster_count) * 100))
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-indigo-100 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-500"
                        style={{
                          width: `${
                            game.roster_count > 0
                              ? Math.min(100, Math.round((leaderboard.length / game.roster_count) * 100))
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {leaderboard.length === 0 ? (
                  <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 space-y-2">
                    <Users className="w-9 h-9 text-slate-300 mx-auto animate-pulse" />
                    <div className="text-sm font-semibold text-slate-600">
                      Đang chờ học sinh đầu tiên bước vào phòng...
                    </div>
                    <p className="text-xs text-slate-400">
                      Học sinh chỉ cần vào Cổng Học sinh và bấm <strong>Vào phòng chờ</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2.5">
                    {leaderboard.map((st) => (
                      <div
                        key={st.id}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-50/80 border border-indigo-200/80 text-sm font-bold text-indigo-950 shadow-2xs"
                      >
                        <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                          {getInitials(st.student_name)}
                        </span>
                        <span>{st.student_name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Fullscreen 1-Screen Presentation Stage (Question <-> Intermission Leaderboard, or Auto-mode Live Leaderboard) */}
            {presentationMode &&
              (showQuestionStage ||
                isLiveAutoStage ||
                (game.status === "finished" && stageView === "leaderboard")) && (
              <TeacherArenaFullscreenStage
                gameTitle={game.title}
                classroomName={game.classroom_name}
                roomCode={game.code}
                totalQuestions={game.total_questions}
                totalParticipants={leaderboard.length}
                isFrozen={game.is_frozen}
                freezeLastN={game.freeze_last_n}
                freezeThreshold={game.freeze_threshold}
                isLiveTeacherStage={isLiveTeacherStage}
                isLiveAutoStage={isLiveAutoStage}
                isPostGameReviewStage={isPostGameReviewStage}
                remainingTimeText={game.status === "finished" ? "00:00" : formatTimer(remainingMs)}
                isUrgentTime={isLiveAutoStage && remainingMs <= 60_000}
                rosterCount={game.roster_count}
                finishedStudents={finishedStudents}
                stageView={isLiveAutoStage ? "leaderboard" : stageView}
                stageIndex={stageIndex}
                stageQuestion={stageQuestion}
                stageStats={stageStats}
                allQuestions={questions}
                allQuestionStats={questionStats}
                assets={assets}
                answerRevealed={answerRevealed}
                justRevealed={justRevealed}
                actionBusy={actionBusy}
                soundOn={soundOn}
                isBrowserFullscreen={isBrowserFullscreen}
                displayedLeaderboard={displayedLeaderboard}
                prevRankByStudentId={prevRankByStudentId}
                isReplaying={isReplaying}
                replayLabel={replayFrames[replayIdx]?.label || ""}
                replayStep={replayIdx + 1}
                replayTotal={replayFrames.length}
                hasReplayFrames={replayFrames.length > 1}
                onToggleSound={toggleSound}
                onToggleBrowserFullscreen={toggleBrowserFullscreen}
                onExitPresentation={exitPresentationMode}
                onToggleReveal={() => triggerRevealToggle()}
                onPrevQuestion={() =>
                  isLiveTeacherStage
                    ? sendAction({ action: "prev_question" })
                    : stepReviewQuestion(stageIndex - 1)
                }
                onShowLeaderboard={handleShowIntermissionLeaderboard}
                onBackToQuestion={() => setStageView("question")}
                onAdvanceNextQuestion={handleAdvanceFromLeaderboard}
                onFinishGame={handleFinishEarly}
                onStepReviewQuestion={stepReviewQuestion}
                onOpenPostGameReview={openPostGameReview}
                onUnfreezeAndReplay={handleUnfreezeAndReplay}
                onReplayAgain={() => startReplaySequence(replayFrames)}
                onStopReplay={stopReplay}
                ceremonyTrigger={ceremonyTrigger}
                onTriggerCeremony={() => setCeremonyTrigger((c) => c + 1)}
                onPlayDrumroll={() => getSound()?.drumroll(1.35)}
                onPlayPodiumRank={(rank) => getSound()?.podiumRankReveal(rank)}
                onPlayVictoryCeremony={() => getSound()?.victoryCeremony()}
              />
            )}

            {/* Compact Inline Question Controller (when teacher exits presentation mode to manage) */}
            {!presentationMode && showQuestionStage && stageQuestion && (() => {
              const totalAnswered = stageStats?.answered_count ?? (isLiveTeacherStage ? game.current_question_answered_count : 0);
              const totalCorrect = stageStats?.correct_count ?? 0;
              const accuracyPct = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
              const allDoneNow = isLiveTeacherStage && leaderboard.length > 0 && totalAnswered >= leaderboard.length;
              const normalizedCorrect = String(stageQuestion.correct_option || "").trim().toUpperCase();
              const tfExpected = normalizedCorrect.split(",").map((s) => s.trim());

              return (
                <div
                  className={`rounded-3xl bg-white border-2 overflow-hidden transition-all duration-300 ${
                    answerRevealed
                      ? "border-emerald-400 shadow-[0_0_32px_rgba(16,185,129,0.22)]"
                      : "border-indigo-200 shadow-md"
                  }`}
                >
                  {/* Stage Header */}
                  <div
                    className={`px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3 transition-colors duration-300 ${
                      answerRevealed
                        ? "bg-emerald-700"
                        : isPostGameReviewStage
                          ? "bg-slate-800"
                          : "bg-azota-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="px-3 py-1 rounded-xl bg-white/15 text-xs font-bold tracking-wide">
                        {isPostGameReviewStage ? "SỬA BÀI · " : "ĐANG MỞ "}
                        CÂU {stageIndex + 1} / {game.total_questions}
                      </span>

                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-xl ${
                          allDoneNow
                            ? "bg-emerald-400/25 text-emerald-100 border border-emerald-300/40"
                            : "text-blue-100"
                        }`}
                      >
                        Đã trả lời:{" "}
                        <strong className="text-amber-300">
                          {totalAnswered} / {leaderboard.length}
                        </strong>{" "}
                        học sinh{allDoneNow ? " ✓" : ""}
                      </span>

                      {answerRevealed && totalAnswered > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/20 border border-white/30 text-xs font-extrabold text-white">
                          <BarChart3 className="w-3.5 h-3.5 text-amber-300" />
                          <span>
                            Đúng: {totalCorrect}/{totalAnswered} ({accuracyPct}%)
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Reveal / Hide Answer CTA */}
                      <button
                        type="button"
                        onClick={() => triggerRevealToggle()}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black shadow transition cursor-pointer ${
                          answerRevealed
                            ? "bg-white text-emerald-700 hover:bg-emerald-50"
                            : "bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-[0_0_18px_rgba(52,211,153,0.45)]"
                        }`}
                        title="Phím tắt: Space"
                      >
                        {answerRevealed ? (
                          <>
                            <EyeOff className="w-4 h-4" />
                            <span>Ẩn đáp án</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-4 h-4" />
                            <span>Hiện đáp án</span>
                          </>
                        )}
                      </button>

                      {/* Enter Presentation Mode Button */}
                      <button
                        type="button"
                        onClick={() => enterPresentationMode("question", true)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold transition cursor-pointer"
                        title="Bật trình chiếu toàn màn hình 1 trang"
                      >
                        <Maximize2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Chiếu toàn màn hình</span>
                      </button>

                      {/* Prev Question */}
                      <button
                        type="button"
                        disabled={(isLiveTeacherStage && actionBusy) || stageIndex <= 0}
                        onClick={() =>
                          isLiveTeacherStage
                            ? sendAction({ action: "prev_question" })
                            : stepReviewQuestion(stageIndex - 1)
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 text-xs font-bold transition cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Câu trước</span>
                      </button>

                      {/* Next Question or Finish */}
                      {stageIndex < game.total_questions - 1 ? (
                        <button
                          type="button"
                          disabled={isLiveTeacherStage && actionBusy}
                          onClick={() =>
                            isLiveTeacherStage
                              ? sendAction({ action: "next_question" })
                              : stepReviewQuestion(stageIndex + 1)
                          }
                          className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-black shadow transition cursor-pointer"
                        >
                          <span>{isLiveTeacherStage ? "Chuyển câu tiếp" : "Câu tiếp theo"}</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      ) : isLiveTeacherStage ? (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={handleFinishEarly}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white text-xs font-black shadow transition cursor-pointer"
                        >
                          <StopCircle className="w-4 h-4" />
                          <span>Kết thúc vòng đấu</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setReviewOpen(false)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-black transition cursor-pointer"
                        >
                          <span>Xong sửa bài</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Question Navigator in Post-Game Review Mode */}
                  {isPostGameReviewStage && questions.length > 1 && (
                    <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto">
                      <span className="text-[11px] font-bold text-slate-500 uppercase mr-1 shrink-0">
                        Chọn câu:
                      </span>
                      {questions.map((q, idx) => {
                        const qSt = questionStats[String(q.id)];
                        const qAcc =
                          qSt && qSt.answered_count > 0
                            ? Math.round((qSt.correct_count / qSt.answered_count) * 100)
                            : null;
                        const active = idx === stageIndex;
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => stepReviewQuestion(idx)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer shrink-0 ${
                              active
                                ? "bg-indigo-600 text-white shadow-xs"
                                : qAcc !== null && qAcc < 50
                                  ? "bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                            }`}
                            title={qAcc !== null ? `Tỉ lệ đúng: ${qAcc}%` : undefined}
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Question Body & Options */}
                  <div className="p-5 space-y-4">
                    {/* Reveal Attention Banner */}
                    {answerRevealed && (
                      <div
                        className={`rounded-2xl px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 text-white flex flex-wrap items-center justify-between gap-2 shadow-md transition-all duration-300 ${
                          justRevealed ? "ring-4 ring-emerald-300/80 scale-[1.01]" : ""
                        }`}
                      >
                        <div className="flex items-center gap-2 font-black text-xs sm:text-sm tracking-wide">
                          <Sparkles className={`w-4 h-4 text-amber-200 ${justRevealed ? "animate-spin" : ""}`} />
                          <span>ĐÃ CÔNG BỐ ĐÁP ÁN ĐÚNG — CẢ LỚP CHÚ Ý SỬA BÀI!</span>
                        </div>
                        {totalAnswered > 0 && (
                          <span className="text-xs font-extrabold bg-white/20 px-2.5 py-0.5 rounded-full">
                            {accuracyPct}% học sinh trả lời đúng ({totalCorrect}/{totalAnswered})
                          </span>
                        )}
                      </div>
                    )}

                    <div className="font-semibold text-slate-800 leading-relaxed text-sm sm:text-base">
                      <AzotaRichText text={stageQuestion.content} assets={assets} />
                    </div>

                    {/* Multiple Choice Options with Reveal Highlight & Distribution Bars */}
                    {stageQuestion.question_type === "multiple_choice" && (
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {(["A", "B", "C", "D"] as const).map((opt) => {
                          const txt =
                            stageQuestion[`option_${opt.toLowerCase()}` as keyof QuizQuestionItem];
                          if (!txt || typeof txt !== "string") return null;

                          const isCorrectOpt = normalizedCorrect === opt;
                          const optCount = stageStats?.option_counts?.[opt] ?? 0;
                          const optPct =
                            totalAnswered > 0 ? Math.round((optCount / totalAnswered) * 100) : 0;

                          return (
                            <div
                              key={opt}
                              className={`relative overflow-hidden rounded-2xl border-2 transition-all duration-500 px-4 py-3 text-xs sm:text-sm ${
                                answerRevealed && isCorrectOpt
                                  ? `bg-gradient-to-r from-emerald-500 to-teal-500 border-emerald-300 text-white shadow-[0_0_28px_rgba(16,185,129,0.45)] scale-[1.02] z-10 ${
                                      justRevealed ? "ring-4 ring-emerald-300 animate-pulse" : ""
                                    }`
                                  : answerRevealed
                                    ? "bg-slate-50 border-slate-200 text-slate-500 opacity-55"
                                    : "bg-slate-50 border-slate-200 text-slate-700"
                              }`}
                            >
                              {/* Background percentage bar when revealed */}
                              {answerRevealed && totalAnswered > 0 && (
                                <div
                                  className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-700 ${
                                    isCorrectOpt ? "bg-white/15" : "bg-rose-200/45"
                                  }`}
                                  style={{ width: `${optPct}%` }}
                                />
                              )}

                              <div className="relative flex items-start justify-between gap-2.5">
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <span
                                    className={`rounded-xl font-black flex items-center justify-center shrink-0 transition-all w-6 h-6 text-xs ${
                                      answerRevealed && isCorrectOpt
                                        ? "bg-white text-emerald-700 shadow-sm"
                                        : answerRevealed
                                          ? "bg-slate-200 text-slate-500"
                                          : "bg-indigo-100 text-indigo-700"
                                    }`}
                                  >
                                    {answerRevealed && isCorrectOpt ? (
                                      <Check className="w-4 h-4 stroke-[3]" />
                                    ) : (
                                      opt
                                    )}
                                  </span>
                                  <div className="pt-0.5 min-w-0">
                                    {answerRevealed && isCorrectOpt && (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/25 text-white mb-1">
                                        ✓ ĐÁP ÁN ĐÚNG ({opt})
                                      </span>
                                    )}
                                    <div className={answerRevealed && isCorrectOpt ? "font-bold text-white" : ""}>
                                      <AzotaRichText text={txt} assets={assets} />
                                    </div>
                                  </div>
                                </div>

                                {answerRevealed && totalAnswered > 0 && (
                                  <div
                                    className={`shrink-0 text-right font-extrabold text-xs px-2 py-1 rounded-lg ${
                                      isCorrectOpt
                                        ? "bg-white/25 text-white"
                                        : optCount > 0
                                          ? "bg-rose-100 text-rose-700"
                                          : "bg-slate-200/70 text-slate-500"
                                    }`}
                                  >
                                    <div>{optPct}%</div>
                                    <div className="text-[10px] font-semibold opacity-90">{optCount} HS</div>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* True / False Statements with Reveal Highlight */}
                    {stageQuestion.question_type === "true_false" && (
                      <div className="space-y-2.5">
                        {(["a", "b", "c", "d"] as const).map((letter, idx) => {
                          const txt =
                            stageQuestion[`option_${letter}` as keyof QuizQuestionItem];
                          if (!txt || typeof txt !== "string") return null;
                          const expectedVal = tfExpected[idx] || "";
                          const isTrueAns = expectedVal === "Đ" || expectedVal === "D" || expectedVal === "T" || expectedVal === "TRUE";
                          const itemCorrectCount = stageStats?.tf_item_correct?.[idx] ?? 0;
                          const itemAccPct =
                            totalAnswered > 0 ? Math.round((itemCorrectCount / totalAnswered) * 100) : 0;

                          return (
                            <div
                              key={letter}
                              className={`rounded-2xl border-2 px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-all duration-500 text-xs sm:text-sm ${
                                answerRevealed
                                  ? isTrueAns
                                    ? "bg-emerald-50 border-emerald-400 text-emerald-950 shadow-sm"
                                    : "bg-rose-50 border-rose-300 text-rose-950 shadow-sm"
                                  : "bg-slate-50 border-slate-200 text-slate-700"
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                <span
                                  className={`w-6 h-6 rounded-lg font-black text-xs flex items-center justify-center shrink-0 uppercase ${
                                    answerRevealed
                                      ? isTrueAns
                                        ? "bg-emerald-600 text-white"
                                        : "bg-rose-600 text-white"
                                      : "bg-indigo-100 text-indigo-700"
                                  }`}
                                >
                                  {letter}
                                </span>
                                <span className="pt-0.5">
                                  <AzotaRichText text={txt} assets={assets} />
                                </span>
                              </div>

                              {answerRevealed && (
                                <div className="flex items-center gap-2 shrink-0">
                                  {totalAnswered > 0 && (
                                    <span className="text-[11px] font-bold text-slate-600 bg-white/80 border border-slate-200 px-2 py-0.5 rounded-lg">
                                      {itemAccPct}% HS đúng
                                    </span>
                                  )}
                                  <span
                                    className={`px-3 py-1 rounded-xl text-xs font-black tracking-wide shadow-xs ${
                                      isTrueAns
                                        ? "bg-emerald-600 text-white"
                                        : "bg-rose-600 text-white"
                                    }`}
                                  >
                                    {isTrueAns ? "✓ ĐÚNG" : "✕ SAI"}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Short Answer with Reveal Highlight */}
                    {stageQuestion.question_type === "short_answer" && (
                      <div className="space-y-3">
                        {answerRevealed ? (
                          <div
                            className={`rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white p-5 border-2 border-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.4)] transition-all duration-300 ${
                              justRevealed ? "ring-4 ring-emerald-300 scale-[1.01]" : ""
                            }`}
                          >
                            <div className="text-xs font-black uppercase tracking-wider text-emerald-100">
                              ✓ Đáp án chính xác
                            </div>
                            <div className="font-black mt-1 tracking-wide text-2xl">
                              {stageQuestion.correct_option || "—"}
                            </div>
                            {stageStats?.top_short_answers && stageStats.top_short_answers.length > 0 && (
                              <div className="mt-3 pt-3 border-t border-white/25 flex flex-wrap items-center gap-2">
                                <span className="text-[11px] font-bold text-emerald-100">
                                  HS trả lời nhiều nhất:
                                </span>
                                {stageStats.top_short_answers.map((item, i) => (
                                  <span
                                    key={`${item.answer}-${i}`}
                                    className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg ${
                                      item.is_correct
                                        ? "bg-white text-emerald-700"
                                        : "bg-slate-950/30 text-white/90"
                                    }`}
                                  >
                                    <span>{item.answer}</span>
                                    <span className="opacity-75">({item.count})</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-500 flex items-center justify-between gap-2">
                            <span>Câu hỏi trả lời ngắn — bấm <strong>Hiện đáp án</strong> (hoặc phím Space) để công bố kết quả.</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Subtle shortcut hint */}
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                      <span>
                        Mẹo: Bấm phím <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-600">Space</kbd> để nhanh chóng Hiện / Ẩn đáp án đúng.
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Freeze / Unfreeze Dramatic Banner */}
            {game.is_frozen && (
              <div className="rounded-3xl bg-gradient-to-r from-cyan-950 via-sky-900 to-indigo-950 text-white border-2 border-cyan-400/60 p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_0_35px_rgba(34,211,238,0.2)]">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-cyan-400/20 border border-cyan-300/40 text-cyan-200 flex items-center justify-center shrink-0">
                    <Snowflake className="w-6 h-6 animate-spin" style={{ animationDuration: "8s" }} />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                      ❄️ Bảng xếp hạng đang đóng băng ({game.freeze_last_n} câu cuối)
                    </div>
                    <p className="text-xs sm:text-sm text-cyan-100/90 mt-0.5">
                      Điểm số hiện đang dừng ở <strong>Câu {game.freeze_threshold}/{game.total_questions}</strong>.
                      Bấm nút bên cạnh để giải băng và chạy bảng xếp hạng đến hết cuộc thi!
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleUnfreezeAndReplay}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 font-black text-sm shadow-[0_0_24px_rgba(251,191,36,0.45)] transition cursor-pointer shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Bật giải băng &amp; Chạy bảng điểm!</span>
                </button>
              </div>
            )}

            {/* Replay Animation Progress Banner */}
            {isReplaying && replayFrames[replayIdx] && (
              <div className="rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-2.5 font-bold text-sm">
                  <Sparkles className="w-5 h-5" />
                  <span>Đang chạy bảng điểm: {replayFrames[replayIdx].label}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold bg-slate-950/15 px-2.5 py-1 rounded-lg">
                    Bước {replayIdx + 1} / {replayFrames.length}
                  </span>
                  <button
                    type="button"
                    onClick={stopReplay}
                    className="text-xs font-bold px-3 py-1 rounded-lg bg-slate-950 text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Bỏ qua
                  </button>
                </div>
              </div>
            )}

            {/* Redesigned Top 3 Elevated Podium */}
            {displayedLeaderboard.length > 0 && (
              <div className="rounded-3xl bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 p-6 sm:p-8 border border-indigo-500/30 shadow-xl text-white">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
                  <div className="flex items-center gap-2">
                    <Crown className="w-5 h-5 text-amber-400" />
                    <h3 className="font-black text-base sm:text-lg tracking-tight">
                      Bảng Vàng Top 3 {game.is_frozen && !isReplaying ? "(Đang đóng băng ❄️)" : ""}
                    </h3>
                  </div>
                  {!isReplaying && replayFrames.length > 1 && (
                    <button
                      type="button"
                      onClick={() => startReplaySequence(replayFrames)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 text-xs font-bold transition cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Phát lại chạy bảng điểm</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  {/* #2 Silver (Left on desktop) */}
                  <div className="order-2 md:order-1">
                    {top2 ? (
                      <div className="rounded-2xl bg-gradient-to-b from-slate-700/60 to-slate-800/80 border border-slate-400/40 p-5 text-center space-y-2.5 transition-all duration-500">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900 font-black text-base flex items-center justify-center mx-auto shadow">
                          {getInitials(top2.student_name)}
                        </div>
                        <span className="inline-block text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-300/20 text-slate-200">
                          🥈 Hạng 2
                        </span>
                        <div className="font-extrabold text-base text-white truncate">
                          {top2.student_name}
                        </div>
                        <div className="font-mono font-black text-2xl text-slate-100">
                          {top2.speed_score}{" "}
                          <span className="text-xs font-semibold text-slate-300">đ</span>
                        </div>
                        <div className="flex items-center justify-center gap-2 text-xs text-slate-300">
                          <span className="px-2 py-0.5 rounded-md bg-white/10 font-bold text-emerald-300">
                            {top2.grade_score}/10
                          </span>
                          <span>
                            {top2.correct_count}/{game.total_questions} đúng
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="h-44 rounded-2xl border border-dashed border-white/10 flex items-center justify-center text-xs text-slate-500">
                        Chờ Hạng 2
                      </div>
                    )}
                  </div>

                  {/* #1 Gold (Center & Tallest) */}
                  <div className="order-1 md:order-2">
                    {top1 && (
                      <div className="relative rounded-3xl bg-gradient-to-b from-amber-400/25 via-amber-500/15 to-slate-900/90 border-2 border-amber-400 p-6 text-center space-y-3 shadow-[0_0_40px_rgba(251,191,36,0.3)] transition-all duration-500">
                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500 text-slate-950 font-black text-xl flex items-center justify-center mx-auto shadow-lg shadow-amber-500/30">
                          {getInitials(top1.student_name)}
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full bg-amber-400 text-slate-950">
                          <Crown className="w-3.5 h-3.5" /> Quán quân · #1
                        </span>
                        <div className="font-black text-lg sm:text-xl text-white truncate">
                          {top1.student_name}
                        </div>
                        <div className="font-mono font-black text-3xl sm:text-4xl text-amber-300">
                          {top1.speed_score}{" "}
                          <span className="text-sm font-bold text-amber-200">điểm</span>
                        </div>
                        <div className="flex items-center justify-center gap-2 text-xs">
                          <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/25 border border-emerald-400/40 font-extrabold text-emerald-200">
                            {top1.grade_score} / 10
                          </span>
                          <span className="text-indigo-200">
                            {top1.correct_count}/{game.total_questions} câu đúng
                          </span>
                          {top1.max_streak >= 2 && (
                            <span className="inline-flex items-center gap-0.5 text-orange-300 font-bold">
                              <Flame className="w-3.5 h-3.5" /> {top1.max_streak}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* #3 Bronze (Right on desktop) */}
                  <div className="order-3">
                    {top3 ? (
                      <div className="rounded-2xl bg-gradient-to-b from-orange-900/40 to-slate-800/80 border border-orange-400/40 p-5 text-center space-y-2.5 transition-all duration-500">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-300 to-amber-600 text-slate-950 font-black text-base flex items-center justify-center mx-auto shadow">
                          {getInitials(top3.student_name)}
                        </div>
                        <span className="inline-block text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-orange-400/20 text-orange-200">
                          🥉 Hạng 3
                        </span>
                        <div className="font-extrabold text-base text-white truncate">
                          {top3.student_name}
                        </div>
                        <div className="font-mono font-black text-2xl text-orange-200">
                          {top3.speed_score}{" "}
                          <span className="text-xs font-semibold text-orange-300">đ</span>
                        </div>
                        <div className="flex items-center justify-center gap-2 text-xs text-slate-300">
                          <span className="px-2 py-0.5 rounded-md bg-white/10 font-bold text-emerald-300">
                            {top3.grade_score}/10
                          </span>
                          <span>
                            {top3.correct_count}/{game.total_questions} đúng
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="h-44 rounded-2xl border border-dashed border-white/10 flex items-center justify-center text-xs text-slate-500">
                        Chờ Hạng 3
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Full Modern Leaderboard Table */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-500" />
                  <h3 className="font-bold text-slate-800 text-base">
                    Bảng xếp hạng chi tiết ({displayedLeaderboard.length} học sinh)
                  </h3>
                </div>
                <span className="text-xs text-slate-500">
                  {game.is_frozen && !isReplaying
                    ? "❄️ Đang hiển thị điểm trước khi đóng băng"
                    : "Xếp hạng theo Điểm tốc độ · Tự quy đổi sổ điểm thang 10"}
                </span>
              </div>

              {displayedLeaderboard.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <Users className="w-10 h-10 text-slate-300 mx-auto" />
                  <div className="text-sm font-semibold text-slate-600">
                    Chưa có học sinh nào tham gia vòng đấu này
                  </div>
                  <p className="text-xs text-slate-400">
                    {game.status === "waiting"
                      ? "Hãy bấm nút Bật đấu trường để mở phòng cho học sinh."
                      : "Học sinh vào Cổng Học sinh hoặc mở link phòng để bắt đầu thi đấu."}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                      <tr>
                        <th className="px-5 py-3">Hạng</th>
                        <th className="px-5 py-3">Học sinh</th>
                        <th className="px-5 py-3">Tiến độ</th>
                        <th className="px-5 py-3">Câu đúng</th>
                        <th className="px-5 py-3">Chuỗi</th>
                        <th className="px-5 py-3 text-right">Điểm XH</th>
                        <th className="px-5 py-3 text-right">Điểm sổ (/10)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {displayedLeaderboard.map((p) => {
                        const pct =
                          game.total_questions > 0
                            ? Math.min(100, Math.round((p.answered_count / game.total_questions) * 100))
                            : 0;
                        const prevRank = prevRankByStudentId.get(p.student_user_id);
                        const rankDelta = prevRank !== undefined ? prevRank - p.rank : 0;

                        return (
                          <tr
                            key={p.id}
                            className={`transition-colors duration-300 ${
                              p.rank === 1
                                ? "bg-amber-50/50 hover:bg-amber-50"
                                : p.rank === 2
                                  ? "bg-slate-50/60 hover:bg-slate-100/60"
                                  : p.rank === 3
                                    ? "bg-orange-50/40 hover:bg-orange-50/70"
                                    : "hover:bg-slate-50/70"
                            }`}
                          >
                            <td className="px-5 py-3.5 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <span
                                  className={`w-8 h-8 rounded-xl font-black text-xs flex items-center justify-center ${
                                    p.rank === 1
                                      ? "bg-amber-400 text-slate-950 shadow-xs"
                                      : p.rank === 2
                                        ? "bg-slate-300 text-slate-800"
                                        : p.rank === 3
                                          ? "bg-orange-300 text-orange-950"
                                          : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {p.rank}
                                </span>
                                {isReplaying && rankDelta !== 0 && (
                                  <span
                                    className={`inline-flex items-center text-[11px] font-extrabold px-1.5 py-0.5 rounded-md ${
                                      rankDelta > 0
                                        ? "bg-emerald-100 text-emerald-700"
                                        : "bg-rose-100 text-rose-700"
                                    }`}
                                  >
                                    {rankDelta > 0 ? (
                                      <>
                                        <ArrowUp className="w-3 h-3" />+{rankDelta}
                                      </>
                                    ) : (
                                      <>
                                        <ArrowDown className="w-3 h-3" />
                                        {rankDelta}
                                      </>
                                    )}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                                  {getInitials(p.student_name)}
                                </div>
                                <div>
                                  <div className="font-bold text-slate-800">{p.student_name}</div>
                                  {Boolean(p.hidden_answered_count) && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-cyan-700 bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 rounded mt-0.5">
                                      <Lock className="w-2.5 h-2.5" />+{p.hidden_answered_count} câu
                                      đang đóng băng
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="px-5 py-3.5 min-w-[140px]">
                              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 mb-1">
                                <span>
                                  {p.answered_count}/{game.total_questions}
                                </span>
                                <span className="text-slate-400">{pct}%</span>
                              </div>
                              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-azota-500 transition-[width] duration-300 ease-out"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>

                            <td className="px-5 py-3.5 font-semibold text-emerald-700">
                              {p.correct_count}/{game.total_questions}
                            </td>

                            <td className="px-5 py-3.5">
                              {p.max_streak > 0 ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-lg">
                                  <Flame className="w-3.5 h-3.5" /> {p.max_streak}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>

                            <td className="px-5 py-3.5 text-right font-mono font-black text-indigo-700 text-base">
                              {p.speed_score}
                            </td>

                            <td className="px-5 py-3.5 text-right">
                              <span
                                className={`inline-block font-extrabold text-xs px-2.5 py-1 rounded-lg border ${
                                  p.grade_score >= 8
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                    : p.grade_score >= 5
                                      ? "bg-blue-50 border-blue-200 text-blue-700"
                                      : "bg-rose-50 border-rose-200 text-rose-700"
                                }`}
                              >
                                {p.grade_score} / 10
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}

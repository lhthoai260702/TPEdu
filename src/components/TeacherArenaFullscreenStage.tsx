"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import {
  BarChart3,
  BookOpenCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Maximize2,
  Minimize2,
  Play,
  Snowflake,
  Sparkles,
  StopCircle,
  Trophy,
  Users,
  CheckCircle2,
  Volume2,
  VolumeX,
  X,
  ArrowUp,
  ArrowDown,
} from "lucide-react";

export interface StageLeaderboardEntry {
  rank: number;
  id: number;
  student_user_id: number;
  student_name: string;
  answered_count: number;
  correct_count: number;
  max_streak: number;
  speed_score: number;
  grade_score: number;
}

export interface StageQuestionItem {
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

export interface StageQuestionStats {
  answered_count: number;
  correct_count: number;
  option_counts: Record<string, number>;
  tf_item_correct?: number[];
  top_short_answers?: Array<{ answer: string; count: number; is_correct: boolean }>;
}

interface TeacherArenaFullscreenStageProps {
  gameTitle: string;
  classroomName: string;
  roomCode: string;
  totalQuestions: number;
  totalParticipants: number;
  isFrozen: boolean;
  freezeLastN: number;
  freezeThreshold: number;
  isLiveTeacherStage: boolean;
  isLiveAutoStage: boolean;
  isPostGameReviewStage: boolean;
  remainingTimeText: string;
  isUrgentTime: boolean;
  rosterCount: number;
  finishedStudents: number;
  stageView: "question" | "leaderboard";
  stageIndex: number;
  stageQuestion: StageQuestionItem | null;
  stageStats: StageQuestionStats | null;
  allQuestions: StageQuestionItem[];
  allQuestionStats: Record<string, StageQuestionStats>;
  assets: Record<string, AssetItem>;
  answerRevealed: boolean;
  justRevealed: boolean;
  actionBusy: boolean;
  soundOn: boolean;
  isBrowserFullscreen: boolean;
  displayedLeaderboard: StageLeaderboardEntry[];
  prevRankByStudentId: Map<number, number>;
  isReplaying: boolean;
  replayLabel: string;
  replayStep: number;
  replayTotal: number;
  hasReplayFrames: boolean;
  onToggleSound: () => void;
  onToggleBrowserFullscreen: () => void;
  onExitPresentation: () => void;
  onToggleReveal: () => void;
  onPrevQuestion: () => void;
  onShowLeaderboard: () => void;
  onBackToQuestion: () => void;
  onAdvanceNextQuestion: () => void;
  onFinishGame: () => void;
  onStepReviewQuestion: (idx: number) => void;
  onOpenPostGameReview: () => void;
  onUnfreezeAndReplay: () => void;
  onReplayAgain: () => void;
  onStopReplay: () => void;
  ceremonyTrigger: number;
  onTriggerCeremony: () => void;
  onPlayDrumroll: () => void;
  onPlayPodiumRank: (rank: 2 | 3) => void;
  onPlayVictoryCeremony: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function TeacherArenaFullscreenStage({
  gameTitle,
  classroomName,
  roomCode,
  totalQuestions,
  totalParticipants,
  isFrozen,
  freezeLastN,
  freezeThreshold,
  isLiveTeacherStage,
  isLiveAutoStage,
  isPostGameReviewStage,
  remainingTimeText,
  isUrgentTime,
  rosterCount,
  finishedStudents,
  stageView,
  stageIndex,
  stageQuestion,
  stageStats,
  allQuestions,
  allQuestionStats,
  assets,
  answerRevealed,
  justRevealed,
  actionBusy,
  soundOn,
  isBrowserFullscreen,
  displayedLeaderboard,
  prevRankByStudentId,
  isReplaying,
  replayLabel,
  replayStep,
  replayTotal,
  hasReplayFrames,
  onToggleSound,
  onToggleBrowserFullscreen,
  onExitPresentation,
  onToggleReveal,
  onPrevQuestion,
  onShowLeaderboard,
  onBackToQuestion,
  onAdvanceNextQuestion,
  onFinishGame,
  onStepReviewQuestion,
  onOpenPostGameReview,
  onUnfreezeAndReplay,
  onReplayAgain,
  onStopReplay,
  ceremonyTrigger,
  onTriggerCeremony,
  onPlayDrumroll,
  onPlayPodiumRank,
  onPlayVictoryCeremony,
}: TeacherArenaFullscreenStageProps) {
  const totalAnswered = stageStats?.answered_count ?? 0;
  const totalCorrect = stageStats?.correct_count ?? 0;
  const accuracyPct = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
  const allDoneNow = isLiveTeacherStage && totalParticipants > 0 && totalAnswered >= totalParticipants;
  const normalizedCorrect = String(stageQuestion?.correct_option || "").trim().toUpperCase();
  const tfExpected = normalizedCorrect.split(",").map((s) => s.trim());

  const top1 = displayedLeaderboard[0] ?? null;
  const top2 = displayedLeaderboard[1] ?? null;
  const top3 = displayedLeaderboard[2] ?? null;
  const runnersUp = displayedLeaderboard.slice(3, 9);
  const remainingCount = Math.max(0, displayedLeaderboard.length - 9);

  // Top 3 Victory Ceremony state ("idle" | "drumroll" | "rank3" | "rank2" | "rank1" | "done")
  const [ceremonyStage, setCeremonyStage] = useState<
    "idle" | "drumroll" | "rank3" | "rank2" | "rank1" | "done"
  >("idle");
  const ceremonyTimersRef = useRef<number[]>([]);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiRafRef = useRef<number | null>(null);

  const clearCeremonyTimers = useCallback(() => {
    for (const id of ceremonyTimersRef.current) {
      window.clearTimeout(id);
    }
    ceremonyTimersRef.current = [];
  }, []);

  const stopConfetti = useCallback(() => {
    if (confettiRafRef.current !== null) {
      window.cancelAnimationFrame(confettiRafRef.current);
      confettiRafRef.current = null;
    }
    const canvas = confettiCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, []);

  const launchConfetti = useCallback(() => {
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;
    stopConfetti();
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const colors = ["#fbbf24", "#f59e0b", "#34d399", "#60a5fa", "#a78bfa", "#fb7185", "#ffffff"];
    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      w: number;
      h: number;
      color: string;
      rot: number;
      vRot: number;
      life: number;
    }> = [];

    // Two celebratory cannons from bottom-left and bottom-right + top shower
    for (let i = 0; i < 150; i++) {
      const side = i % 3;
      const x =
        side === 0
          ? canvas.width * 0.08
          : side === 1
            ? canvas.width * 0.92
            : Math.random() * canvas.width;
      const y = side === 2 ? -20 - Math.random() * 140 : canvas.height * 0.82;
      const vx =
        side === 0
          ? 4 + Math.random() * 9
          : side === 1
            ? -(4 + Math.random() * 9)
            : (Math.random() - 0.5) * 4;
      const vy = side === 2 ? 2 + Math.random() * 4 : -(10 + Math.random() * 11);
      particles.push({
        x,
        y,
        vx,
        vy,
        w: 6 + Math.random() * 7,
        h: 4 + Math.random() * 5,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        life: 1,
      });
    }

    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.22; // gravity
        p.vx *= 0.992;
        p.rot += p.vRot;
        p.life -= 0.0055;
        if (p.life > 0 && p.y < canvas.height + 40) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }
      if (alive) {
        confettiRafRef.current = window.requestAnimationFrame(tick);
      } else {
        confettiRafRef.current = null;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
    confettiRafRef.current = window.requestAnimationFrame(tick);
  }, [stopConfetti]);

  const skipCeremony = useCallback(() => {
    clearCeremonyTimers();
    setCeremonyStage("done");
  }, [clearCeremonyTimers]);

  // Run Top 3 Ceremony sequence whenever ceremonyTrigger increments
  useEffect(() => {
    if (ceremonyTrigger <= 0 || stageView !== "leaderboard" || displayedLeaderboard.length === 0) {
      return;
    }
    clearCeremonyTimers();
    setCeremonyStage("drumroll");
    onPlayDrumroll();

    let t = 1400;
    if (displayedLeaderboard.length >= 3) {
      ceremonyTimersRef.current.push(
        window.setTimeout(() => {
          setCeremonyStage("rank3");
          onPlayPodiumRank(3);
        }, t)
      );
      t += 1400;
    }
    if (displayedLeaderboard.length >= 2) {
      ceremonyTimersRef.current.push(
        window.setTimeout(() => {
          setCeremonyStage("rank2");
          onPlayPodiumRank(2);
        }, t)
      );
      t += 1500;
    }
    ceremonyTimersRef.current.push(
      window.setTimeout(() => {
        setCeremonyStage("rank1");
        onPlayVictoryCeremony();
        launchConfetti();
      }, t)
    );
    ceremonyTimersRef.current.push(
      window.setTimeout(() => {
        setCeremonyStage("done");
      }, t + 2600)
    );

    return () => {
      clearCeremonyTimers();
    };
  }, [ceremonyTrigger]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      clearCeremonyTimers();
      stopConfetti();
    };
  }, [clearCeremonyTimers, stopConfetti]);

  const isCeremonyActive =
    ceremonyStage === "drumroll" ||
    ceremonyStage === "rank3" ||
    ceremonyStage === "rank2" ||
    ceremonyStage === "rank1";
  const showRank3 =
    ceremonyStage === "idle" ||
    ceremonyStage === "done" ||
    ceremonyStage === "rank3" ||
    ceremonyStage === "rank2" ||
    ceremonyStage === "rank1";
  const showRank2 =
    ceremonyStage === "idle" ||
    ceremonyStage === "done" ||
    ceremonyStage === "rank2" ||
    ceremonyStage === "rank1";
  const showRank1 =
    ceremonyStage === "idle" || ceremonyStage === "done" || ceremonyStage === "rank1";
  const showRunnersUp = ceremonyStage === "idle" || ceremonyStage === "done";

  return (
    <div className="fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white flex flex-col select-none">
      {/* Confetti overlay canvas */}
      <canvas
        ref={confettiCanvasRef}
        className="pointer-events-none fixed inset-0 z-20"
      />
      {/* Compact Top Bar (fits in 56px, zero scroll) */}
      <header className="h-14 shrink-0 px-4 sm:px-6 bg-slate-950/80 border-b border-white/10 backdrop-blur flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {stageView === "leaderboard" ? (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black shrink-0 ${
                isLiveAutoStage
                  ? "bg-emerald-400 text-slate-950"
                  : "bg-amber-400 text-slate-950"
              }`}
            >
              {isLiveAutoStage ? (
                <span className="w-2 h-2 rounded-full bg-slate-950 animate-pulse" />
              ) : (
                <Trophy className="w-3.5 h-3.5" />
              )}
              <span>
                {isLiveAutoStage
                  ? "BẢNG XẾP HẠNG TRỰC TIẾP"
                  : isLiveTeacherStage
                    ? `BẢNG XẾP HẠNG · SAU CÂU ${stageIndex + 1}/${totalQuestions}`
                    : "BẢNG XẾP HẠNG CHUNG CUỘC"}
              </span>
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black shrink-0 ${
                answerRevealed
                  ? "bg-emerald-400 text-slate-950"
                  : "bg-indigo-500/30 border border-indigo-400/50 text-indigo-100"
              }`}
            >
              <span>
                {isPostGameReviewStage ? "SỬA BÀI · " : ""}CÂU {stageIndex + 1} / {totalQuestions}
              </span>
            </span>
          )}

          <div className="hidden md:flex items-center gap-2 text-xs text-indigo-200/90 min-w-0">
            <span className="font-bold text-white truncate max-w-[220px]">{gameTitle}</span>
            <span className="opacity-40">·</span>
            <span className="shrink-0">{classroomName}</span>
            <span className="px-2 py-0.5 rounded-md bg-white/10 font-mono font-bold text-amber-300 shrink-0">
              {roomCode}
            </span>
          </div>

          {stageView === "question" && (
            <span
              className={`px-2.5 py-1 rounded-xl text-xs font-bold shrink-0 ${
                allDoneNow
                  ? "bg-emerald-500/25 border border-emerald-400/40 text-emerald-200"
                  : "bg-white/10 text-indigo-100"
              }`}
            >
              Đã trả lời:{" "}
              <strong className="text-amber-300">
                {totalAnswered}/{totalParticipants}
              </strong>
              {allDoneNow ? " ✓" : ""}
            </span>
          )}

          {stageView === "question" && answerRevealed && totalAnswered > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-xs font-extrabold shrink-0">
              <BarChart3 className="w-3.5 h-3.5 text-amber-300" />
              <span>
                Đúng {totalCorrect}/{totalAnswered} ({accuracyPct}%)
              </span>
            </span>
          )}

          {stageView === "leaderboard" && isLiveAutoStage && (
            <>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl font-mono text-xs font-black border shrink-0 ${
                  isUrgentTime
                    ? "bg-rose-500/25 border-rose-400/50 text-rose-200 animate-pulse"
                    : "bg-amber-400/20 border-amber-400/40 text-amber-200"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{remainingTimeText}</span>
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/10 text-indigo-100 text-xs font-bold shrink-0">
                <Users className="w-3.5 h-3.5 text-indigo-300" />
                <span>
                  {totalParticipants}/{rosterCount}
                </span>
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-xs font-bold shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Xong: {finishedStudents}</span>
              </span>
            </>
          )}

          {isFrozen && (
            <span className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-bold shrink-0">
              <Snowflake className="w-3.5 h-3.5" />
              <span>Đóng băng {freezeLastN} câu cuối</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
              soundOn
                ? "bg-violet-500/25 border-violet-400/40 text-violet-100 hover:bg-violet-500/35"
                : "bg-white/5 border-white/10 text-slate-400 hover:bg-white/10"
            }`}
            title={soundOn ? "Tắt âm thanh" : "Bật âm thanh"}
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{soundOn ? "Âm thanh" : "Tắt tiếng"}</span>
          </button>

          <button
            type="button"
            onClick={onToggleBrowserFullscreen}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition cursor-pointer"
            title={isBrowserFullscreen ? "Thu nhỏ trình duyệt" : "Bật toàn màn hình trình duyệt"}
          >
            {isBrowserFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {isBrowserFullscreen ? "Thu nhỏ" : "Toàn màn hình"}
            </span>
          </button>

          <button
            type="button"
            onClick={onExitPresentation}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/35 text-rose-200 text-xs font-bold transition cursor-pointer"
            title="Thoát trình chiếu để về màn hình quản lý (Esc)"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Quản lý</span>
          </button>
        </div>
      </header>

      {/* Optional compact question jumper bar in Post-Game Review mode */}
      {stageView === "question" && isPostGameReviewStage && allQuestions.length > 1 && (
        <div className="shrink-0 px-5 py-2 bg-slate-900/80 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[11px] font-bold text-indigo-200 uppercase mr-1 shrink-0">
            Câu:
          </span>
          {allQuestions.map((q, idx) => {
            const qSt = allQuestionStats[String(q.id)];
            const qAcc =
              qSt && qSt.answered_count > 0
                ? Math.round((qSt.correct_count / qSt.answered_count) * 100)
                : null;
            const active = idx === stageIndex;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => onStepReviewQuestion(idx)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer shrink-0 ${
                  active
                    ? "bg-amber-400 text-slate-950"
                    : qAcc !== null && qAcc < 50
                      ? "bg-rose-500/25 border border-rose-400/40 text-rose-200 hover:bg-rose-500/40"
                      : "bg-white/10 text-indigo-100 hover:bg-white/20"
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      )}

      {/* MAIN 1-SCREEN STAGE */}
      {stageView === "question" && stageQuestion ? (
        <main className="flex-1 min-h-0 flex flex-col justify-center gap-4 px-4 sm:px-8 lg:px-12 py-4 max-w-6xl w-full mx-auto">
          {/* Question Card */}
          <div
            className={`bg-white text-slate-900 rounded-3xl shadow-2xl border-2 px-6 py-5 sm:px-8 sm:py-6 shrink-0 max-h-[40vh] overflow-y-auto transition-all duration-300 ${
              answerRevealed ? "border-emerald-400" : "border-white/20"
            }`}
          >
            {answerRevealed && (
              <div
                className={`mb-3 rounded-2xl px-4 py-2 bg-gradient-to-r from-emerald-500 to-teal-500 text-white flex flex-wrap items-center justify-between gap-2 transition-all ${
                  justRevealed ? "ring-4 ring-emerald-300/80" : ""
                }`}
              >
                <div className="flex items-center gap-2 font-black text-xs sm:text-sm tracking-wide">
                  <Sparkles className={`w-4 h-4 text-amber-200 ${justRevealed ? "animate-spin" : ""}`} />
                  <span>ĐÃ CÔNG BỐ ĐÁP ÁN ĐÚNG — CẢ LỚP CHÚ Ý SỬA BÀI!</span>
                </div>
                {totalAnswered > 0 && (
                  <span className="text-xs font-extrabold bg-white/20 px-2.5 py-0.5 rounded-full">
                    {accuracyPct}% HS đúng ({totalCorrect}/{totalAnswered})
                  </span>
                )}
              </div>
            )}

            <div className="text-lg sm:text-2xl font-bold text-slate-900 leading-snug">
              <AzotaRichText text={stageQuestion.content} assets={assets} />
            </div>
          </div>

          {/* Options Grid — stretches cleanly to fill remaining viewport height without scrolling */}
          <div className="flex-1 min-h-0 flex flex-col justify-center">
            {stageQuestion.question_type === "multiple_choice" && (
              <div className="h-full max-h-[42vh] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {(["A", "B", "C", "D"] as const).map((opt) => {
                  const txt =
                    stageQuestion[`option_${opt.toLowerCase()}` as keyof StageQuestionItem];
                  if (!txt || typeof txt !== "string") return null;

                  const isCorrectOpt = normalizedCorrect === opt;
                  const optCount = stageStats?.option_counts?.[opt] ?? 0;
                  const optPct =
                    totalAnswered > 0 ? Math.round((optCount / totalAnswered) * 100) : 0;

                  return (
                    <div
                      key={opt}
                      className={`relative overflow-hidden rounded-2xl border-2 px-5 py-4 flex items-center justify-between gap-3 transition-all duration-500 ${
                        answerRevealed && isCorrectOpt
                          ? `bg-gradient-to-r from-emerald-500 to-teal-500 border-emerald-300 text-white shadow-[0_0_36px_rgba(16,185,129,0.55)] scale-[1.015] z-10 ${
                              justRevealed ? "ring-4 ring-emerald-300 animate-pulse" : ""
                            }`
                          : answerRevealed
                            ? "bg-white/90 border-slate-200 text-slate-500 opacity-45"
                            : "bg-white border-white/20 text-slate-800 shadow-lg"
                      }`}
                    >
                      {answerRevealed && totalAnswered > 0 && (
                        <div
                          className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-700 ${
                            isCorrectOpt ? "bg-white/20" : "bg-rose-300/45"
                          }`}
                          style={{ width: `${optPct}%` }}
                        />
                      )}

                      <div className="relative flex items-center gap-3.5 min-w-0">
                        <span
                          className={`w-10 h-10 rounded-xl font-black text-base flex items-center justify-center shrink-0 ${
                            answerRevealed && isCorrectOpt
                              ? "bg-white text-emerald-700 shadow"
                              : answerRevealed
                                ? "bg-slate-200 text-slate-500"
                                : "bg-indigo-600 text-white shadow-sm"
                          }`}
                        >
                          {answerRevealed && isCorrectOpt ? (
                            <Check className="w-6 h-6 stroke-[3]" />
                          ) : (
                            opt
                          )}
                        </span>
                        <div className="min-w-0">
                          {answerRevealed && isCorrectOpt && (
                            <div className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/25 text-white mb-0.5">
                              ✓ ĐÁP ÁN ĐÚNG ({opt})
                            </div>
                          )}
                          <div
                            className={`text-base sm:text-xl leading-snug ${
                              answerRevealed && isCorrectOpt ? "font-extrabold text-white" : "font-semibold"
                            }`}
                          >
                            <AzotaRichText text={txt} assets={assets} />
                          </div>
                        </div>
                      </div>

                      {answerRevealed && totalAnswered > 0 && (
                        <div
                          className={`relative shrink-0 text-right font-black px-3 py-1.5 rounded-xl ${
                            isCorrectOpt
                              ? "bg-white/25 text-white"
                              : optCount > 0
                                ? "bg-rose-100 text-rose-700"
                                : "bg-slate-200 text-slate-500"
                          }`}
                        >
                          <div className="text-base leading-none">{optPct}%</div>
                          <div className="text-[11px] font-bold opacity-90 mt-0.5">{optCount} HS</div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {stageQuestion.question_type === "true_false" && (
              <div className="h-full max-h-[42vh] grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(["a", "b", "c", "d"] as const).map((letter, idx) => {
                  const txt = stageQuestion[`option_${letter}` as keyof StageQuestionItem];
                  if (!txt || typeof txt !== "string") return null;
                  const expectedVal = tfExpected[idx] || "";
                  const isTrueAns =
                    expectedVal === "Đ" || expectedVal === "D" || expectedVal === "T" || expectedVal === "TRUE";
                  const itemCorrectCount = stageStats?.tf_item_correct?.[idx] ?? 0;
                  const itemAccPct =
                    totalAnswered > 0 ? Math.round((itemCorrectCount / totalAnswered) * 100) : 0;

                  return (
                    <div
                      key={letter}
                      className={`rounded-2xl border-2 px-4 py-3 flex items-center justify-between gap-3 transition-all duration-500 ${
                        answerRevealed
                          ? isTrueAns
                            ? "bg-emerald-50 border-emerald-400 text-emerald-950 shadow-lg"
                            : "bg-rose-50 border-rose-300 text-rose-950 shadow-lg"
                          : "bg-white border-white/20 text-slate-800 shadow"
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span
                          className={`w-7 h-7 rounded-lg font-black text-xs flex items-center justify-center shrink-0 uppercase ${
                            answerRevealed
                              ? isTrueAns
                                ? "bg-emerald-600 text-white"
                                : "bg-rose-600 text-white"
                              : "bg-indigo-600 text-white"
                          }`}
                        >
                          {letter}
                        </span>
                        <span className="text-sm sm:text-base font-semibold leading-snug">
                          <AzotaRichText text={txt} assets={assets} />
                        </span>
                      </div>

                      {answerRevealed && (
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`px-3 py-1 rounded-xl text-xs font-black ${
                              isTrueAns ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
                            }`}
                          >
                            {isTrueAns ? "✓ ĐÚNG" : "✕ SAI"}
                          </span>
                          {totalAnswered > 0 && (
                            <span className="text-[11px] font-bold text-slate-600">
                              {itemAccPct}% HS đúng
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {stageQuestion.question_type === "short_answer" && (
              <div className="max-w-3xl w-full mx-auto">
                {answerRevealed ? (
                  <div
                    className={`rounded-3xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white p-6 sm:p-8 border-2 border-emerald-300 shadow-[0_0_36px_rgba(16,185,129,0.5)] text-center ${
                      justRevealed ? "ring-4 ring-emerald-300" : ""
                    }`}
                  >
                    <div className="text-xs font-black uppercase tracking-widest text-emerald-100">
                      ✓ ĐÁP ÁN CHÍNH XÁC
                    </div>
                    <div className="text-4xl sm:text-5xl font-black mt-2 tracking-wide">
                      {stageQuestion.correct_option || "—"}
                    </div>
                    {stageStats?.top_short_answers && stageStats.top_short_answers.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-white/25 flex flex-wrap items-center justify-center gap-2">
                        <span className="text-xs font-bold text-emerald-100">
                          HS trả lời nhiều nhất:
                        </span>
                        {stageStats.top_short_answers.map((item, i) => (
                          <span
                            key={`${item.answer}-${i}`}
                            className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg ${
                              item.is_correct
                                ? "bg-white text-emerald-700"
                                : "bg-slate-950/30 text-white"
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
                  <div className="rounded-3xl border-2 border-dashed border-white/25 bg-white/5 px-6 py-8 text-center text-sm sm:text-base text-indigo-200">
                    Câu hỏi trả lời ngắn — bấm <strong className="text-emerald-300">Hiện đáp án</strong> (hoặc phím <kbd className="px-2 py-0.5 rounded bg-white/15 font-mono text-white">Space</kbd>) để công bố kết quả.
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      ) : (
        /* INTERMISSION / FINAL LEADERBOARD 1-SCREEN STAGE (ZERO SCROLL) */
        <main className="flex-1 min-h-0 flex flex-col justify-center gap-4 px-4 sm:px-8 lg:px-12 py-4 max-w-6xl w-full mx-auto overflow-hidden">
          {stageView === "leaderboard" && isLiveAutoStage && (
            <>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl font-mono text-xs font-black border shrink-0 ${
                  isUrgentTime
                    ? "bg-rose-500/25 border-rose-400/50 text-rose-200 animate-pulse"
                    : "bg-amber-400/20 border-amber-400/40 text-amber-200"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{remainingTimeText}</span>
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/10 text-indigo-100 text-xs font-bold shrink-0">
                <Users className="w-3.5 h-3.5 text-indigo-300" />
                <span>
                  {totalParticipants}/{rosterCount}
                </span>
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-xs font-bold shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Xong: {finishedStudents}</span>
              </span>
            </>
          )}

          {isFrozen && (
            <div className="shrink-0 rounded-2xl bg-cyan-950/80 border border-cyan-400/50 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-cyan-100">
                <Snowflake className="w-5 h-5 text-cyan-300 shrink-0 animate-spin" style={{ animationDuration: "8s" }} />
                <span>
                  <strong className="text-cyan-300">BXH đang đóng băng ({freezeLastN} câu cuối)</strong> · Điểm tạm dừng ở Câu {freezeThreshold}/{totalQuestions}.
                </span>
              </div>
              <button
                type="button"
                disabled={actionBusy}
                onClick={onUnfreezeAndReplay}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-xs shadow cursor-pointer shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Giải băng &amp; Chạy bảng điểm!</span>
              </button>
            </div>
          )}

          {isReplaying && (
            <div className="shrink-0 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 px-5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-black text-sm">
                <Sparkles className="w-4 h-4 animate-bounce" />
                <span>Đang chạy bảng điểm: {replayLabel}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold bg-slate-950/15 px-2.5 py-0.5 rounded-lg">
                  Bước {replayStep}/{replayTotal}
                </span>
                <button
                  type="button"
                  onClick={onStopReplay}
                  className="text-xs font-bold px-3 py-1 rounded-lg bg-slate-950 text-white cursor-pointer"
                >
                  Bỏ qua
                </button>
              </div>
            </div>
          )}

          {displayedLeaderboard.length === 0 ? (
            <div className="text-center py-12 text-indigo-200 text-lg font-semibold">
              Chưa có học sinh nào ghi điểm.
            </div>
          ) : (
            <>
              {/* Ceremony Banner */}
              {isCeremonyActive && (
                <div className="shrink-0 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 text-slate-950 px-5 py-2.5 flex items-center justify-between gap-3 shadow-[0_0_30px_rgba(251,191,36,0.45)]">
                  <div className="flex items-center gap-2 font-black text-sm sm:text-base tracking-wide">
                    <Sparkles className="w-5 h-5 animate-spin" />
                    <span>
                      {ceremonyStage === "drumroll"
                        ? "🥁 CÔNG BỐ BẢNG VÀNG TOP 3 XUẤT SẮC NHẤT..."
                        : ceremonyStage === "rank3"
                          ? "🥉 VINH DANH HẠNG 3!"
                          : ceremonyStage === "rank2"
                            ? "🥈 VINH DANH HẠNG 2!"
                            : "👑 CHÚC MỪNG QUÁN QUÂN VÒNG ĐẤU!"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={skipCeremony}
                    className="text-xs font-bold px-3 py-1 rounded-lg bg-slate-950 text-white hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    Bỏ qua
                  </button>
                </div>
              )}

              {/* Top 3 Elevated Podium (Compact, fits 1 screen, animated during ceremony) */}
              <div className="grid grid-cols-3 gap-3 sm:gap-5 items-end shrink-0">
                {/* #2 Silver */}
                <div
                  className={`transition-all duration-700 ${
                    showRank2
                      ? "opacity-100 translate-y-0 scale-100"
                      : "opacity-0 translate-y-10 scale-90 pointer-events-none"
                  }`}
                >
                  {top2 ? (
                    <div
                      className={`rounded-2xl bg-gradient-to-b from-slate-700/70 to-slate-800/90 border border-slate-400/40 p-4 sm:p-5 text-center space-y-1.5 shadow-xl ${
                        ceremonyStage === "rank2" ? "ring-4 ring-slate-300/70" : ""
                      }`}
                    >
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900 font-black text-sm flex items-center justify-center mx-auto">
                        {getInitials(top2.student_name)}
                      </div>
                      <div className="text-[11px] font-black uppercase tracking-wider text-slate-200">
                        🥈 Hạng 2
                      </div>
                      <div className="font-extrabold text-sm sm:text-base text-white truncate">
                        {top2.student_name}
                      </div>
                      <div className="font-mono font-black text-2xl text-slate-100">
                        {top2.speed_score} <span className="text-xs text-slate-300">đ</span>
                      </div>
                      <div className="text-xs text-emerald-300 font-bold">
                        {top2.correct_count}/{totalQuestions} đúng
                      </div>
                    </div>
                  ) : (
                    <div className="h-36 rounded-2xl border border-dashed border-white/10 flex items-center justify-center text-xs text-slate-500">
                      Chờ Hạng 2
                    </div>
                  )}
                </div>

                {/* #1 Gold */}
                <div
                  className={`transition-all duration-700 ${
                    showRank1
                      ? "opacity-100 translate-y-0 scale-100"
                      : "opacity-0 translate-y-12 scale-75 pointer-events-none"
                  }`}
                >
                  {top1 && (
                    <div
                      className={`rounded-3xl bg-gradient-to-b from-amber-400/30 via-amber-500/15 to-slate-900/90 border-2 border-amber-400 p-5 sm:p-6 text-center space-y-2 shadow-[0_0_40px_rgba(251,191,36,0.35)] ${
                        ceremonyStage === "rank1"
                          ? "ring-4 ring-amber-300 shadow-[0_0_65px_rgba(251,191,36,0.65)] scale-[1.03]"
                          : ""
                      }`}
                    >
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500 text-slate-950 font-black text-lg flex items-center justify-center mx-auto shadow-lg">
                        {getInitials(top1.student_name)}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider px-3 py-0.5 rounded-full bg-amber-400 text-slate-950">
                        <Crown className="w-3.5 h-3.5" /> Quán quân · #1
                      </span>
                      <div className="font-black text-base sm:text-xl text-white truncate">
                        {top1.student_name}
                      </div>
                      <div className="font-mono font-black text-3xl sm:text-4xl text-amber-300">
                        {top1.speed_score} <span className="text-sm text-amber-200">đ</span>
                      </div>
                      <div className="flex items-center justify-center gap-2 text-xs">
                        <span className="text-emerald-300 font-bold">
                          {top1.correct_count}/{totalQuestions} câu đúng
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

                {/* #3 Bronze */}
                <div
                  className={`transition-all duration-700 ${
                    showRank3
                      ? "opacity-100 translate-y-0 scale-100"
                      : "opacity-0 translate-y-10 scale-90 pointer-events-none"
                  }`}
                >
                  {top3 ? (
                    <div
                      className={`rounded-2xl bg-gradient-to-b from-orange-900/50 to-slate-800/90 border border-orange-400/40 p-4 sm:p-5 text-center space-y-1.5 shadow-xl ${
                        ceremonyStage === "rank3" ? "ring-4 ring-orange-300/70" : ""
                      }`}
                    >
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-300 to-amber-600 text-slate-950 font-black text-sm flex items-center justify-center mx-auto">
                        {getInitials(top3.student_name)}
                      </div>
                      <div className="text-[11px] font-black uppercase tracking-wider text-orange-200">
                        🥉 Hạng 3
                      </div>
                      <div className="font-extrabold text-sm sm:text-base text-white truncate">
                        {top3.student_name}
                      </div>
                      <div className="font-mono font-black text-2xl text-orange-200">
                        {top3.speed_score} <span className="text-xs text-orange-300">đ</span>
                      </div>
                      <div className="text-xs text-emerald-300 font-bold">
                        {top3.correct_count}/{totalQuestions} đúng
                      </div>
                    </div>
                  ) : (
                    <div className="h-36 rounded-2xl border border-dashed border-white/10 flex items-center justify-center text-xs text-slate-500">
                      Chờ Hạng 3
                    </div>
                  )}
                </div>
              </div>

              {/* Ranks 4..9 Compact 2-Column Grid */}
              {runnersUp.length > 0 && showRunnersUp && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
                  {runnersUp.map((p) => {
                    const prevRank = prevRankByStudentId.get(p.student_user_id);
                    const rankDelta = prevRank !== undefined ? prevRank - p.rank : 0;
                    return (
                      <div
                        key={p.id}
                        className="rounded-xl bg-white/8 border border-white/10 px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-white/15 text-indigo-100 font-black text-xs flex items-center justify-center shrink-0">
                            {p.rank}
                          </span>
                          <span className="font-bold text-sm text-white truncate">
                            {p.student_name}
                          </span>
                          {isReplaying && rankDelta !== 0 && (
                            <span
                              className={`inline-flex items-center text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                                rankDelta > 0
                                  ? "bg-emerald-500/25 text-emerald-300"
                                  : "bg-rose-500/25 text-rose-300"
                              }`}
                            >
                              {rankDelta > 0 ? (
                                <>
                                  <ArrowUp className="w-2.5 h-2.5" />+{rankDelta}
                                </>
                              ) : (
                                <>
                                  <ArrowDown className="w-2.5 h-2.5" />
                                  {rankDelta}
                                </>
                              )}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs text-emerald-300 font-semibold">
                            {p.correct_count}/{totalQuestions} đúng
                          </span>
                          <span className="font-mono font-black text-base text-amber-300">
                            {p.speed_score} đ
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {remainingCount > 0 && showRunnersUp && (
                <div className="text-center text-xs text-indigo-200/70 shrink-0">
                  Và {remainingCount} học sinh khác đang tham gia thi đấu...
                </div>
              )}
            </>
          )}
        </main>
      )}

      {/* Bottom Action Dock (fits in 64px, zero scroll) */}
      <footer className="h-16 shrink-0 px-4 sm:px-8 bg-slate-950/85 border-t border-white/10 backdrop-blur flex items-center justify-between gap-3">
        {stageView === "question" ? (
          <>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={(isLiveTeacherStage && actionBusy) || stageIndex <= 0}
                onClick={onPrevQuestion}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-xs font-bold text-white transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Câu trước</span>
              </button>
              <span className="hidden lg:inline text-xs text-indigo-200/60">
                Phím tắt: <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">Space</kbd> Hiện/Ẩn đáp án
                {isLiveTeacherStage && stageIndex < totalQuestions - 1 && (
                  <>
                    {" · "}
                    <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-white">Enter</kbd> Xem BXH &amp; chuyển câu
                  </>
                )}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleReveal}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-black shadow-lg transition cursor-pointer ${
                  answerRevealed
                    ? "bg-white text-emerald-700 hover:bg-emerald-50"
                    : "bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-[0_0_22px_rgba(52,211,153,0.45)]"
                }`}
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

              {stageIndex < totalQuestions - 1 ? (
                isLiveTeacherStage ? (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={onShowLeaderboard}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-sm font-black shadow-lg transition cursor-pointer"
                  >
                    <span>Chuyển câu tiếp</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStepReviewQuestion(stageIndex + 1)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-black shadow-lg transition cursor-pointer"
                  >
                    <span>Câu tiếp theo</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )
              ) : isLiveTeacherStage ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onFinishGame}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white text-sm font-black shadow-lg transition cursor-pointer"
                >
                  <StopCircle className="w-4 h-4" />
                  <span>Kết thúc vòng đấu</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExitPresentation}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-sm font-black transition cursor-pointer"
                >
                  <span>Xong sửa bài</span>
                </button>
              )}
            </div>
          </>
        ) : (
          /* Leaderboard Dock */
          <>
            <div className="flex items-center gap-2.5">
              {isLiveTeacherStage ? (
                <button
                  type="button"
                  onClick={onBackToQuestion}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Quay lại Câu {stageIndex + 1}</span>
                </button>
              ) : isLiveAutoStage ? (
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Đang cập nhật trực tiếp · Mã phòng:</span>
                  <code className="px-2 py-0.5 rounded bg-white/10 font-mono font-bold text-amber-300">
                    {roomCode}
                  </code>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onOpenPostGameReview}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500/30 hover:bg-indigo-500/45 border border-indigo-400/40 text-indigo-100 text-xs font-bold transition cursor-pointer"
                  >
                    <BookOpenCheck className="w-4 h-4" />
                    <span>Sửa bài từng câu</span>
                  </button>
                  {displayedLeaderboard.length > 0 && !isFrozen && !isReplaying && (
                    <button
                      type="button"
                      onClick={onTriggerCeremony}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400/25 to-orange-400/25 hover:from-amber-400/35 hover:to-orange-400/35 border border-amber-400/45 text-amber-200 text-xs font-bold transition cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Vinh danh Top 3</span>
                    </button>
                  )}
                  {!isReplaying && hasReplayFrames && (
                    <button
                      type="button"
                      onClick={onReplayAgain}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/40 text-amber-200 text-xs font-bold transition cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Phát lại BXH</span>
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {isLiveTeacherStage && stageIndex < totalQuestions - 1 ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onAdvanceNextQuestion}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 hover:brightness-110 disabled:opacity-50 text-slate-950 text-sm font-black shadow-[0_0_24px_rgba(251,191,36,0.45)] transition cursor-pointer"
                >
                  <span>
                    Mở Câu {stageIndex + 2} / {totalQuestions}
                  </span>
                  <ChevronRight className="w-5 h-5" />
                </button>
              ) : isLiveAutoStage ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={onFinishGame}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white text-sm font-black shadow-lg transition cursor-pointer"
                >
                  <StopCircle className="w-4 h-4" />
                  <span>Kết thúc vòng đấu</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExitPresentation}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-sm font-black shadow-lg transition cursor-pointer"
                >
                  <span>Xem bảng chi tiết &amp; Xuất Excel</span>
                </button>
              )}
            </div>
          </>
        )}
      </footer>
    </div>
  );
}

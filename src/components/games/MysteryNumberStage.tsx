"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Radar,
  CalendarHeart,
  FlaskConical,
  Calculator,
  Compass,
  KeyRound,
  Lock,
  Unlock,
  Play,
  FastForward,
  ChevronRight,
  Timer,
} from "lucide-react";
import {
  generateMysteryClues,
  type ClueCategory,
  type MysteryClue,
} from "@/lib/mystery-number-clues";

interface StageStudent {
  id: number;
  student_code: string;
  full_name: string;
}

interface MysteryNumberStageProps {
  allStudents: StageStudent[];
  eligibleStudents: StageStudent[];
  isRunning: boolean;
  runSignal: number;
  soundOn: boolean;
  onRequestStart: () => void;
  onTickSound: (pitch?: number) => void;
  onLockSound: (idx: number) => void;
  onFinish: (winners: StageStudent[]) => void;
}

const CATEGORY_STYLES: Record<
  ClueCategory,
  {
    border: string;
    bg: string;
    badge: string;
    iconColor: string;
    glow: string;
  }
> = {
  radar: {
    border: "border-cyan-400/50",
    bg: "from-cyan-500/15 via-slate-900/90 to-slate-900/95",
    badge: "bg-cyan-500/20 text-cyan-200 border-cyan-400/40",
    iconColor: "text-cyan-300",
    glow: "shadow-[0_0_24px_rgba(34,211,238,0.18)]",
  },
  math: {
    border: "border-violet-400/50",
    bg: "from-violet-500/15 via-slate-900/90 to-slate-900/95",
    badge: "bg-violet-500/20 text-violet-200 border-violet-400/40",
    iconColor: "text-violet-300",
    glow: "shadow-[0_0_24px_rgba(167,139,250,0.18)]",
  },
  holiday: {
    border: "border-rose-400/50",
    bg: "from-rose-500/15 via-slate-900/90 to-slate-900/95",
    badge: "bg-rose-500/20 text-rose-200 border-rose-400/40",
    iconColor: "text-rose-300",
    glow: "shadow-[0_0_24px_rgba(251,113,133,0.18)]",
  },
  chemistry: {
    border: "border-emerald-400/50",
    bg: "from-emerald-500/15 via-slate-900/90 to-slate-900/95",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
    iconColor: "text-emerald-300",
    glow: "shadow-[0_0_24px_rgba(52,211,153,0.18)]",
  },
  culture: {
    border: "border-fuchsia-400/50",
    bg: "from-fuchsia-500/15 via-slate-900/90 to-slate-900/95",
    badge: "bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/40",
    iconColor: "text-fuchsia-300",
    glow: "shadow-[0_0_24px_rgba(232,121,249,0.18)]",
  },
  cipher: {
    border: "border-amber-400/60",
    bg: "from-amber-500/20 via-slate-900/90 to-slate-900/95",
    badge: "bg-amber-500/25 text-amber-200 border-amber-400/50",
    iconColor: "text-amber-300",
    glow: "shadow-[0_0_28px_rgba(251,191,36,0.24)]",
  },
};

function CategoryIcon({ category, className }: { category: ClueCategory; className?: string }) {
  switch (category) {
    case "radar":
      return <Radar className={className} />;
    case "holiday":
      return <CalendarHeart className={className} />;
    case "chemistry":
      return <FlaskConical className={className} />;
    case "math":
      return <Calculator className={className} />;
    case "culture":
      return <Compass className={className} />;
    case "cipher":
      return <KeyRound className={className} />;
  }
}

export default function MysteryNumberStage({
  allStudents,
  eligibleStudents,
  isRunning,
  runSignal,
  soundOn,
  onRequestStart,
  onTickSound,
  onLockSound,
  onFinish,
}: MysteryNumberStageProps) {
  const [targetStudent, setTargetStudent] = useState<StageStudent | null>(null);
  const [targetNumber, setTargetNumber] = useState<number | null>(null);
  const [clues, setClues] = useState<MysteryClue[]>([]);
  const [revealedStep, setRevealedStep] = useState<number>(0); // 0..5
  const [isDecryptingFinal, setIsDecryptingFinal] = useState<boolean>(false);
  const [unlocked, setUnlocked] = useState<boolean>(false);
  const [rollingDisplay, setRollingDisplay] = useState<string>("??");
  const [autoPlay, setAutoPlay] = useState<boolean>(false);

  const lastRunSignalRef = useRef<number>(runSignal);
  const timersRef = useRef<number[]>([]);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
      window.clearInterval(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  // Map student.id -> 1-based STT in the full classroom roster
  const rollNumberById = useMemo(() => {
    const map = new Map<number, number>();
    allStudents.forEach((s, idx) => {
      map.set(s.id, idx + 1);
    });
    return map;
  }, [allStudents]);

  const totalCount = Math.max(1, allStudents.length);

  // Start a new mystery round whenever runSignal increments
  useEffect(() => {
    if (runSignal === lastRunSignalRef.current) return;
    lastRunSignalRef.current = runSignal;
    if (!isRunning || eligibleStudents.length === 0) return;

    clearAllTimers();
    const picked = eligibleStudents[Math.floor(Math.random() * eligibleStudents.length)];
    const roll = rollNumberById.get(picked.id) ?? 1;
    const generated = generateMysteryClues(roll, totalCount);

    setTargetStudent(picked);
    setTargetNumber(roll);
    setClues(generated.clues);
    setRevealedStep(1);
    setIsDecryptingFinal(false);
    setUnlocked(false);
    setRollingDisplay("??");

    if (soundOn) onLockSound(0);
  }, [
    runSignal,
    isRunning,
    eligibleStudents,
    rollNumberById,
    totalCount,
    soundOn,
    onLockSound,
    clearAllTimers,
  ]);

  const triggerFinalUnlock = useCallback(() => {
    if (!targetStudent || targetNumber === null || isDecryptingFinal || unlocked) return;
    setIsDecryptingFinal(true);
    setAutoPlay(false);

    let ticks = 0;
    const maxTicks = 18;
    const intervalId = window.setInterval(() => {
      ticks += 1;
      const randNum = 1 + Math.floor(Math.random() * totalCount);
      setRollingDisplay(String(randNum).padStart(2, "0"));
      if (soundOn) onTickSound(520 + ticks * 26);

      if (ticks >= maxTicks) {
        window.clearInterval(intervalId);
        setRollingDisplay(String(targetNumber).padStart(2, "0"));
        setIsDecryptingFinal(false);
        setUnlocked(true);
        if (soundOn) onLockSound(5);

        const finishTimer = window.setTimeout(() => {
          onFinish([targetStudent]);
        }, 700);
        timersRef.current.push(finishTimer);
      }
    }, 70);
    timersRef.current.push(intervalId);
  }, [
    targetStudent,
    targetNumber,
    isDecryptingFinal,
    unlocked,
    totalCount,
    soundOn,
    onTickSound,
    onLockSound,
    onFinish,
  ]);

  const handleNextStep = useCallback(() => {
    if (!targetStudent || isDecryptingFinal || unlocked) return;
    if (revealedStep < 4) {
      const next = revealedStep + 1;
      setRevealedStep(next);
      if (soundOn) onLockSound(next);
    } else if (revealedStep === 4) {
      // Reveal step 5 clue AND trigger final slot-machine unlock!
      setRevealedStep(5);
      if (soundOn) onLockSound(4);
      const t = window.setTimeout(() => {
        triggerFinalUnlock();
      }, 650);
      timersRef.current.push(t);
    }
  }, [targetStudent, isDecryptingFinal, unlocked, revealedStep, soundOn, onLockSound, triggerFinalUnlock]);

  const handleInstantReveal = useCallback(() => {
    if (!targetStudent || isDecryptingFinal || unlocked) return;
    setAutoPlay(false);
    setRevealedStep(5);
    triggerFinalUnlock();
  }, [targetStudent, isDecryptingFinal, unlocked, triggerFinalUnlock]);

  // Auto-play timer (3 seconds per step)
  useEffect(() => {
    if (!autoPlay || !isRunning || revealedStep === 0 || revealedStep >= 5 || isDecryptingFinal || unlocked) {
      return;
    }
    const id = window.setTimeout(() => {
      handleNextStep();
    }, 3000);
    return () => window.clearTimeout(id);
  }, [autoPlay, isRunning, revealedStep, isDecryptingFinal, unlocked, handleNextStep]);

  const visibleClues = useMemo(
    () => clues.slice(0, revealedStep).reverse(),
    [clues, revealedStep]
  );

  const progressPct = unlocked ? 100 : Math.min(95, revealedStep * 20);

  return (
    <div className="w-full max-w-3xl mx-auto flex flex-col gap-4">
      {/* Top Vault & Progress Banner */}
      <div className="relative rounded-3xl border border-indigo-400/30 bg-gradient-to-br from-slate-900/95 via-indigo-950/90 to-slate-950/95 p-4 sm:p-5 shadow-[0_0_40px_rgba(79,70,229,0.2)] overflow-hidden">
        <div className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-20 w-56 h-56 rounded-full bg-amber-500/10 blur-3xl" />

        <div className="relative flex flex-col sm:flex-row items-center justify-between gap-4">
          {/* Left: Vault Number Core */}
          <div className="flex items-center gap-4">
            <div
              className={`relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 flex flex-col items-center justify-center transition-all duration-300 ${
                unlocked
                  ? "border-amber-400 bg-gradient-to-br from-amber-400/25 to-orange-500/25 shadow-[0_0_32px_rgba(251,191,36,0.45)] scale-105"
                  : isDecryptingFinal
                    ? "border-cyan-400 bg-cyan-500/15 shadow-[0_0_24px_rgba(34,211,238,0.4)]"
                    : "border-indigo-400/40 bg-slate-900/80"
              }`}
            >
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                STT
              </span>
              <span
                className={`font-black font-mono text-3xl sm:text-4xl tracking-tight leading-none mt-0.5 ${
                  unlocked
                    ? "text-amber-300"
                    : isDecryptingFinal
                      ? "text-cyan-300"
                      : "text-indigo-200/80"
                }`}
              >
                {unlocked || isDecryptingFinal ? rollingDisplay : "??"}
              </span>
              <div className="mt-1">
                {unlocked ? (
                  <Unlock className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-indigo-300/70" />
                )}
              </div>
            </div>

            <div className="text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
                <Sparkles className="w-3 h-3" />
                <span>Giải Mã Số Bí Ẩn · 1 → {totalCount}</span>
              </div>
              <h3 className="text-lg sm:text-xl font-black text-white mt-1.5">
                {unlocked && targetStudent
                  ? `#${targetNumber} · ${targetStudent.full_name}`
                  : isDecryptingFinal
                    ? "Đang giải mã số thứ tự..."
                    : revealedStep === 0
                      ? "Sẵn sàng truy tìm số thứ tự?"
                      : `Manh mối ${revealedStep} / 5 đã được mở!`}
              </h3>
              <p className="text-xs text-slate-300/80 mt-0.5">
                {unlocked
                  ? "Mật mã đã mở hoàn toàn — xin mời lên bảng trả bài!"
                  : revealedStep === 0
                    ? "5 manh mối thú vị về ngày lễ, Hóa học, Toán học sẽ lần lượt hé lộ 1 bạn bất kỳ."
                    : "Cả lớp cùng đoán xem số thứ tự bí ẩn thuộc về ai nhé!"}
              </p>
            </div>
          </div>

          {/* Right: 5-Step Progress Dots */}
          <div className="flex flex-col items-center sm:items-end gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((step) => {
                const done = revealedStep >= step;
                const current = revealedStep === step && !unlocked;
                return (
                  <div
                    key={step}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black border transition-all ${
                      unlocked
                        ? "bg-amber-400 border-amber-300 text-slate-950 shadow-sm"
                        : current
                          ? "bg-cyan-400 border-cyan-200 text-slate-950 scale-110 shadow-[0_0_14px_rgba(34,211,238,0.5)]"
                          : done
                            ? "bg-indigo-500/50 border-indigo-300/60 text-white"
                            : "bg-slate-800/80 border-white/10 text-slate-500"
                    }`}
                  >
                    {step}
                  </div>
                );
              })}
            </div>
            <div className="w-44 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-500 rounded-full ${
                  unlocked
                    ? "bg-gradient-to-r from-amber-400 to-orange-500"
                    : "bg-gradient-to-r from-cyan-400 via-indigo-400 to-violet-400"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Main Clues Stage */}
      {revealedStep === 0 ? (
        <div className="rounded-3xl border border-dashed border-indigo-400/35 bg-slate-900/60 p-7 sm:p-10 text-center space-y-5">
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
              <Radar className="w-3.5 h-3.5" /> Radar khoanh vùng
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200">
              <CalendarHeart className="w-3.5 h-3.5" /> Ngày lễ &amp; Lịch sử
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200">
              <FlaskConical className="w-3.5 h-3.5" /> Hóa học THPT
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-500/15 border border-violet-400/30 text-violet-200">
              <Calculator className="w-3.5 h-3.5" /> Toán &amp; Nhị phân
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200">
              <KeyRound className="w-3.5 h-3.5" /> Chốt hạ STT
            </span>
          </div>

          <button
            type="button"
            onClick={onRequestStart}
            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-blue-500 to-indigo-500 hover:brightness-110 text-white font-extrabold text-sm sm:text-base shadow-[0_0_28px_rgba(56,189,248,0.35)] transition cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Bắt đầu Giải Mã (5 manh mối)</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Controls bar while round is active */}
          {!unlocked && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-900/75 border border-white/10 rounded-2xl px-4 py-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isDecryptingFinal}
                  onClick={handleNextStep}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-extrabold text-xs sm:text-sm transition cursor-pointer disabled:opacity-50 ${
                    revealedStep === 4
                      ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.4)] hover:brightness-110"
                      : "bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-sm hover:brightness-110"
                  }`}
                >
                  <span>
                    {revealedStep === 4
                      ? "Mở manh mối 5 & Giải mã STT!"
                      : `Mở manh mối ${revealedStep + 1} / 5`}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  disabled={isDecryptingFinal || revealedStep >= 5}
                  onClick={() => setAutoPlay((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-40 ${
                    autoPlay
                      ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                      : "bg-white/5 border-white/15 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  <Timer className="w-3.5 h-3.5" />
                  <span>{autoPlay ? "Đang tự lật (3s)..." : "Tự động lật"}</span>
                </button>
              </div>

              <button
                type="button"
                disabled={isDecryptingFinal}
                onClick={handleInstantReveal}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 text-xs font-semibold transition cursor-pointer disabled:opacity-40"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>Lật nhanh</span>
              </button>
            </div>
          )}

          {/* Clue Cards (Newest on top with spotlight) */}
          <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
            {visibleClues.map((clue, idx) => {
              const isLatest = idx === 0;
              const st = CATEGORY_STYLES[clue.category];
              return (
                <div
                  key={clue.step}
                  className={`rounded-2xl border bg-gradient-to-r transition-all ${st.bg} ${
                    isLatest
                      ? `${st.border} ${st.glow} p-4 sm:p-5`
                      : "border-white/10 opacity-80 p-3.5"
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${st.badge}`}
                    >
                      <CategoryIcon category={clue.category} className={`w-5 h-5 ${st.iconColor}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-white/90 bg-white/10 px-2 py-0.5 rounded-md">
                          Manh mối {clue.step}/5
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${st.badge}`}
                        >
                          {clue.badge}
                        </span>
                        {clue.highlight && (
                          <span className="ml-auto text-xs font-mono font-extrabold px-2.5 py-0.5 rounded-lg bg-slate-950/70 border border-white/15 text-amber-300">
                            {clue.highlight}
                          </span>
                        )}
                      </div>
                      <h4
                        className={`font-extrabold text-white mt-1.5 ${
                          isLatest ? "text-base sm:text-lg" : "text-sm"
                        }`}
                      >
                        {clue.title}
                      </h4>
                      <p
                        className={`text-slate-200/90 mt-1 leading-relaxed ${
                          isLatest ? "text-xs sm:text-sm" : "text-xs"
                        }`}
                      >
                        {clue.content}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

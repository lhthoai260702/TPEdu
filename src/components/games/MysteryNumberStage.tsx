"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Play,
  FastForward,
  Calculator,
  Trophy,
  KeyRound,
} from "lucide-react";
import {
  generateMysteryEquationRound,
  type MysteryEquationRound,
  type NumberFactCard,
} from "@/lib/mystery-number-clues";

interface StageStudent {
  id: number;
  student_code: string;
  full_name: string;
}

interface MysteryNumberStageProps {
  classroomName: string;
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

const SLIDE_DURATION_MS = 3000;

const ACCENT_MAP: Record<
  NumberFactCard["accent"],
  {
    ring: string;
    bg: string;
    numText: string;
    badge: string;
    bar: string;
  }
> = {
  cyan: {
    ring: "border-cyan-400/50 shadow-[0_0_45px_rgba(34,211,238,0.22)]",
    bg: "from-cyan-500/15 via-slate-900/95 to-indigo-950/95",
    numText: "from-cyan-200 via-sky-300 to-blue-400",
    badge: "bg-cyan-500/20 border-cyan-400/40 text-cyan-200",
    bar: "from-cyan-400 to-blue-500",
  },
  violet: {
    ring: "border-violet-400/50 shadow-[0_0_45px_rgba(167,139,250,0.22)]",
    bg: "from-violet-500/15 via-slate-900/95 to-indigo-950/95",
    numText: "from-violet-200 via-purple-300 to-fuchsia-400",
    badge: "bg-violet-500/20 border-violet-400/40 text-violet-200",
    bar: "from-violet-400 to-fuchsia-500",
  },
  rose: {
    ring: "border-rose-400/50 shadow-[0_0_45px_rgba(251,113,133,0.22)]",
    bg: "from-rose-500/15 via-slate-900/95 to-indigo-950/95",
    numText: "from-rose-200 via-pink-300 to-orange-300",
    badge: "bg-rose-500/20 border-rose-400/40 text-rose-200",
    bar: "from-rose-400 to-orange-400",
  },
  emerald: {
    ring: "border-emerald-400/50 shadow-[0_0_45px_rgba(52,211,153,0.22)]",
    bg: "from-emerald-500/15 via-slate-900/95 to-indigo-950/95",
    numText: "from-emerald-200 via-teal-300 to-cyan-300",
    badge: "bg-emerald-500/20 border-emerald-400/40 text-emerald-200",
    bar: "from-emerald-400 to-teal-400",
  },
  amber: {
    ring: "border-amber-400/60 shadow-[0_0_45px_rgba(251,191,36,0.25)]",
    bg: "from-amber-500/15 via-slate-900/95 to-indigo-950/95",
    numText: "from-amber-200 via-yellow-300 to-orange-400",
    badge: "bg-amber-500/20 border-amber-400/40 text-amber-200",
    bar: "from-amber-400 to-orange-500",
  },
};

export default function MysteryNumberStage({
  classroomName,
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
  const [round, setRound] = useState<MysteryEquationRound | null>(null);
  const [winner, setWinner] = useState<StageStudent | null>(null);
  // slide: 0 = idle, 1 = number 1, 2 = number 2, 3 = number 3, 4 = formula, 5 = final STT reveal
  const [slide, setSlide] = useState<number>(0);
  const [countdownPct, setCountdownPct] = useState<number>(100);

  const lastRunSignalRef = useRef<number>(runSignal);
  const timersRef = useRef<number[]>([]);
  const finishedRef = useRef<boolean>(false);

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

  const rollNumberById = useMemo(() => {
    const map = new Map<number, number>();
    allStudents.forEach((s, idx) => map.set(s.id, idx + 1));
    return map;
  }, [allStudents]);

  const totalCount = Math.max(1, allStudents.length);

  const finishRound = useCallback(
    (picked: StageStudent) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      clearAllTimers();
      setSlide(5);
      setCountdownPct(0);
      if (soundOn) onLockSound(5);

      const t = window.setTimeout(() => {
        onFinish([picked]);
      }, 950);
      timersRef.current.push(t);
    },
    [clearAllTimers, soundOn, onLockSound, onFinish]
  );

  // Start automatic 5-slide show when runSignal increments
  useEffect(() => {
    if (runSignal === lastRunSignalRef.current) return;
    lastRunSignalRef.current = runSignal;
    if (!isRunning || eligibleStudents.length === 0) return;

    clearAllTimers();
    finishedRef.current = false;

    const picked = eligibleStudents[Math.floor(Math.random() * eligibleStudents.length)];
    const roll = rollNumberById.get(picked.id) ?? 1;
    const eqRound = generateMysteryEquationRound(roll, classroomName, totalCount);

    setWinner(picked);
    setRound(eqRound);
    setSlide(1);
    setCountdownPct(100);
    if (soundOn) onLockSound(0);

    // Schedule slides 2, 3, 4, 5 automatically every 3 seconds
    const t2 = window.setTimeout(() => {
      setSlide(2);
      if (soundOn) onLockSound(1);
    }, SLIDE_DURATION_MS);

    const t3 = window.setTimeout(() => {
      setSlide(3);
      if (soundOn) onLockSound(2);
    }, SLIDE_DURATION_MS * 2);

    const t4 = window.setTimeout(() => {
      setSlide(4);
      if (soundOn) onTickSound(780);
    }, SLIDE_DURATION_MS * 3);

    const t5 = window.setTimeout(() => {
      finishRound(picked);
    }, SLIDE_DURATION_MS * 4);

    timersRef.current.push(t2, t3, t4, t5);
  }, [
    runSignal,
    isRunning,
    eligibleStudents,
    rollNumberById,
    classroomName,
    totalCount,
    soundOn,
    onLockSound,
    onTickSound,
    clearAllTimers,
    finishRound,
  ]);

  // Smooth countdown progress bar for slides 1..4
  useEffect(() => {
    if (slide < 1 || slide > 4) {
      setCountdownPct(0);
      return;
    }
    const start = performance.now();
    setCountdownPct(100);
    const id = window.setInterval(() => {
      const elapsed = performance.now() - start;
      const remain = Math.max(0, 100 - (elapsed / SLIDE_DURATION_MS) * 100);
      setCountdownPct(remain);
      if (remain <= 0) window.clearInterval(id);
    }, 40);
    return () => window.clearInterval(id);
  }, [slide]);

  const currentFact =
    round && slide >= 1 && slide <= 3 ? round.cards[slide - 1] : null;
  const activeAccent = currentFact ? ACCENT_MAP[currentFact.accent] : ACCENT_MAP.amber;

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col gap-4">
      {/* Top Bar: Collected 3 Numbers + 5-Step Dots */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-white/10 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            3 con số:
          </span>
          {[0, 1, 2].map((idx) => {
            const unlockedChip = round && slide >= idx + 1;
            const val = unlockedChip ? round.cards[idx].value : "?";
            const isCurrent = slide === idx + 1;
            return (
              <div
                key={idx}
                className={`min-w-[44px] h-9 px-2.5 rounded-xl border font-mono font-black text-base flex items-center justify-center transition-all ${
                  isCurrent
                    ? "bg-amber-400 border-amber-200 text-slate-950 scale-110 shadow-[0_0_16px_rgba(251,191,36,0.45)]"
                    : unlockedChip
                      ? "bg-indigo-500/30 border-indigo-400/50 text-white"
                      : "bg-slate-800/70 border-white/10 text-slate-500"
                }`}
              >
                {val}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {[1, 2, 3, 4, 5].map((s) => (
            <div
              key={s}
              className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center border transition-all ${
                slide === 5
                  ? "bg-amber-400 border-amber-300 text-slate-950"
                  : slide === s
                    ? "bg-cyan-400 border-cyan-200 text-slate-950 scale-110"
                    : slide > s
                      ? "bg-indigo-500/40 border-indigo-400/50 text-white"
                      : "bg-slate-800/80 border-white/10 text-slate-500"
              }`}
            >
              {s}
            </div>
          ))}
        </div>
      </div>

      {/* Main Center Stage Card */}
      {slide === 0 ? (
        <div className="rounded-3xl border border-indigo-400/30 bg-gradient-to-br from-slate-900/95 via-indigo-950/90 to-slate-950/95 p-8 sm:p-10 text-center space-y-5 shadow-[0_0_40px_rgba(79,70,229,0.2)]">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-500 text-slate-950 flex items-center justify-center mx-auto shadow-lg shadow-cyan-500/25">
            <KeyRound className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
              <Sparkles className="w-3.5 h-3.5" />
              <span>5 bảng tự động · 3 giây / bảng</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white">
              Giải Mã Số Thứ Tự (1 → {totalCount})
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
              Lần lượt hiện <strong className="text-cyan-300">3 con số thú vị</strong> → gộp lại
              thành <strong className="text-amber-300">phép tính (+ − × ÷)</strong> → chốt hạ{" "}
              <strong className="text-emerald-300">STT học sinh</strong> lên trả bài!
            </p>
          </div>

          <button
            type="button"
            onClick={onRequestStart}
            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 font-black text-sm sm:text-base shadow-[0_0_28px_rgba(251,191,36,0.35)] transition cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Bắt đầu ngay!</span>
          </button>
        </div>
      ) : slide >= 1 && slide <= 3 && currentFact ? (
        /* SLIDES 1, 2, 3: Big Number on Top + Short Fun Fact */
        <div
          key={`slide-${slide}`}
          className={`relative rounded-3xl border-2 bg-gradient-to-br p-8 sm:p-10 text-center space-y-5 overflow-hidden transition-all ${activeAccent.ring} ${activeAccent.bg}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-white/10 text-white/90">
              Bảng {slide} / 5
            </span>
            <span
              className={`text-xs font-bold px-3 py-1 rounded-full border ${activeAccent.badge}`}
            >
              {currentFact.tag}
            </span>
          </div>

          {/* Giant Number on Top */}
          <div className="py-2">
            <div
              className={`font-black font-mono text-7xl sm:text-8xl leading-none bg-gradient-to-b bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(255,255,255,0.18)] ${activeAccent.numText}`}
            >
              {currentFact.value}
            </div>
          </div>

          {/* Punchy Caption */}
          <p className="text-lg sm:text-2xl font-extrabold text-white leading-snug max-w-lg mx-auto">
            {currentFact.label}
          </p>

          {/* 3-second countdown bar */}
          <div className="pt-2 space-y-2">
            <div className="w-full h-2 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className={`h-full bg-gradient-to-r ${activeAccent.bar} transition-all duration-75`}
                style={{ width: `${countdownPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Tự chuyển sau 3 giây...</span>
              {winner && (
                <button
                  type="button"
                  onClick={() => finishRound(winner)}
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-amber-300 font-semibold cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>Xem kết quả ngay</span>
                </button>
              )}
            </div>
          </div>
        </div>
      ) : slide === 4 && round ? (
        /* SLIDE 4: Combine all 3 numbers with random + - x ÷ */
        <div
          key="slide-4"
          className="relative rounded-3xl border-2 border-amber-400/70 bg-gradient-to-br from-amber-500/20 via-indigo-950/95 to-slate-950/95 p-8 sm:p-10 text-center space-y-5 shadow-[0_0_50px_rgba(251,191,36,0.28)] overflow-hidden"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200">
              Bảng 4 / 5 · Gộp 3 con số!
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300">
              <Calculator className="w-4 h-4" />
              <span>Tính nhanh nào!</span>
            </span>
          </div>

          <div className="py-4 px-4 rounded-2xl bg-slate-950/70 border border-amber-400/30">
            <div className="font-mono font-black text-4xl sm:text-6xl text-amber-300 tracking-wide">
              {round.formulaDisplay} = <span className="text-cyan-300">?</span>
            </div>
          </div>

          <p className="text-sm sm:text-base font-bold text-slate-200">
            Cả lớp nhẩm nhanh xem ai sắp lên bảng trả bài đây?!
          </p>

          <div className="pt-2 space-y-2">
            <div className="w-full h-2 rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-75"
                style={{ width: `${countdownPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-amber-200/80">
              <span>Chuẩn bị công bố kết quả...</span>
              {winner && (
                <button
                  type="button"
                  onClick={() => finishRound(winner)}
                  className="inline-flex items-center gap-1 text-amber-200 hover:text-white font-semibold cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>Mở ngay</span>
                </button>
              )}
            </div>
          </div>
        </div>
      ) : round && winner ? (
        /* SLIDE 5: Final STT & Student Reveal */
        <div
          key="slide-5"
          className="relative rounded-3xl border-2 border-emerald-400/70 bg-gradient-to-br from-emerald-500/20 via-indigo-950/95 to-slate-950/95 p-8 sm:p-10 text-center space-y-4 shadow-[0_0_55px_rgba(52,211,153,0.3)]"
        >
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-400/40 text-emerald-200">
            <Trophy className="w-3.5 h-3.5" />
            <span>Bảng 5 / 5 · Kết quả chính thức!</span>
          </div>

          <div className="font-mono text-lg sm:text-xl font-bold text-amber-300">
            {round.formulaSolved}
          </div>

          <div className="inline-flex flex-col items-center justify-center px-8 py-4 rounded-3xl bg-gradient-to-br from-amber-400/25 to-orange-500/25 border-2 border-amber-400 shadow-[0_0_32px_rgba(251,191,36,0.4)]">
            <span className="text-xs font-extrabold uppercase tracking-widest text-amber-200">
              Số thứ tự
            </span>
            <span className="font-mono font-black text-6xl sm:text-7xl text-amber-300 leading-none mt-1">
              #{round.targetNumber}
            </span>
          </div>

          <div className="text-2xl sm:text-3xl font-black text-white pt-1">
            {winner.full_name}
          </div>

          {!isRunning && eligibleStudents.length > 0 && (
            <div className="pt-3">
              <button
                type="button"
                onClick={onRequestStart}
                className="inline-flex items-center gap-2 px-7 py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 font-black text-sm sm:text-base shadow-[0_0_24px_rgba(251,191,36,0.35)] transition cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Chơi lượt tiếp!</span>
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

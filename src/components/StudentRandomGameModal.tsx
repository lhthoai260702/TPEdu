"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Volume2,
  VolumeX,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
  Maximize2,
  Minimize2,
  Dices,
  Minus,
  Plus,
  CheckCircle2,
  History,
  Flag,
  CircleDot,
  KeyRound,
} from "lucide-react";
import DuckRaceStage from "@/components/games/DuckRaceStage";
import MarbleRaceStage from "@/components/games/MarbleRaceStage";
import MysteryNumberStage from "@/components/games/MysteryNumberStage";

export interface GameStudent {
  id: number;
  student_code: string;
  full_name: string;
}

interface StudentRandomGameModalProps {
  classroomName: string;
  students: GameStudent[];
  onClose: () => void;
}

type GameMode = "duck_race" | "marble_race" | "mystery_number";

// Lightweight Web Audio API sound effects (no external files needed)
function createSoundEngine() {
  let ctx: AudioContext | null = null;

  function getCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
      }
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  return {
    tick(pitch = 680) {
      const c = getCtx();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, now + 0.035);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    },
    lockIn(stepIndex = 0) {
      const c = getCtx();
      if (!c) return;
      const now = c.currentTime;
      const baseFreq = 523.25 * Math.pow(1.06, stepIndex % 8);
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.setValueAtTime(baseFreq * 1.25, now + 0.08);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    },
    fanfare() {
      const c = getCtx();
      if (!c) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const now = c.currentTime + i * 0.09;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(now);
        osc.stop(now + 0.45);
      });
    },
    close() {
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
  vRot: number;
  life: number;
}

export default function StudentRandomGameModal({
  classroomName,
  students,
  onClose,
}: StudentRandomGameModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement>(null);
  const soundRef = useRef<ReturnType<typeof createSoundEngine> | null>(null);
  const confettiRafRef = useRef<number | null>(null);

  const [mode, setMode] = useState<GameMode>("duck_race");
  const [pickCount, setPickCount] = useState<number>(1);
  const [noRepeat, setNoRepeat] = useState<boolean>(true);
  const [soundOn, setSoundOn] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // History of students already called in this session
  const [calledIds, setCalledIds] = useState<number[]>([]);

  // Current round state
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [roundWinners, setRoundWinners] = useState<GameStudent[]>([]);
  const [showSummaryModal, setShowSummaryModal] = useState<boolean>(false);
  const [raceRunSignal, setRaceRunSignal] = useState<number>(0);

  const eligibleStudents = useMemo(() => {
    if (!noRepeat) return students;
    const set = new Set(calledIds);
    return students.filter((s) => !set.has(s.id));
  }, [students, calledIds, noRepeat]);

  const maxPick = Math.max(1, eligibleStudents.length);
  const effectivePickCount = Math.min(Math.max(1, pickCount), maxPick);

  useEffect(() => {
    soundRef.current = createSoundEngine();
    return () => {
      if (confettiRafRef.current) cancelAnimationFrame(confettiRafRef.current);
      soundRef.current?.close();
    };
  }, []);

  useEffect(() => {
    function onFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Keep pickCount clamped when eligibleStudents shrinks
  useEffect(() => {
    if (eligibleStudents.length > 0 && pickCount > eligibleStudents.length) {
      setPickCount(eligibleStudents.length);
    }
  }, [eligibleStudents.length, pickCount]);

  // Confetti burst helper
  const launchConfetti = useCallback(() => {
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (confettiRafRef.current) cancelAnimationFrame(confettiRafRef.current);

    const particles: ConfettiParticle[] = [];
    const colors = [
      "#fbbf24",
      "#34d399",
      "#60a5fa",
      "#f472b6",
      "#a78bfa",
      "#fb7185",
      "#38bdf8",
    ];
    for (let i = 0; i < 110; i++) {
      const fromLeft = i % 2 === 0;
      particles.push({
        x: fromLeft ? rect.width * 0.15 : rect.width * 0.85,
        y: rect.height * 0.55,
        vx: (fromLeft ? 1 : -1) * (3 + Math.random() * 8) + (Math.random() - 0.5) * 4,
        vy: -(7 + Math.random() * 10),
        size: 6 + Math.random() * 6,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        life: 1,
      });
    }

    function step() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = 0;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.vx *= 0.99;
        p.rot += p.vRot;
        p.life -= 0.0085;
        if (p.life > 0 && p.y < canvas.height + 30) {
          alive++;
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          ctx.restore();
        }
      }
      if (alive > 0) {
        confettiRafRef.current = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        confettiRafRef.current = null;
      }
    }
    confettiRafRef.current = requestAnimationFrame(step);
  }, []);

  const handleRaceFinish = useCallback(
    (winners: GameStudent[]) => {
      setRoundWinners(winners);
      setCalledIds((prev) => {
        const next = [...prev];
        for (const w of winners) {
          if (!next.includes(w.id)) next.push(w.id);
        }
        return next;
      });
      setIsRunning(false);
      if (soundOn) soundRef.current?.fanfare();
      launchConfetti();
      setShowSummaryModal(true);
    },
    [soundOn, launchConfetti]
  );

  const handleTickSound = useCallback((pitch?: number) => {
    soundRef.current?.tick(pitch);
  }, []);

  const handleLockSound = useCallback((idx: number) => {
    soundRef.current?.lockIn(idx);
  }, []);

  function handleStartGame() {
    if (isRunning || eligibleStudents.length === 0) return;
    setRoundWinners([]);
    setShowSummaryModal(false);
    setIsRunning(true);
    setRaceRunSignal((s) => s + 1);
  }

  function handleResetPool() {
    if (isRunning) return;
    setCalledIds([]);
    setRoundWinners([]);
    setShowSummaryModal(false);
  }

  async function toggleFullscreen() {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen errors on unsupported browsers
    }
  }

  const calledStudents = useMemo(() => {
    const map = new Map(students.map((s) => [s.id, s]));
    return calledIds.map((id) => map.get(id)).filter((s): s is GameStudent => Boolean(s));
  }, [students, calledIds]);

  const studentRollById = useMemo(() => {
    const map = new Map<number, number>();
    students.forEach((s, idx) => map.set(s.id, idx + 1));
    return map;
  }, [students]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden"
    >
      {/* Confetti overlay */}
      <canvas
        ref={confettiCanvasRef}
        className="pointer-events-none fixed inset-0 w-full h-full z-50"
      />

      <div
        className={`relative w-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl border border-indigo-500/30 shadow-2xl flex flex-col overflow-hidden ${
          isFullscreen ? "h-full max-w-none rounded-none" : "max-w-6xl max-h-[94vh]"
        }`}
      >
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-white/10 bg-white/5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/20">
              <Dices className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-extrabold text-base sm:text-lg tracking-tight text-white">
                  Gọi Tên Trả Bài
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/30 border border-indigo-400/30 text-indigo-200">
                  {classroomName}
                </span>
              </div>
              <p className="text-xs text-slate-300/80">
                Còn <strong className="text-amber-300">{eligibleStudents.length}</strong> /{" "}
                {students.length} học sinh sẵn sàng
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Game Mode Switcher */}
            <div className="flex bg-slate-900/80 p-1 rounded-xl border border-white/10 gap-0.5">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  setMode("duck_race");
                  setShowSummaryModal(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                  mode === "duck_race"
                    ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Đua vịt</span>
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  setMode("marble_race");
                  setShowSummaryModal(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                  mode === "marble_race"
                    ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <CircleDot className="w-3.5 h-3.5" />
                <span>Đua bi</span>
              </button>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  setMode("mystery_number");
                  setShowSummaryModal(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                  mode === "mystery_number"
                    ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Giải mã số</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition cursor-pointer"
              title={soundOn ? "Tắt âm thanh" : "Bật âm thanh"}
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="hidden sm:inline-flex p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition cursor-pointer"
              title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình (trình chiếu)"}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-500/80 text-slate-200 hover:text-white transition cursor-pointer"
              title="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Body */}
        <div className="flex-1 grid lg:grid-cols-12 min-h-0 overflow-hidden">
          {/* LEFT / CENTER STAGE */}
          <div className="lg:col-span-8 flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-y-auto">
            {students.length === 0 ? (
              <div className="text-center space-y-3 py-12">
                <Users className="w-12 h-12 text-slate-500 mx-auto" />
                <p className="text-slate-300 font-semibold">
                  Lớp học chưa có học sinh nào để gọi tên.
                </p>
              </div>
            ) : eligibleStudents.length === 0 ? (
              <div className="text-center space-y-4 py-12 max-w-md">
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-white">
                  Tất cả học sinh đều đã được gọi!
                </h3>
                <p className="text-sm text-slate-300">
                  Cả {students.length} bạn trong lớp đều đã lên trả bài trong phiên này. Nhấn đặt
                  lại để bắt đầu vòng mới.
                </p>
                <button
                  type="button"
                  onClick={handleResetPool}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Đặt lại danh sách lớp</span>
                </button>
              </div>
            ) : mode === "duck_race" ? (
              <DuckRaceStage
                students={eligibleStudents}
                pickCount={effectivePickCount}
                isRunning={isRunning}
                runSignal={raceRunSignal}
                soundOn={soundOn}
                onRequestStart={handleStartGame}
                onTickSound={handleTickSound}
                onLockSound={handleLockSound}
                onFinish={handleRaceFinish}
              />
            ) : mode === "marble_race" ? (
              <MarbleRaceStage
                students={eligibleStudents}
                pickCount={effectivePickCount}
                isRunning={isRunning}
                runSignal={raceRunSignal}
                soundOn={soundOn}
                onRequestStart={handleStartGame}
                onTickSound={handleTickSound}
                onLockSound={handleLockSound}
                onFinish={handleRaceFinish}
              />
            ) : (
              <MysteryNumberStage
                classroomName={classroomName}
                allStudents={students}
                eligibleStudents={eligibleStudents}
                isRunning={isRunning}
                runSignal={raceRunSignal}
                soundOn={soundOn}
                onRequestStart={handleStartGame}
                onTickSound={handleTickSound}
                onLockSound={handleLockSound}
                onFinish={handleRaceFinish}
              />
            )}

            {/* Celebratory Result Overlay inside stage */}
            {showSummaryModal && roundWinners.length > 0 && (
              <div className="absolute inset-0 z-30 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="bg-gradient-to-b from-indigo-900 to-slate-900 border-2 border-amber-400/70 rounded-3xl p-6 sm:p-8 max-w-lg w-full text-center shadow-[0_0_60px_rgba(251,191,36,0.3)] space-y-5">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300 to-orange-500 text-slate-950 flex items-center justify-center mx-auto shadow-lg">
                    <Trophy className="w-9 h-9" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                      Xin mời lên trả bài
                    </div>
                    <h3 className="text-xl sm:text-2xl font-black text-white mt-1">
                      {roundWinners.length === 1
                        ? "Chúc mừng bạn được chọn!"
                        : `Danh sách ${roundWinners.length} học sinh được chọn!`}
                    </h3>
                  </div>

                  <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                    {roundWinners.map((w, idx) => (
                      <div
                        key={`${w.id}-${idx}`}
                        className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/10 border border-amber-400/40 text-left"
                      >
                        <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 font-black text-sm flex items-center justify-center shrink-0">
                          {mode === "mystery_number"
                            ? `#${studentRollById.get(w.id) ?? idx + 1}`
                            : idx + 1}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-extrabold text-base sm:text-lg text-white truncate">
                            {w.full_name}
                          </div>
                          <div className="text-xs text-amber-200/80 font-mono">
                            {mode === "mystery_number" && (
                              <span className="mr-2">STT #{studentRollById.get(w.id) ?? "?"}</span>
                            )}
                            {w.student_code && <span>Mã HS: {w.student_code}</span>}
                          </div>
                        </div>
                        <Sparkles className="w-5 h-5 text-amber-300 shrink-0" />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowSummaryModal(false)}
                      className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold transition cursor-pointer"
                    >
                      Đóng bảng kết quả
                    </button>
                    {eligibleStudents.length > 0 && (
                      <button
                        type="button"
                        onClick={handleStartGame}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold transition cursor-pointer"
                      >
                        <Dices className="w-4 h-4" />
                        <span>Chơi lượt tiếp</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT SIDEBAR: Game Options + Current Winners + Session History */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-white/10 bg-slate-950/50 p-5 flex flex-col gap-5 overflow-y-auto">
            {/* Pick Count Selector */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
              {mode === "mystery_number" ? (
                <div className="space-y-1">
                  <div className="text-xs font-bold uppercase tracking-wider text-cyan-200 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Chế độ Giải mã STT</span>
                  </div>
                  <p className="text-xs text-slate-300/85 leading-relaxed">
                    Tự động chạy <strong className="text-amber-300">5 bảng (3 giây/bảng)</strong>:
                    3 con số thú vị → gộp phép tính (+ − × ÷) → chốt đúng{" "}
                    <strong className="text-white">STT</strong> (1 → {students.length}).
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-indigo-200">
                      Số học sinh được chọn
                    </label>
                    <span className="text-xs text-slate-400">Tối đa {maxPick}</span>
                  </div>

                  {/* Quick preset pills */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5].map((num) => {
                      const disabled = isRunning || num > eligibleStudents.length;
                      const active = effectivePickCount === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          disabled={disabled}
                          onClick={() => setPickCount(num)}
                          className={`py-2 rounded-xl text-sm font-extrabold transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                            active
                              ? "bg-amber-400 text-slate-950 shadow"
                              : "bg-white/10 text-white hover:bg-white/20"
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>

                  {/* Fine-tune stepper */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isRunning || effectivePickCount <= 1}
                      onClick={() => setPickCount((c) => Math.max(1, c - 1))}
                      className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center transition cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={maxPick}
                      disabled={isRunning}
                      value={effectivePickCount}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val)) {
                          setPickCount(Math.min(maxPick, Math.max(1, val)));
                        }
                      }}
                      className="flex-1 h-10 bg-slate-900 border border-white/15 rounded-xl text-center font-extrabold text-base text-amber-300 outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      disabled={isRunning || effectivePickCount >= maxPick}
                      onClick={() => setPickCount((c) => Math.min(maxPick, c + 1))}
                      className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}

              {/* No-repeat toggle */}
              <label className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 cursor-pointer select-none">
                <span className="text-xs text-slate-200">
                  Không gọi trùng học sinh đã gọi
                </span>
                <input
                  type="checkbox"
                  checked={noRepeat}
                  disabled={isRunning}
                  onChange={(e) => setNoRepeat(e.target.checked)}
                  className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
                />
              </label>
            </div>

            {/* Current Round Winners */}
            {roundWinners.length > 0 && (
              <div className="bg-amber-400/10 border border-amber-400/30 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5" />
                    Vừa được gọi ({roundWinners.length})
                  </span>
                </div>
                <div className="space-y-1.5">
                  {roundWinners.map((w, i) => (
                    <div
                      key={`${w.id}-${i}`}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900/70 text-sm"
                    >
                      <span className="w-5 h-5 rounded-md bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center shrink-0">
                        {i + 1}
                      </span>
                      <span className="font-bold text-white truncate">{w.full_name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Session History */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex-1 flex flex-col min-h-[140px]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  Đã gọi trong phiên ({calledStudents.length})
                </span>
                {calledStudents.length > 0 && (
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={handleResetPool}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200 disabled:opacity-40 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Đặt lại</span>
                  </button>
                )}
              </div>

              {calledStudents.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-500 text-center py-4">
                  Chưa có học sinh nào được gọi trong phiên này.
                </div>
              ) : (
                <div className="space-y-1.5 overflow-y-auto max-h-48 pr-1">
                  {calledStudents.map((st, idx) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/5 text-xs"
                    >
                      <span className="text-slate-200 truncate">
                        <span className="text-slate-500 mr-1.5">{idx + 1}.</span>
                        {st.full_name}
                      </span>
                      {st.student_code && (
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {st.student_code}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Flag, Trophy } from "lucide-react";
import type { GameStudent } from "@/components/StudentRandomGameModal";

interface DuckRaceStageProps {
  students: GameStudent[];
  pickCount: number;
  isRunning: boolean;
  runSignal: number;
  soundOn: boolean;
  onRequestStart: () => void;
  onTickSound: (pitch?: number) => void;
  onLockSound: (idx: number) => void;
  onFinish: (winners: GameStudent[]) => void;
}

interface DuckEntity {
  student: GameStudent;
  color: string;
  accent: string;
  x: number; // 0 .. 1 (0 = start, 1 = finish)
  speed: number;
  targetSpeed: number;
  nextChangeAt: number;
  bobPhase: number;
  boostUntil: number;
  finishedOrder: number | null; // 1-based rank when finished
}

const DUCK_PALETTE: Array<[string, string]> = [
  ["#facc15", "#f59e0b"], // classic yellow
  ["#fb923c", "#ea580c"], // orange
  ["#38bdf8", "#0284c7"], // sky
  ["#f472b6", "#db2777"], // pink
  ["#4ade80", "#16a34a"], // green
  ["#c084fc", "#9333ea"], // purple
  ["#2dd4bf", "#0d9488"], // teal
  ["#fb7185", "#e11d48"], // rose
  ["#a3e635", "#65a30d"], // lime
  ["#818cf8", "#4f46e5"], // indigo
];

function shortLabel(name: string, maxLen = 14): string {
  const clean = name.trim();
  if (clean.length <= maxLen) return clean;
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    const lastTwo = parts.slice(-2).join(" ");
    if (lastTwo.length <= maxLen) return lastTwo;
    return parts[parts.length - 1].slice(0, maxLen);
  }
  return clean.slice(0, maxLen - 1) + "…";
}

function drawDuck(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  bodyColor: string,
  wingColor: string,
  boosting: boolean,
  bob: number
) {
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);

  // Water ripple / wake behind duck
  ctx.strokeStyle = boosting ? "rgba(254, 240, 138, 0.85)" : "rgba(255, 255, 255, 0.5)";
  ctx.lineWidth = boosting ? 2.5 : 1.8;
  ctx.beginPath();
  ctx.moveTo(-18, 6);
  ctx.quadraticCurveTo(-28, 3, -36 - (boosting ? 10 : 0), 7);
  ctx.stroke();

  if (boosting) {
    ctx.strokeStyle = "rgba(251, 191, 36, 0.7)";
    ctx.beginPath();
    ctx.moveTo(-16, 1);
    ctx.lineTo(-32, 1);
    ctx.stroke();
  }

  // Tail
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-21, -6);
  ctx.lineTo(-10, -5);
  ctx.closePath();
  ctx.fill();

  // Body
  ctx.beginPath();
  ctx.ellipse(0, 3, 15, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = bodyColor;
  ctx.fill();
  ctx.strokeStyle = "rgba(15, 23, 42, 0.35)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Wing
  ctx.beginPath();
  ctx.ellipse(-2, 4, 8, 5, -0.15, 0, Math.PI * 2);
  ctx.fillStyle = wingColor;
  ctx.fill();

  // Head
  ctx.beginPath();
  ctx.arc(10, -7, 8, 0, Math.PI * 2);
  ctx.fillStyle = bodyColor;
  ctx.fill();
  ctx.strokeStyle = "rgba(15, 23, 42, 0.35)";
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Beak
  ctx.beginPath();
  ctx.moveTo(16, -8);
  ctx.lineTo(24, -5.5);
  ctx.lineTo(16, -3.5);
  ctx.closePath();
  ctx.fillStyle = "#f97316";
  ctx.fill();

  // Eye
  ctx.beginPath();
  ctx.arc(12.5, -9, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(13, -9.6, 0.6, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.restore();
}

export default function DuckRaceStage({
  students,
  pickCount,
  isRunning,
  runSignal,
  soundOn,
  onRequestStart,
  onTickSound,
  onLockSound,
  onFinish,
}: DuckRaceStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const soundOnRef = useRef(soundOn);
  const onTickRef = useRef(onTickSound);
  const onLockRef = useRef(onLockSound);
  const onFinishRef = useRef(onFinish);
  const lastRunSignalRef = useRef<number>(runSignal);

  const [leaders, setLeaders] = useState<string[]>([]);
  const [finishedCount, setFinishedCount] = useState<number>(0);

  useEffect(() => {
    soundOnRef.current = soundOn;
    onTickRef.current = onTickSound;
    onLockRef.current = onLockSound;
    onFinishRef.current = onFinish;
  }, [soundOn, onTickSound, onLockSound, onFinish]);

  // Draw static preview river whenever idle and students change
  useEffect(() => {
    if (isRunning) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const W = 760;
    const H = 430;
    if (canvas.width !== W * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const previewDucks: DuckEntity[] = students.map((st, i) => ({
      student: st,
      color: DUCK_PALETTE[i % DUCK_PALETTE.length][0],
      accent: DUCK_PALETTE[i % DUCK_PALETTE.length][1],
      x: 0.04,
      speed: 0,
      targetSpeed: 0,
      nextChangeAt: 0,
      bobPhase: i * 0.7,
      boostUntil: 0,
      finishedOrder: null,
    }));

    drawScene(ctx, dpr, W, H, previewDucks, 0);
  }, [students, isRunning]);

  // Start animated race whenever runSignal increments
  useEffect(() => {
    if (runSignal === 0 || runSignal === lastRunSignalRef.current) return;
    lastRunSignalRef.current = runSignal;
    if (students.length === 0) return;

    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const targetWinners = Math.min(Math.max(1, pickCount), students.length);
    const now0 = performance.now();

    const ducks: DuckEntity[] = students.map((st, i) => ({
      student: st,
      color: DUCK_PALETTE[i % DUCK_PALETTE.length][0],
      accent: DUCK_PALETTE[i % DUCK_PALETTE.length][1],
      x: 0.04,
      speed: 0.09 + Math.random() * 0.05,
      targetSpeed: 0.09 + Math.random() * 0.06,
      nextChangeAt: now0 + 400 + Math.random() * 700,
      bobPhase: Math.random() * Math.PI * 2,
      boostUntil: 0,
      finishedOrder: null,
    }));

    const winners: GameStudent[] = [];
    setFinishedCount(0);
    setLeaders([]);

    let lastTime = now0;
    let lastLeaderId: number | null = null;
    let lastUiUpdate = now0;

    function frame(now: number) {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Update ducks
      for (const d of ducks) {
        if (d.finishedOrder !== null) {
          // Gently glide past finish line
          d.x = Math.min(1.06, d.x + dt * 0.04);
          continue;
        }

        if (now >= d.nextChangeAt) {
          const roll = Math.random();
          if (roll < 0.22) {
            // Sudden turbo boost!
            d.targetSpeed = 0.21 + Math.random() * 0.08;
            d.boostUntil = now + 750;
          } else if (roll < 0.42) {
            // Hit a wave slowdown
            d.targetSpeed = 0.05 + Math.random() * 0.04;
          } else {
            d.targetSpeed = 0.1 + Math.random() * 0.08;
          }
          d.nextChangeAt = now + 450 + Math.random() * 850;
        }

        // Smooth velocity transition
        d.speed += (d.targetSpeed - d.speed) * Math.min(1, dt * 4.5);
        d.x += d.speed * dt;

        if (d.x >= 1) {
          d.x = 1;
          winners.push(d.student);
          d.finishedOrder = winners.length;
          setFinishedCount(winners.length);
          if (soundOnRef.current && winners.length < targetWinners) {
            onLockRef.current(winners.length - 1);
          }
        }
      }

      // Track leader changes for sound + UI banner
      const sorted = [...ducks].sort((a, b) => {
        if (a.finishedOrder !== null && b.finishedOrder !== null) {
          return a.finishedOrder - b.finishedOrder;
        }
        if (a.finishedOrder !== null) return -1;
        if (b.finishedOrder !== null) return 1;
        return b.x - a.x;
      });

      if (sorted[0] && sorted[0].student.id !== lastLeaderId) {
        lastLeaderId = sorted[0].student.id;
        if (soundOnRef.current) {
          onTickRef.current(720);
        }
      }

      if (now - lastUiUpdate > 160) {
        lastUiUpdate = now;
        setLeaders(sorted.slice(0, 3).map((d) => shortLabel(d.student.full_name, 16)));
      }

      // Draw frame
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const W = 760;
        const H = 430;
        if (canvas.width !== W * dpr) {
          canvas.width = W * dpr;
          canvas.height = H * dpr;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          drawScene(ctx, dpr, W, H, ducks, now);
        }
      }

      if (winners.length >= targetWinners) {
        rafRef.current = null;
        onFinishRef.current(winners.slice(0, targetWinners));
        return;
      }

      rafRef.current = requestAnimationFrame(frame);
    }

    rafRef.current = requestAnimationFrame(frame);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [runSignal, students, pickCount]);

  return (
    <div className="w-full h-full flex flex-col items-center justify-between gap-3">
      {/* Live Leaderboard Strip */}
      <div className="w-full max-w-[760px] flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-sky-950/70 border border-sky-400/25 text-xs">
        <div className="flex items-center gap-2 text-sky-200 font-semibold">
          <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
          <span>
            {isRunning
              ? leaders.length > 0
                ? `Dẫn đầu: ${leaders.map((n, i) => `#${i + 1} ${n}`).join("  ·  ")}`
                : "Các chú vịt đang bứt tốc..."
              : `Đường đua vịt sẵn sàng (${students.length} vận động viên)`}
          </span>
        </div>
        <span className="font-bold text-amber-300 shrink-0">
          Về đích: {finishedCount}/{Math.min(pickCount, students.length)}
        </span>
      </div>

      {/* River Canvas */}
      <div className="w-full max-w-[760px] rounded-2xl overflow-hidden border-2 border-sky-400/35 shadow-[0_0_35px_rgba(56,189,248,0.2)] bg-sky-900">
        <canvas ref={canvasRef} className="w-full h-auto block" />
      </div>

      {/* Start Button */}
      <div className="flex justify-center pt-0.5">
        <button
          type="button"
          disabled={isRunning || students.length === 0}
          onClick={onRequestStart}
          className="inline-flex items-center gap-2 px-8 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 disabled:opacity-50 text-slate-950 font-extrabold text-sm sm:text-base shadow-lg shadow-amber-500/30 transition cursor-pointer"
        >
          <Flag className="w-5 h-5" />
          <span>
            {isRunning
              ? "Đang đua kịch tính..."
              : `Xuất phát Đua Vịt (${Math.min(pickCount, students.length)} học sinh)`}
          </span>
        </button>
      </div>
    </div>
  );
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  W: number,
  H: number,
  ducks: DuckEntity[],
  now: number
) {
  ctx.save();
  ctx.scale(dpr, dpr);

  // River background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0284c7");
  bg.addColorStop(0.5, "#0369a1");
  bg.addColorStop(1, "#0c4a6e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Animated water wave lines
  const waveOffset = (now * 0.045) % 48;
  ctx.strokeStyle = "rgba(186, 230, 253, 0.14)";
  ctx.lineWidth = 2;
  for (let y = 24; y < H; y += 34) {
    ctx.beginPath();
    for (let x = -48; x < W + 48; x += 48) {
      const wx = x - waveOffset;
      ctx.moveTo(wx, y);
      ctx.quadraticCurveTo(wx + 12, y - 5, wx + 24, y);
      ctx.quadraticCurveTo(wx + 36, y + 5, wx + 48, y);
    }
    ctx.stroke();
  }

  const startX = 64;
  const finishX = W - 64;
  const trackW = finishX - startX;

  // Start line
  ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(startX, 14);
  ctx.lineTo(startX, H - 14);
  ctx.stroke();
  ctx.setLineDash([]);

  // Checkered Finish Line
  const sq = 10;
  for (let y = 14; y < H - 14; y += sq) {
    const row = Math.floor((y - 14) / sq);
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? "#ffffff" : "#0f172a";
      ctx.fillRect(finishX + col * sq, y, sq, Math.min(sq, H - 14 - y));
    }
  }

  // Finish label
  ctx.save();
  ctx.fillStyle = "#fde047";
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ĐÍCH", finishX + sq, 11);
  ctx.restore();

  const n = ducks.length;
  if (n === 0) {
    ctx.restore();
    return;
  }

  const topPad = 26;
  const bottomPad = 20;
  const usableH = H - topPad - bottomPad;
  const laneH = usableH / n;
  const duckScale = Math.max(0.42, Math.min(0.95, laneH / 34));

  // Lane dividers (only when <= 24 lanes so it stays crisp)
  if (n <= 24) {
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1;
    for (let i = 1; i < n; i++) {
      const ly = topPad + i * laneH;
      ctx.beginPath();
      ctx.moveTo(12, ly);
      ctx.lineTo(W - 12, ly);
      ctx.stroke();
    }
  }

  // Draw each duck + name tag
  for (let i = 0; i < n; i++) {
    const d = ducks[i];
    const y = topPad + (i + 0.5) * laneH;
    const x = startX + d.x * trackW;
    const bob = Math.sin(now * 0.012 + d.bobPhase) * 2.2;
    const boosting = now < d.boostUntil && d.finishedOrder === null;

    drawDuck(ctx, x, y, duckScale, d.color, d.accent, boosting, bob);

    // Name pill to the left of the duck (or right if near start)
    const label = shortLabel(d.student.full_name, n > 20 ? 10 : 14);
    const fontSize = n > 22 ? 9.5 : n > 12 ? 10.5 : 11.5;
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const textW = ctx.measureText(label).width;
    const pillPadX = 6;
    const pillW = textW + pillPadX * 2;
    const pillH = fontSize + 6;
    const pillX = Math.max(6, x - 22 * duckScale - pillW - 4);
    const pillY = y - pillH / 2 + bob * 0.5;

    ctx.fillStyle =
      d.finishedOrder !== null
        ? "rgba(251, 191, 36, 0.95)"
        : boosting
        ? "rgba(249, 115, 22, 0.9)"
        : "rgba(15, 23, 42, 0.72)";
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 6);
    ctx.fill();

    ctx.fillStyle = d.finishedOrder !== null ? "#0f172a" : "#ffffff";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, pillX + pillPadX, pillY + pillH / 2 + 0.5);

    // Rank badge if finished
    if (d.finishedOrder !== null) {
      ctx.fillStyle = "#fde047";
      ctx.font = "800 11px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`#${d.finishedOrder}`, finishX + 24, y + 1);
    }
  }

  ctx.restore();
}

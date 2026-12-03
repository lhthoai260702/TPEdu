"use client";

import { useEffect, useRef, useState } from "react";
import { CircleDot, Trophy } from "lucide-react";
import type { GameStudent } from "@/components/StudentRandomGameModal";

interface MarbleRaceStageProps {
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

interface Marble {
  student: GameStudent;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  highlight: string;
  initials: string;
  shortName: string;
  stallTime: number;
  finishedOrder: number | null;
}

interface Peg {
  x: number;
  y: number;
  r: number;
  hitFlash: number;
}

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Spinner {
  cx: number;
  cy: number;
  length: number;
  angle: number;
  angularSpeed: number;
}

const MARBLE_COLORS: Array<[string, string]> = [
  ["#ef4444", "#fca5a5"],
  ["#3b82f6", "#93c5fd"],
  ["#10b981", "#6ee7b7"],
  ["#f59e0b", "#fde68a"],
  ["#8b5cf6", "#c4b5fd"],
  ["#ec4899", "#f9a8d4"],
  ["#06b6d4", "#67e8f9"],
  ["#f97316", "#fdba74"],
  ["#84cc16", "#bef264"],
  ["#6366f1", "#a5b4fc"],
  ["#14b8a6", "#5eead4"],
  ["#e11d48", "#fda4af"],
];

const W = 760;
const H = 680;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getShortName(name: string, maxLen = 12): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  const last = parts[parts.length - 1];
  return last.length <= maxLen ? last : last.slice(0, maxLen - 1) + "…";
}

function buildTrack(): { pegs: Peg[]; ramps: Segment[]; spinners: Spinner[] } {
  const pegs: Peg[] = [];

  // Stage 1: Upper Plinko pegs
  for (let x = 95; x <= W - 95; x += 68) {
    pegs.push({ x, y: 108, r: 7, hitFlash: 0 });
  }
  for (let x = 129; x <= W - 129; x += 68) {
    pegs.push({ x, y: 150, r: 7, hitFlash: 0 });
  }

  // Stage 3: Upper-mid central bumper cluster
  pegs.push({ x: W / 2, y: 252, r: 12, hitFlash: 0 });
  pegs.push({ x: W / 2 - 52, y: 288, r: 8, hitFlash: 0 });
  pegs.push({ x: W / 2 + 52, y: 288, r: 8, hitFlash: 0 });

  // Stage 4: Mid peg forest
  for (let x = 104; x <= W - 104; x += 66) {
    pegs.push({ x, y: 348, r: 7, hitFlash: 0 });
  }
  for (let x = 137; x <= W - 137; x += 66) {
    pegs.push({ x, y: 392, r: 7, hitFlash: 0 });
  }
  for (let x = 104; x <= W - 104; x += 66) {
    pegs.push({ x, y: 436, r: 7, hitFlash: 0 });
  }

  // Stage 6: Final dramatic peg row before the funnel
  for (let x = 120; x <= W - 120; x += 64) {
    pegs.push({ x, y: 560, r: 7, hitFlash: 0 });
  }

  // Tilted ramps + zig-zag deflectors + bottom funnel
  const ramps: Segment[] = [
    // Stage 2: Upper-mid deflectors
    { x1: 24, y1: 184, x2: 265, y2: 224 },
    { x1: W - 24, y1: 184, x2: W - 265, y2: 224 },
    // Mid-side deflectors
    { x1: 24, y1: 300, x2: 150, y2: 326 },
    { x1: W - 24, y1: 300, x2: W - 150, y2: 326 },
    // Stage 5: Lower-side zig-zag deflectors
    { x1: 24, y1: 472, x2: 235, y2: 514 },
    { x1: W - 24, y1: 472, x2: W - 235, y2: 514 },
    // Stage 7: Bottom funnel leading into the drop gate (center gap x = 326..434)
    { x1: 24, y1: 600, x2: 326, y2: 652 },
    { x1: W - 24, y1: 600, x2: W - 326, y2: 652 },
  ];

  // Three rotating paddles across upper-mid and lower-mid stages
  const spinners: Spinner[] = [
    { cx: 215, cy: 274, length: 94, angle: 0.3, angularSpeed: 2.3 },
    { cx: W - 215, cy: 274, length: 94, angle: -0.3, angularSpeed: -2.3 },
    { cx: W / 2, cy: 502, length: 112, angle: 0.1, angularSpeed: 2.6 },
  ];

  return { pegs, ramps, spinners };
}

function createMarbles(students: GameStudent[]): Marble[] {
  const n = students.length;
  const r = n <= 12 ? 14 : n <= 24 ? 11.5 : 9.5;
  const cols = Math.min(n, Math.floor((W - 96) / (r * 2.35)));
  const safeCols = Math.max(1, cols);

  return students.map((st, idx) => {
    const row = Math.floor(idx / safeCols);
    const col = idx % safeCols;
    const itemsInRow = Math.min(safeCols, n - row * safeCols);
    const rowWidth = (itemsInRow - 1) * (r * 2.35);
    const startX = W / 2 - rowWidth / 2 + col * (r * 2.35) + (Math.random() - 0.5) * 3;
    const startY = 34 - row * (r * 2.15);
    const [color, highlight] = MARBLE_COLORS[idx % MARBLE_COLORS.length];

    return {
      student: st,
      x: Math.max(36 + r, Math.min(W - 36 - r, startX)),
      y: Math.max(16, startY),
      vx: (Math.random() - 0.5) * 45,
      vy: Math.random() * 15,
      r,
      color,
      highlight,
      initials: getInitials(st.full_name),
      shortName: getShortName(st.full_name),
      stallTime: 0,
      finishedOrder: null,
    };
  });
}

function collideSegment(m: Marble, seg: Segment, bounce = 0.62, extraVx = 0, extraVy = 0): boolean {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return false;

  let t = ((m.x - seg.x1) * dx + (m.y - seg.y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const closestX = seg.x1 + t * dx;
  const closestY = seg.y1 + t * dy;

  const distX = m.x - closestX;
  const distY = m.y - closestY;
  const distSq = distX * distX + distY * distY;
  const minDist = m.r + 3;

  if (distSq < minDist * minDist && distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const nx = distX / dist;
    const ny = distY / dist;
    const overlap = minDist - dist;
    m.x += nx * overlap;
    m.y += ny * overlap;

    const rvx = m.vx - extraVx;
    const rvy = m.vy - extraVy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      m.vx -= (1 + bounce) * vn * nx;
      m.vy -= (1 + bounce) * vn * ny;
    }
    return true;
  }
  return false;
}

export default function MarbleRaceStage({
  students,
  pickCount,
  isRunning,
  runSignal,
  soundOn,
  onRequestStart,
  onTickSound,
  onLockSound,
  onFinish,
}: MarbleRaceStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);
  const soundOnRef = useRef(soundOn);
  const onTickRef = useRef(onTickSound);
  const onLockRef = useRef(onLockSound);
  const onFinishRef = useRef(onFinish);
  const lastRunSignalRef = useRef<number>(runSignal);

  const [leadingNames, setLeadingNames] = useState<string[]>([]);
  const [droppedCount, setDroppedCount] = useState<number>(0);

  useEffect(() => {
    soundOnRef.current = soundOn;
    onTickRef.current = onTickSound;
    onLockRef.current = onLockSound;
    onFinishRef.current = onFinish;
  }, [soundOn, onTickSound, onLockSound, onFinish]);

  // Draw static idle preview
  useEffect(() => {
    if (isRunning) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== W * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { pegs, ramps, spinners } = buildTrack();
    const marbles = createMarbles(students);
    drawMarbleScene(ctx, dpr, marbles, pegs, ramps, spinners, false);
  }, [students, isRunning]);

  // Animated physics race on runSignal
  useEffect(() => {
    if (runSignal === 0 || runSignal === lastRunSignalRef.current) return;
    lastRunSignalRef.current = runSignal;
    if (students.length === 0) return;

    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const targetWinners = Math.min(Math.max(1, pickCount), students.length);
    const { pegs, ramps, spinners } = buildTrack();
    const marbles = createMarbles(students);
    const winners: GameStudent[] = [];

    setDroppedCount(0);
    setLeadingNames([]);

    let lastTime = performance.now();
    let lastClinkAt = 0;
    let lastUiAt = lastTime;

    function stepPhysics(dt: number, now: number) {
      const gravity = 460;

      // Rotate spinners
      for (const sp of spinners) {
        sp.angle += sp.angularSpeed * dt;
      }

      // Fade peg flashes
      for (const p of pegs) {
        if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 4);
      }

      // Update marbles
      for (const m of marbles) {
        if (m.finishedOrder !== null) continue;

        m.vy += gravity * dt;
        m.vx *= 0.996;
        m.vy *= 0.998;
        m.x += m.vx * dt;
        m.y += m.vy * dt;

        // Side walls
        if (m.x - m.r < 22) {
          m.x = 22 + m.r;
          m.vx = Math.abs(m.vx) * 0.65;
        } else if (m.x + m.r > W - 22) {
          m.x = W - 22 - m.r;
          m.vx = -Math.abs(m.vx) * 0.65;
        }
        // Ceiling
        if (m.y - m.r < 6) {
          m.y = 6 + m.r;
          m.vy = Math.abs(m.vy) * 0.4;
        }

        // Peg collisions
        for (const p of pegs) {
          const dx = m.x - p.x;
          const dy = m.y - p.y;
          const minDist = m.r + p.r;
          const distSq = dx * dx + dy * dy;
          if (distSq < minDist * minDist && distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            m.x += nx * (minDist - dist);
            m.y += ny * (minDist - dist);

            const vn = m.vx * nx + m.vy * ny;
            if (vn < 0) {
              const bounce = 0.68;
              m.vx -= (1 + bounce) * vn * nx + (Math.random() - 0.5) * 28;
              m.vy -= (1 + bounce) * vn * ny;
              p.hitFlash = 1;
              if (soundOnRef.current && now - lastClinkAt > 65) {
                lastClinkAt = now;
                onTickRef.current(620 + Math.random() * 260);
              }
            }
          }
        }

        // Ramp collisions
        for (const ramp of ramps) {
          collideSegment(m, ramp, 0.52);
        }

        // Spinner collisions
        for (const sp of spinners) {
          const half = sp.length / 2;
          const cos = Math.cos(sp.angle);
          const sin = Math.sin(sp.angle);
          const seg: Segment = {
            x1: sp.cx - cos * half,
            y1: sp.cy - sin * half,
            x2: sp.cx + cos * half,
            y2: sp.cy + sin * half,
          };
          const relX = m.x - sp.cx;
          const relY = m.y - sp.cy;
          const tangVx = -sp.angularSpeed * relY * 0.65;
          const tangVy = sp.angularSpeed * relX * 0.65;
          if (collideSegment(m, seg, 0.72, tangVx, tangVy)) {
            m.vx += tangVx * 0.45;
            m.vy += tangVy * 0.45;
          }
        }

        // Anti-stall nudge so no marble ever gets stuck on a peg or flat spot
        const speedSq = m.vx * m.vx + m.vy * m.vy;
        if (speedSq < 350) {
          m.stallTime += dt;
          if (m.stallTime > 0.3) {
            m.vx += (Math.random() < 0.5 ? -1 : 1) * (95 + Math.random() * 55);
            m.vy -= 85;
            m.stallTime = 0;
          }
        } else {
          m.stallTime = 0;
        }

        // Check finish drop gate at bottom
        if (m.y - m.r > H - 14) {
          winners.push(m.student);
          m.finishedOrder = winners.length;
          setDroppedCount(winners.length);
          if (soundOnRef.current && winners.length < targetWinners) {
            onLockRef.current(winners.length - 1);
          }
        }
      }

      // Marble-to-marble collisions
      for (let i = 0; i < marbles.length; i++) {
        const a = marbles[i];
        if (a.finishedOrder !== null) continue;
        for (let j = i + 1; j < marbles.length; j++) {
          const b = marbles[j];
          if (b.finishedOrder !== null) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.r + b.r;
          const distSq = dx * dx + dy * dy;
          if (distSq < minDist * minDist && distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minDist - dist) * 0.5;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              const imp = -0.82 * vn;
              a.vx -= imp * nx;
              a.vy -= imp * ny;
              b.vx += imp * nx;
              b.vy += imp * ny;
            }
          }
        }
      }
    }

    function frame(now: number) {
      const frameDt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;

      // 3 substeps for rock-solid collision stability
      const substeps = 3;
      const subDt = frameDt / substeps;
      for (let s = 0; s < substeps; s++) {
        stepPhysics(subDt, now);
      }

      if (now - lastUiAt > 180) {
        lastUiAt = now;
        const active = marbles
          .filter((m) => m.finishedOrder === null)
          .sort((a, b) => b.y - a.y);
        setLeadingNames(active.slice(0, 3).map((m) => m.shortName));
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        if (canvas.width !== W * dpr) {
          canvas.width = W * dpr;
          canvas.height = H * dpr;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          drawMarbleScene(ctx, dpr, marbles, pegs, ramps, spinners, true);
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
      {/* Live Leader Bar */}
      <div className="w-full max-w-[760px] flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-violet-950/70 border border-violet-400/25 text-xs">
        <div className="flex items-center gap-2 text-violet-200 font-semibold">
          <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
          <span>
            {isRunning
              ? leadingNames.length > 0
                ? `Sắp rớt đích: ${leadingNames.map((n, i) => `#${i + 1} ${n}`).join("  ·  ")}`
                : "Các viên bi đang lăn xuống..."
              : `Đường đua bi sẵn sàng (${students.length} viên bi) — Viên nào rớt cổng đáy trước sẽ được chọn!`}
          </span>
        </div>
        <span className="font-bold text-amber-300 shrink-0">
          Đã rớt đích: {droppedCount}/{Math.min(pickCount, students.length)}
        </span>
      </div>

      {/* Marble Physics Canvas */}
      <div className="w-full max-w-[760px] flex justify-center rounded-2xl overflow-hidden border-2 border-violet-400/35 shadow-[0_0_35px_rgba(139,92,246,0.22)] bg-slate-950">
        <canvas ref={canvasRef} className="max-h-[64vh] w-auto max-w-full h-auto block" />
      </div>

      {/* Start Button */}
      <div className="flex justify-center pt-0.5">
        <button
          type="button"
          disabled={isRunning || students.length === 0}
          onClick={onRequestStart}
          className="inline-flex items-center gap-2 px-8 py-3 rounded-2xl bg-gradient-to-r from-fuchsia-400 via-amber-400 to-orange-400 hover:from-fuchsia-300 hover:to-orange-300 disabled:opacity-50 text-slate-950 font-extrabold text-sm sm:text-base shadow-lg shadow-amber-500/30 transition cursor-pointer"
        >
          <CircleDot className="w-5 h-5" />
          <span>
            {isRunning
              ? "Bi đang lăn xuống..."
              : `Thả Bi Đua (${Math.min(pickCount, students.length)} học sinh)`}
          </span>
        </button>
      </div>
    </div>
  );
}

function drawMarbleScene(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  marbles: Marble[],
  pegs: Peg[],
  ramps: Segment[],
  spinners: Spinner[],
  gateOpen: boolean
) {
  ctx.save();
  ctx.scale(dpr, dpr);

  // Dark arcade track background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0f172a");
  bg.addColorStop(0.5, "#1e1b4b");
  bg.addColorStop(1, "#0f172a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical grid lines
  ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
  ctx.lineWidth = 1;
  for (let x = 40; x < W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }

  // Side walls
  ctx.fillStyle = "#334155";
  ctx.fillRect(0, 0, 20, H);
  ctx.fillRect(W - 20, 0, 20, H);

  // Start gate bar (closed when idle)
  if (!gateOpen) {
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(24, 66);
    ctx.lineTo(W - 24, 66);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Finish Drop Zone Glow at bottom center (x: 326..434)
  const dropGrad = ctx.createLinearGradient(0, H - 36, 0, H);
  dropGrad.addColorStop(0, "rgba(251, 191, 36, 0)");
  dropGrad.addColorStop(1, "rgba(251, 191, 36, 0.42)");
  ctx.fillStyle = dropGrad;
  ctx.fillRect(326, H - 36, 108, 36);

  ctx.fillStyle = "#fde047";
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("▼ CỔNG VỀ ĐÍCH ▼", W / 2, H - 8);

  // Draw ramps
  ctx.lineCap = "round";
  for (const r of ramps) {
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(r.x1, r.y1);
    ctx.lineTo(r.x2, r.y2);
    ctx.stroke();

    ctx.strokeStyle = "#bae6fd";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r.x1, r.y1);
    ctx.lineTo(r.x2, r.y2);
    ctx.stroke();
  }

  // Draw rotating spinners
  for (const sp of spinners) {
    const half = sp.length / 2;
    const cos = Math.cos(sp.angle);
    const sin = Math.sin(sp.angle);

    ctx.strokeStyle = "#f472b6";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(sp.cx - cos * half, sp.cy - sin * half);
    ctx.lineTo(sp.cx + cos * half, sp.cy + sin * half);
    ctx.stroke();

    ctx.strokeStyle = "#fbcfe8";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(sp.cx - cos * half, sp.cy - sin * half);
    ctx.lineTo(sp.cx + cos * half, sp.cy + sin * half);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sp.cx, sp.cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#fde047";
    ctx.fill();
  }

  // Draw pegs
  for (const p of pegs) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    if (p.hitFlash > 0) {
      ctx.fillStyle = "#fde047";
      ctx.shadowColor = "#fbbf24";
      ctx.shadowBlur = 12 * p.hitFlash;
    } else {
      ctx.fillStyle = "#94a3b8";
      ctx.shadowBlur = 0;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Identify top 3 active marbles for floating name callouts
  const activeSorted = marbles
    .filter((m) => m.finishedOrder === null)
    .sort((a, b) => b.y - a.y);
  const topLeaderIds = new Set(activeSorted.slice(0, 3).map((m) => m.student.id));
  const showAllLabels = marbles.length <= 14;

  // Draw marbles
  for (const m of marbles) {
    if (m.finishedOrder !== null) continue;

    // 3D Glossy sphere gradient
    const grad = ctx.createRadialGradient(
      m.x - m.r * 0.35,
      m.y - m.r * 0.35,
      m.r * 0.15,
      m.x,
      m.y,
      m.r
    );
    grad.addColorStop(0, m.highlight);
    grad.addColorStop(0.55, m.color);
    grad.addColorStop(1, "#0f172a");

    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Initials inside marble
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.max(8, Math.round(m.r * 0.72))}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(m.initials, m.x, m.y + 0.5);

    // Mini floating name pill above marble (for all if small class, or top 3 leaders)
    if (showAllLabels || (gateOpen && topLeaderIds.has(m.student.id))) {
      ctx.font = "700 9.5px system-ui, sans-serif";
      const tw = ctx.measureText(m.shortName).width;
      const px = m.x - tw / 2 - 4;
      const py = m.y - m.r - 15;
      ctx.fillStyle = topLeaderIds.has(m.student.id) && gateOpen
        ? "rgba(251, 191, 36, 0.92)"
        : "rgba(15, 23, 42, 0.75)";
      ctx.beginPath();
      ctx.roundRect(px, py, tw + 8, 13, 4);
      ctx.fill();
      ctx.fillStyle = topLeaderIds.has(m.student.id) && gateOpen ? "#0f172a" : "#f8fafc";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(m.shortName, m.x, py + 7);
    }
  }

  ctx.restore();
}

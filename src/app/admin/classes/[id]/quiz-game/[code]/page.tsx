"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { useDialog } from "@/components/DialogProvider";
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
  Medal,
  RefreshCw,
  Trash2,
} from "lucide-react";

interface LeaderboardEntry {
  rank: number;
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
}

interface GameDetail {
  id: number;
  classroom_id: number;
  classroom_name: string;
  title: string;
  code: string;
  status: "waiting" | "active" | "finished";
  duration_minutes: number;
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

export default function TeacherQuizGameArenaPage() {
  const router = useRouter();
  const dialog = useDialog();
  const params = useParams();
  const classId = String(params.id);
  const code = String(params.code);

  const [game, setGame] = useState<GameDetail | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const loadState = useCallback(async () => {
    const res = await fetch(`/api/quiz-games/${code}`);
    if (res.ok) {
      const data = await res.json();
      setGame(data.game);
      setLeaderboard(data.leaderboard || []);
      setRemainingMs(data.game?.remaining_ms ?? 0);
    }
    setLoading(false);
  }, [code]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  // Poll live leaderboard every 2.5s while active
  useEffect(() => {
    if (!game || game.status !== "active") return;
    const iv = window.setInterval(loadState, 2500);
    return () => window.clearInterval(iv);
  }, [game, loadState]);

  // Smooth 1-second local countdown
  useEffect(() => {
    if (!game || game.status !== "active") return;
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
  }, [game, loadState]);

  function copyPlayLink() {
    const url = `${window.location.origin}/quiz-game/${code}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleFinishEarly() {
    const ok = await dialog.confirm({
      title: "Kết thúc trò chơi",
      message:
        "Bạn có chắc muốn kết thúc sớm vòng đấu này? Học sinh sẽ không thể tiếp tục nộp đáp án và bạn có thể xuất bảng điểm Excel ngay.",
      confirmText: "Kết thúc ngay",
      variant: "danger",
    });
    if (!ok) return;
    setFinishing(true);
    await fetch(`/api/quiz-games/${code}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "finish" }),
    });
    setFinishing(false);
    loadState();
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

  const top3 = leaderboard.slice(0, 3);
  const finishedStudents = leaderboard.filter((p) => p.finished_at !== null).length;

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
            <button
              type="button"
              onClick={loadState}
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
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "Đã copy link tham gia" : `Link phòng (${code})`}</span>
            </button>

            <a
              href={`/api/quiz-games/${code}/export`}
              download
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất Excel sổ điểm</span>
            </a>

            {game?.status === "active" && (
              <button
                type="button"
                disabled={finishing}
                onClick={handleFinishEarly}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>Kết thúc</span>
              </button>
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
            <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white p-6 shadow-xl border border-indigo-500/30">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full ${
                        game.status === "active"
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                          : "bg-amber-500/20 text-amber-300 border border-amber-400/40"
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          game.status === "active" ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                        }`}
                      />
                      {game.status === "active" ? "ĐANG THI ĐẤU TRỰC TIẾP" : "ĐÃ KẾT THÚC"}
                    </span>
                    <span className="text-xs font-semibold text-indigo-200 bg-white/10 px-2.5 py-1 rounded-full">
                      {game.total_questions} câu hỏi · Thang điểm 10
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight">{game.title}</h2>
                  <p className="text-xs sm:text-sm text-indigo-200/80">
                    Học sinh đăng nhập vào <strong>Cổng Học sinh</strong> sẽ thấy nút{" "}
                    <strong>Vào thi đấu ngay</strong>, hoặc mở link phòng{" "}
                    <code className="font-mono text-amber-300 font-bold">/quiz-game/{game.code}</code>.
                  </p>
                </div>

                {/* Live Stats Counters */}
                <div className="flex items-center gap-3 shrink-0">
                  <div className="px-4 py-3 rounded-2xl bg-white/10 border border-white/15 text-center min-w-[110px]">
                    <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-indigo-200">
                      <Clock className="w-3.5 h-3.5 text-amber-300" />
                      <span>Còn lại</span>
                    </div>
                    <div
                      className={`text-2xl font-black font-mono mt-0.5 ${
                        remainingMs <= 60_000 && game.status === "active"
                          ? "text-rose-400 animate-pulse"
                          : "text-amber-300"
                      }`}
                    >
                      {game.status === "finished" ? "00:00" : formatTimer(remainingMs)}
                    </div>
                  </div>

                  <div className="px-4 py-3 rounded-2xl bg-white/10 border border-white/15 text-center min-w-[110px]">
                    <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-indigo-200">
                      <Users className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Tham gia</span>
                    </div>
                    <div className="text-2xl font-black mt-0.5 text-white">
                      {leaderboard.length}
                      <span className="text-sm font-semibold text-indigo-300">
                        /{game.roster_count}
                      </span>
                    </div>
                    <div className="text-[10px] text-emerald-300 font-semibold">
                      {finishedStudents} đã xong
                    </div>
                  </div>
                </div>
              </div>

              {/* Top 3 Podium */}
              {top3.length > 0 && (
                <div className="grid sm:grid-cols-3 gap-3 mt-6 pt-5 border-t border-white/10">
                  {top3.map((p, idx) => {
                    const styles = [
                      "from-amber-400/25 to-yellow-500/15 border-amber-400/60 text-amber-300",
                      "from-slate-300/20 to-slate-400/10 border-slate-300/40 text-slate-200",
                      "from-orange-500/20 to-amber-700/10 border-orange-400/40 text-orange-300",
                    ][idx];
                    return (
                      <div
                        key={p.id}
                        className={`rounded-2xl bg-gradient-to-br border p-4 flex items-center gap-3 ${styles}`}
                      >
                        <div className="w-11 h-11 rounded-2xl bg-slate-950/60 flex items-center justify-center font-black text-lg shrink-0">
                          {idx === 0 ? (
                            <Trophy className="w-6 h-6 text-amber-300" />
                          ) : (
                            <Medal className="w-6 h-6" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider opacity-90">
                            Hạng #{p.rank}
                          </div>
                          <div className="font-extrabold text-white text-base truncate">
                            {p.student_name}
                          </div>
                          <div className="flex items-center gap-2 text-xs mt-0.5">
                            <span className="font-black text-amber-300">
                              {Math.round(p.speed_score).toLocaleString("vi-VN")} điểm XH
                            </span>
                            <span className="text-white/50">·</span>
                            <span className="font-bold text-emerald-300">
                              {p.grade_score}/10
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Full Leaderboard Table */}
            <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-xs">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <h3 className="font-bold text-slate-800">
                    Bảng xếp hạng trực tiếp ({leaderboard.length} học sinh)
                  </h3>
                </div>
                <span className="text-xs text-slate-500">
                  Xếp hạng theo <strong>Điểm xếp hạng</strong> · Điểm sổ là{" "}
                  <strong>Thang điểm 10</strong>
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="px-5 py-3">Hạng</th>
                      <th className="px-5 py-3">Học sinh</th>
                      <th className="px-5 py-3">Tiến độ</th>
                      <th className="px-5 py-3 text-center">Đúng</th>
                      <th className="px-5 py-3 text-center">Chuỗi</th>
                      <th className="px-5 py-3 text-right">Điểm xếp hạng</th>
                      <th className="px-5 py-3 text-right">Điểm thang 10</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leaderboard.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                          Đang chờ học sinh vào phòng thi đấu...
                        </td>
                      </tr>
                    ) : (
                      leaderboard.map((p) => {
                        const pct =
                          game.total_questions > 0
                            ? Math.round((p.answered_count / game.total_questions) * 100)
                            : 0;
                        return (
                          <tr key={p.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5 font-extrabold">
                              <span
                                className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs ${
                                  p.rank === 1
                                    ? "bg-amber-100 text-amber-800"
                                    : p.rank === 2
                                    ? "bg-slate-200 text-slate-700"
                                    : p.rank === 3
                                    ? "bg-orange-100 text-orange-800"
                                    : "bg-slate-50 text-slate-500"
                                }`}
                              >
                                {p.rank}
                              </span>
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                                <span>{p.student_name}</span>
                                {p.finished_at && (
                                  <span title="Đã hoàn thành">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400">{p.student_class}</div>
                            </td>
                            <td className="px-5 py-3.5 min-w-[140px]">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      p.finished_at ? "bg-emerald-500" : "bg-indigo-500"
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-xs font-semibold text-slate-600 shrink-0">
                                  {p.answered_count}/{game.total_questions}
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-3.5 text-center font-semibold text-slate-700">
                              {p.correct_count}/{game.total_questions}
                            </td>
                            <td className="px-5 py-3.5 text-center">
                              {p.max_streak >= 2 ? (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-orange-50 text-orange-600 text-xs font-bold">
                                  <Flame className="w-3.5 h-3.5" />
                                  {p.max_streak}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right font-black text-indigo-700">
                              {p.speed_score.toLocaleString("vi-VN")}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <span className="inline-block px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-extrabold text-sm">
                                {p.grade_score}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}

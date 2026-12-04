"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AdminShell, { useTeacherAuth } from "@/components/AdminShell";
import { useDialog } from "@/components/DialogProvider";
import ExcelStudentImporter from "@/components/ExcelStudentImporter";
import StudentRandomGameModal from "@/components/StudentRandomGameModal";
import ClassQuizGameSetupModal from "@/components/ClassQuizGameSetupModal";
import ClassroomStatisticsPanel from "@/components/ClassroomStatisticsPanel";
import {
  ArrowLeft,
  UserPlus,
  Trash2,
  KeyRound,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Dices,
  Trophy,
  Download,
  ExternalLink,
  Users,
  BarChart3,
} from "lucide-react";

interface Classroom {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
}

interface Student {
  id: number;
  user_id: number | null;
  student_code: string;
  full_name: string;
  email: string;
}

interface QuizGameSummary {
  id: number;
  title: string;
  code: string;
  status: "waiting" | "active" | "finished";
  duration_minutes: number;
  question_count: number;
  participant_count: number;
  avg_grade: number | null;
  created_at: string;
}

function ClassDetailContent({
  onTitleChange,
}: {
  onTitleChange: (title: string) => void;
}) {
  const { permissions, loaded } = useTeacherAuth();
  const canClassroomGames = Boolean(permissions.classroom_games);
  const dialog = useDialog();
  const params = useParams();
  const id = String(params.id);

  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [fullName, setFullName] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [addError, setAddError] = useState("");
  const [saving, setSaving] = useState(false);

  // Reset password modal state
  const [pwTarget, setPwTarget] = useState<Student | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState("");
  const [toastMsg, setToastMsg] = useState("");
  const [showImportModal, setShowImportModal] = useState(false);
  const [showRandomGame, setShowRandomGame] = useState(false);
  const [showQuizSetup, setShowQuizSetup] = useState(false);
  const [quizGames, setQuizGames] = useState<QuizGameSummary[]>([]);
  const [activeTab, setActiveTab] = useState<"students" | "stats" | "games">("students");

  const loadData = useCallback(async () => {
    const res = await fetch(`/api/classrooms/${id}`);
    if (res.ok) {
      const data = await res.json();
      setClassroom(data.classroom);
      if (data.classroom?.name) {
        onTitleChange(`Lớp ${data.classroom.name}`);
      }
      setStudents(data.students || []);
    }
    if (canClassroomGames) {
      const gamesRes = await fetch(`/api/classrooms/${id}/quiz-games`);
      if (gamesRes.ok) {
        const gData = await gamesRes.json();
        setQuizGames(gData.games || []);
      }
    } else {
      setQuizGames([]);
    }
  }, [id, canClassroomGames, onTitleChange]);

  useEffect(() => {
    if (!loaded) return;
    loadData();
    if (typeof window !== "undefined") {
      const search = new URLSearchParams(window.location.search);
      if (search.get("picker") === "1" && canClassroomGames) {
        setShowRandomGame(true);
      }
      const tabParam = search.get("tab");
      if (tabParam === "stats" || tabParam === "students") {
        setActiveTab(tabParam);
      } else if (tabParam === "games" && canClassroomGames) {
        setActiveTab("games");
      }
    }
  }, [loadData, loaded, canClassroomGames]);

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) return;
    setAddError("");
    if (password.trim() && password.trim().length < 6) {
      setAddError("Mật khẩu phải có tối thiểu 6 ký tự.");
      return;
    }
    setSaving(true);
    const res = await fetch(`/api/classrooms/${id}/students`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: fullName,
        student_code: studentCode,
        email,
        password: password.trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) {
      const addedName = fullName.trim();
      const usedPassword = password.trim() || "123456";
      setFullName("");
      setStudentCode("");
      setEmail("");
      setPassword("");
      setToastMsg(
        data.account_created
          ? `Đã thêm ${addedName} và tạo tài khoản đăng nhập (mật khẩu: ${usedPassword}).`
          : `Đã thêm học sinh ${addedName} vào lớp.`
      );
      setTimeout(() => setToastMsg(""), 5000);
      loadData();
    } else {
      setAddError(data.error || "Không thể thêm học sinh. Vui lòng thử lại.");
    }
  }

  async function handleRemoveStudent(studentId: number) {
    const ok = await dialog.confirm({
      title: "Xóa học sinh",
      message: "Bạn có chắc muốn xóa học sinh này khỏi lớp?",
      confirmText: "Xóa",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/classrooms/${id}/students?studentId=${studentId}`, {
      method: "DELETE",
    });
    loadData();
  }

  async function handleDeleteQuizGame(gameCode: string, gameTitle: string) {
    const ok = await dialog.confirm({
      title: "Xóa đấu trường",
      message: `Bạn có chắc muốn xóa đấu trường "${gameTitle}" và toàn bộ bảng xếp hạng / điểm của vòng đấu này?`,
      confirmText: "Xóa đấu trường",
      variant: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/quiz-games/${gameCode}`, { method: "DELETE" });
    if (res.ok) {
      setToastMsg(`Đã xóa đấu trường "${gameTitle}".`);
      setTimeout(() => setToastMsg(""), 3500);
      loadData();
    }
  }

  function openResetPassword(st: Student) {
    setPwTarget(st);
    setNewPassword("");
    setShowNewPw(false);
    setPwError("");
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!pwTarget) return;
    setPwError("");

    if (newPassword.length < 6) {
      setPwError("Mật khẩu mới phải có tối thiểu 6 ký tự.");
      return;
    }

    setSavingPw(true);
    try {
      const res = await fetch(`/api/classrooms/${id}/students`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: pwTarget.id,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwError(data.error || "Không thể cập nhật mật khẩu.");
      } else {
        setPwTarget(null);
        setNewPassword("");
        setToastMsg(data.message || "Đã cập nhật mật khẩu cho học sinh.");
        setTimeout(() => setToastMsg(""), 4000);
      }
    } catch {
      setPwError("Lỗi kết nối máy chủ.");
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/classes"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách lớp</span>
          </Link>

          {canClassroomGames && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowQuizSetup(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-sm font-bold shadow-sm transition cursor-pointer"
                title="Tạo trò chơi đua tốc độ lấy điểm cho cả lớp và xuất Excel"
              >
                <Trophy className="w-4 h-4" />
                <span>Đấu trường lấy điểm</span>
              </button>

              <button
                type="button"
                onClick={() => setShowRandomGame(true)}
                disabled={students.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm transition cursor-pointer"
                title={
                  students.length === 0
                    ? "Cần thêm ít nhất 1 học sinh vào lớp"
                    : "Mở game gọi tên học sinh lên trả bài"
                }
              >
                <Dices className="w-4 h-4 text-amber-300" />
                <span>Gọi tên trả bài</span>
              </button>
            </div>
          )}
        </div>

        {toastMsg && (
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Active Quiz Game Prominent Re-entry Banner */}
        {canClassroomGames &&
          quizGames
            .filter((g) => g.status === "active")
            .map((g) => (
            <div
              key={`active-${g.id}`}
              className="rounded-2xl bg-gradient-to-r from-indigo-950 via-violet-950 to-slate-900 text-white p-4 sm:p-5 border border-amber-400/50 shadow-lg flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-amber-400/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                  <Trophy className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Cuộc thi đang diễn ra</span>
                  </div>
                  <div className="font-extrabold text-base sm:text-lg truncate mt-1">
                    {g.title}
                  </div>
                  <div className="text-xs text-indigo-200/85">
                    Mã phòng: <strong className="font-mono text-amber-300">{g.code}</strong> ·{" "}
                    {g.question_count} câu · {g.participant_count} học sinh đã tham gia
                  </div>
                </div>
              </div>
              <Link
                href={`/admin/classes/${id}/quiz-game/${g.code}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold shadow transition shrink-0"
              >
                <span>Vào lại cuộc thi</span>
                <ExternalLink className="w-4 h-4" />
              </Link>
            </div>
          ))}

        {/* Class Section Tabs */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("students")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === "students"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Học sinh ({students.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("stats")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === "stats"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Thống kê & Điểm</span>
          </button>

          {canClassroomGames && (
            <button
              type="button"
              onClick={() => setActiveTab("games")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                activeTab === "games"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>Đấu trường ({quizGames.length})</span>
            </button>
          )}
        </div>

        {/* Tab 1: Students */}
        {activeTab === "students" && (
          <div className="space-y-6">
            {/* Add Student Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="font-bold text-slate-800 flex items-center gap-2 text-sm">
                  <UserPlus className="w-4 h-4 text-blue-600" />
                  <span>Thêm học sinh vào lớp</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold transition cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Nhập từ file Excel</span>
                </button>
              </div>
              <form onSubmit={handleAddStudent} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <input
                  type="text"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="Mã HS (VD: HS006)"
                  className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Họ và tên *"
                  className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Tên đăng nhập (tùy chọn)"
                  className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mật khẩu (mặc định: 123456)"
                  className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl py-2 px-4 transition cursor-pointer disabled:opacity-60"
                >
                  {saving ? "Đang thêm..." : "+ Thêm học sinh"}
                </button>
              </form>
              {addError && (
                <div className="mt-3 flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{addError}</span>
                </div>
              )}
            </div>

            {/* Student Table */}
            <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-bold text-slate-800">
                  Danh sách học sinh ({students.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="px-5 py-3">STT</th>
                      <th className="px-5 py-3">Mã HS</th>
                      <th className="px-5 py-3">Họ và tên</th>
                      <th className="px-5 py-3">Tên đăng nhập</th>
                      <th className="px-5 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                          Chưa có học sinh nào trong lớp này.
                        </td>
                      </tr>
                    ) : (
                      students.map((st, idx) => (
                        <tr key={st.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 text-slate-500">{idx + 1}</td>
                          <td className="px-5 py-3 font-mono text-xs text-slate-600">
                            {st.student_code || "—"}
                          </td>
                          <td className="px-5 py-3 font-semibold text-slate-800">{st.full_name}</td>
                          <td className="px-5 py-3 text-slate-600">{st.email || "—"}</td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => openResetPassword(st)}
                                disabled={!st.user_id && !st.email}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                                title={
                                  st.user_id || st.email
                                    ? "Cập nhật mật khẩu"
                                    : "Học sinh chưa có tài khoản đăng nhập"
                                }
                              >
                                <KeyRound className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleRemoveStudent(st.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                                title="Xóa khỏi lớp"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Classroom Statistics & Question Analysis */}
        {activeTab === "stats" && <ClassroomStatisticsPanel classroomId={Number(id)} />}

        {/* Tab 3: Quiz Games History */}
        {activeTab === "games" && (
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                <span>Đấu trường lấy điểm của lớp ({quizGames.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowQuizSetup(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold transition cursor-pointer"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>+ Tạo đấu trường mới</span>
              </button>
            </div>
            {quizGames.length === 0 ? (
              <div className="p-12 text-center">
                <Trophy className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                <div className="font-semibold text-slate-700 text-sm">
                  Chưa có đấu trường nào trong lớp này
                </div>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Tạo trò chơi đua tốc độ lấy điểm cho cả lớp và xuất bảng điểm Excel tự động.
                </p>
                <button
                  type="button"
                  onClick={() => setShowQuizSetup(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Tạo đấu trường ngay</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {quizGames.map((g) => (
                  <div
                    key={g.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            g.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {g.status === "active" ? "Đang diễn ra" : "Đã kết thúc"}
                        </span>
                        <Link
                          href={`/admin/classes/${id}/quiz-game/${g.code}`}
                          className="font-bold text-sm text-slate-800 hover:text-indigo-700 truncate"
                        >
                          {g.title}
                        </Link>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Mã phòng: <strong className="font-mono">{g.code}</strong> · {g.question_count}{" "}
                        câu · {g.duration_minutes} phút · {g.participant_count} HS tham gia
                        {g.avg_grade !== null ? ` · TB: ${g.avg_grade}/10` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`/api/quiz-games/${g.code}/export`}
                        download
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Xuất Excel</span>
                      </a>
                      <Link
                        href={`/admin/classes/${id}/quiz-game/${g.code}`}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                          g.status === "active"
                            ? "bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold"
                            : "bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
                        }`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{g.status === "active" ? "Vào lại cuộc thi" : "Bảng xếp hạng"}</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuizGame(g.code, g.title)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                        title="Xóa đấu trường này"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quiz Game Setup Modal */}
      {showQuizSetup && (
        <ClassQuizGameSetupModal
          classroomId={Number(id)}
          classroomName={classroom?.name || "Lớp học"}
          onClose={() => setShowQuizSetup(false)}
        />
      )}

      {/* Student Random Picker Game Modal */}
      {showRandomGame && (
        <StudentRandomGameModal
          classroomName={classroom?.name || "Lớp học"}
          students={students}
          onClose={() => setShowRandomGame(false)}
        />
      )}

      {/* Excel Import Modal */}
      {showImportModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowImportModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-base">
                  Nhập danh sách học sinh từ Excel
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6">
              <ExcelStudentImporter
                classroomId={Number(id)}
                classroomName={classroom?.name}
                onImported={(summary) => {
                  loadData();
                  setToastMsg(
                    `Đã nhập ${summary.imported} học sinh từ file Excel (tạo mới ${summary.accountsCreated} tài khoản).`
                  );
                  setTimeout(() => setToastMsg(""), 5000);
                }}
                secondaryActionLabel="Đóng"
                onSecondaryAction={() => setShowImportModal(false)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {pwTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !savingPw && setPwTarget(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Cập nhật mật khẩu học sinh</h3>
                  <p className="text-xs text-slate-500">
                    {pwTarget.full_name}
                    {pwTarget.email ? ` (${pwTarget.email})` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !savingPw && setPwTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label
                  htmlFor="student-new-password"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Mật khẩu mới
                </label>
                <div className="relative">
                  <input
                    id="student-new-password"
                    type={showNewPw ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (pwError) setPwError("");
                    }}
                    placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)"
                    minLength={6}
                    required
                    autoFocus
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showNewPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewPassword("123456");
                    setShowNewPw(true);
                    if (pwError) setPwError("");
                  }}
                  className="mt-2 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Đặt nhanh mật khẩu mặc định (123456)
                </button>
              </div>

              {pwError && (
                <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{pwError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingPw}
                  onClick={() => setPwTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingPw || newPassword.length < 6}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition cursor-pointer"
                >
                  {savingPw ? "Đang lưu..." : "Cập nhật mật khẩu"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default function ClassDetailPage() {
  const [pageTitle, setPageTitle] = useState("Chi tiết lớp học");
  return (
    <AdminShell title={pageTitle}>
      <ClassDetailContent onTitleChange={setPageTitle} />
    </AdminShell>
  );
}

"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/lib/utils";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import { useDialog } from "@/components/DialogProvider";
import {
  GraduationCap,
  LogOut,
  Users,
  FileText,
  ClipboardList,
  PlusCircle,
  Clock,
  CheckCircle2,
  XCircle,
  ArrowRight,
  KeyRound,
  EyeOff,
  Eye,
  X,
  UserCog,
  Lock,
  RotateCcw,
} from "lucide-react";

interface UserInfo {
  id: number;
  name: string;
  email: string;
  role: "teacher" | "student";
}

interface OverviewData {
  classrooms: Array<{
    id: number;
    name: string;
    grade: string;
    join_code: string;
    teacher_name: string;
  }>;
  exams: Array<{
    id: number;
    title: string;
    duration_minutes: number;
    share_code: string;
    classroom_name: string;
    question_count: number;
    completed: boolean;
    submission_id: number | null;
    show_answers: boolean;
    score: number | null;
    max_attempts: number;
    attempts_used: number;
    remaining_attempts: number | null;
    is_locked: boolean;
  }>;
  assignments: Array<{
    id: number;
    title: string;
    due_date: string;
    share_code: string;
    max_score: number;
    classroom_name: string;
    completed: boolean;
    submission_status: "submitted" | "graded" | null;
    score: number | null;
  }>;
  examHistory: Array<{
    id: number;
    exam_title: string;
    show_answers: boolean;
    score: number | null;
    correct_count: number | null;
    total_questions: number;
    submitted_at: string;
  }>;
  assignmentHistory: Array<{
    id: number;
    assignment_title: string;
    status: "submitted" | "graded";
    score: number | null;
    max_score: number;
    feedback: string;
    submitted_at: string;
  }>;
}

export default function StudentPortalPage() {
  const dialog = useDialog();
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [data, setData] = useState<OverviewData | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [joinMsg, setJoinMsg] = useState("");
  const [quickCode, setQuickCode] = useState("");
  const [quickType, setQuickType] = useState<"exam" | "assignment">("exam");
  const [reviewData, setReviewData] = useState<{
    submission: {
      exam_title: string;
      score: number;
      correct_count: number;
      total_questions: number;
      assets_json?: string;
    };
    breakdown: Array<{
      question_id: number;
      order_index: number;
      part: string;
      content: string;
      selected: string | null;
      correct_option: string;
      explanation: string;
      is_correct: boolean;
      earned_points: number;
      max_points: number;
    }>;
  } | null>(null);

  async function openReview(subId: number) {
    const res = await fetch(`/api/student/exam-submissions/${subId}`);
    if (res.ok) {
      setReviewData(await res.json());
    } else {
      const err = await res.json();
      await dialog.alert({
        title: "Chưa thể xem kết quả",
        message: err.error || "Không thể xem chi tiết kết quả.",
        variant: "info",
      });
    }
  }

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/student/overview");
    if (res.ok) {
      setData(await res.json());
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (!d.user) {
          router.replace("/login");
        } else {
          setUser(d.user);
          loadOverview();
        }
      });
  }, [router, loadOverview]);

  async function handleJoinClass(e: React.FormEvent) {
    e.preventDefault();
    setJoinMsg("");
    if (!joinCode.trim()) return;
    const res = await fetch("/api/classrooms/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ join_code: joinCode }),
    });
    const body = await res.json();
    if (!res.ok) {
      setJoinMsg(body.error || "Không thể tham gia lớp.");
    } else {
      setJoinMsg(
        body.alreadyJoined
          ? `Bạn đã ở trong lớp ${body.classroom.name}.`
          : `Đã tham gia lớp ${body.classroom.name} thành công!`
      );
      setJoinCode("");
      loadOverview();
    }
  }

  function handleQuickOpen(e: React.FormEvent) {
    e.preventDefault();
    const code = quickCode.trim().toUpperCase();
    if (!code) return;
    router.push(quickType === "exam" ? `/exam/${code}` : `/assignment/${code}`);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#f4f6fa]">
      {/* Top Navbar */}
      <header className="bg-[#172554] text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-500 flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-base leading-none">TPEdu</div>
              <div className="text-[11px] text-blue-200 mt-0.5">Cổng Học sinh</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user?.role === "teacher" && (
              <Link
                href="/admin/dashboard-welcome"
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 transition"
              >
                Trang Giáo viên
              </Link>
            )}
            <Link
              href="/profile"
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 transition"
              title="Chỉnh sửa thông tin"
            >
              <div className="text-right hidden sm:block">
                <div className="text-sm font-semibold leading-tight">{user?.name}</div>
                <div className="text-[11px] text-blue-200">{user?.email}</div>
              </div>
              <span className="p-1.5 rounded-lg bg-white/10">
                <UserCog className="w-4 h-4" />
              </span>
            </Link>
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition cursor-pointer"
              title="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Quick Actions Row */}
        <div className="grid md:grid-cols-2 gap-4">
          {/* Join Class */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2 mb-3">
              <PlusCircle className="w-4 h-4 text-blue-600" />
              <span>Tham gia lớp học bằng mã</span>
            </h2>
            <form onSubmit={handleJoinClass} className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Nhập mã lớp (VD: TOAN10, LY11B2)"
                className="flex-1 px-3.5 py-2 border border-slate-200 rounded-xl text-sm uppercase focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <button
                type="submit"
                className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-xl transition cursor-pointer"
              >
                Tham gia
              </button>
            </form>
            {joinMsg && <p className="text-xs text-blue-700 mt-2 font-medium">{joinMsg}</p>}
          </div>

          {/* Quick Open Exam / Assignment */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2 mb-3">
              <KeyRound className="w-4 h-4 text-indigo-600" />
              <span>Vào nhanh Đề thi / Bài tập bằng mã</span>
            </h2>
            <form onSubmit={handleQuickOpen} className="flex gap-2">
              <select
                value={quickType}
                onChange={(e) => setQuickType(e.target.value as "exam" | "assignment")}
                className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-slate-50 outline-none"
              >
                <option value="exam">Đề thi</option>
                <option value="assignment">Bài tập</option>
              </select>
              <input
                type="text"
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value)}
                placeholder={quickType === "exam" ? "VD: DE10A1" : "VD: BT10A1"}
                className="flex-1 px-3.5 py-2 border border-slate-200 rounded-xl text-sm uppercase focus:ring-2 focus:ring-indigo-500 outline-none"
              />
              <button
                type="submit"
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-4 py-2 rounded-xl transition cursor-pointer"
              >
                Mở
              </button>
            </form>
          </div>
        </div>

        {/* Joined Classrooms */}
        <section>
          <h2 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            <span>Lớp học của tôi ({data?.classrooms.length ?? 0})</span>
          </h2>
          {data?.classrooms.length ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.classrooms.map((cl) => (
                <div
                  key={cl.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-slate-800">{cl.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">GV: {cl.teacher_name}</div>
                  </div>
                  <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700">
                    {cl.join_code}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              Bạn chưa tham gia lớp học nào. Nhập mã lớp ở trên để tham gia!
            </div>
          )}
        </section>

        {/* Exams & Assignments from Joined Classes */}
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Available Exams */}
          <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 font-bold text-slate-800 flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>Đề thi cần làm ({data?.exams.length ?? 0})</span>
            </div>
            <div className="divide-y divide-slate-100">
              {data?.exams.length ? (
                data.exams.map((exam) => (
                  <div
                    key={exam.id}
                    className="px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-800 truncate">
                          {exam.title}
                        </span>
                        {exam.is_locked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                            <Lock className="w-3 h-3" />
                            Đã khóa
                          </span>
                        ) : exam.completed ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            {exam.max_attempts > 0
                              ? `Đã nộp ${exam.attempts_used}/${exam.max_attempts}`
                              : `Đã nộp ${exam.attempts_used} lần`}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                        <span>{exam.classroom_name}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {exam.duration_minutes} phút
                        </span>
                        <span>{exam.question_count} câu</span>
                        <span className="text-slate-400">
                          {exam.max_attempts > 0
                            ? `Tối đa ${exam.max_attempts} lần nộp`
                            : "Không giới hạn lượt"}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      {exam.completed && exam.show_answers && exam.submission_id && (
                        <button
                          onClick={() => openReview(exam.submission_id!)}
                          className="inline-flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold px-3 py-2 rounded-xl transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{exam.score}đ</span>
                        </button>
                      )}
                      {exam.is_locked ? (
                        <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-500 text-xs font-semibold px-3 py-2 rounded-xl">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Hết lượt ({exam.attempts_used}/{exam.max_attempts})</span>
                        </span>
                      ) : (
                        <Link
                          href={`/exam/${exam.share_code}`}
                          className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition"
                        >
                          {exam.completed ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Làm lại</span>
                            </>
                          ) : (
                            <>
                              <span>Làm bài</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </>
                          )}
                        </Link>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-sm text-slate-400">
                  Chưa có đề thi nào trong lớp của bạn.
                </div>
              )}
            </div>
          </section>

          {/* Available Assignments */}
          <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 font-bold text-slate-800 flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-blue-600" />
              <span>Bài tập được giao ({data?.assignments.length ?? 0})</span>
            </div>
            <div className="divide-y divide-slate-100">
              {data?.assignments.length ? (
                data.assignments.map((a) => (
                  <div
                    key={a.id}
                    className="px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-800 truncate">
                          {a.title}
                        </span>
                        {a.completed && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            Đã làm
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {a.classroom_name} · Hạn: {formatDateTime(a.due_date)}
                      </div>
                    </div>
                    {a.completed ? (
                      a.submission_status === "graded" ? (
                        <span className="shrink-0 inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold px-3 py-2 rounded-xl">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            Đã chấm · {a.score}/{a.max_score}
                          </span>
                        </span>
                      ) : (
                        <span className="shrink-0 inline-flex items-center gap-1 bg-slate-100 text-slate-600 text-xs font-semibold px-3 py-2 rounded-xl">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Đã nộp bài</span>
                        </span>
                      )
                    ) : (
                      <Link
                        href={`/assignment/${a.share_code}`}
                        className="shrink-0 inline-flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition"
                      >
                        <span>Nộp bài</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-sm text-slate-400">
                  Chưa có bài tập nào được giao.
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Submission History */}
        <div className="grid lg:grid-cols-2 gap-6">
          <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 font-bold text-slate-800 text-sm">
              Lịch sử điểm thi trắc nghiệm
            </div>
            <div className="divide-y divide-slate-100">
              {data?.examHistory.length ? (
                data.examHistory.map((h) => (
                  <div key={h.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-sm text-slate-800">{h.exam_title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {h.show_answers
                          ? `Đúng ${h.correct_count}/${h.total_questions} câu · `
                          : "Đã nộp bài · "}
                        {formatDateTime(h.submitted_at)}
                      </div>
                    </div>
                    {h.show_answers ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold text-sm px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700">
                          {h.score} / 10
                        </span>
                        <button
                          onClick={() => openReview(h.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Đáp án</span>
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 shrink-0">
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Đang ẩn kết quả</span>
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  Bạn chưa hoàn thành đề thi nào.
                </div>
              )}
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 font-bold text-slate-800 text-sm">
              Lịch sử nộp &amp; chấm bài tập
            </div>
            <div className="divide-y divide-slate-100">
              {data?.assignmentHistory.length ? (
                data.assignmentHistory.map((h) => (
                  <div key={h.id} className="px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-slate-800">
                        {h.assignment_title}
                      </div>
                      {h.status === "graded" ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {h.score}/{h.max_score}
                        </span>
                      ) : (
                        <span className="text-xs font-medium px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-700">
                          Đang chờ chấm
                        </span>
                      )}
                    </div>
                    {h.feedback && (
                      <div className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg">
                        <strong>Nhận xét của GV:</strong> {h.feedback}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  Bạn chưa nộp bài tập nào.
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Review Exam Submission Modal */}
      {reviewData && (() => {
        let reviewAssets: Record<string, AssetItem> = {};
        try {
          if (reviewData.submission.assets_json) {
            reviewAssets = JSON.parse(reviewData.submission.assets_json);
          }
        } catch {
          reviewAssets = {};
        }
        return (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-800">{reviewData.submission.exam_title}</h3>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Điểm: <strong className="text-blue-700">{reviewData.submission.score}/10</strong> ·
                    Đúng trọn vẹn {reviewData.submission.correct_count}/
                    {reviewData.submission.total_questions} câu
                  </div>
                </div>
                <button
                  onClick={() => setReviewData(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 overflow-y-auto space-y-3">
                {reviewData.breakdown.map((item) => (
                  <div
                    key={item.question_id}
                    className={`p-4 rounded-xl border ${
                      item.is_correct
                        ? "border-emerald-200 bg-emerald-50/40"
                        : item.earned_points > 0
                        ? "border-amber-200 bg-amber-50/40"
                        : "border-red-200 bg-red-50/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-800">
                        <span className="text-blue-700 mr-1.5">
                          Câu {item.order_index} (Phần {item.part}):
                        </span>
                        <AzotaRichText text={item.content} assets={reviewAssets} />
                      </div>
                      {item.is_correct ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-red-500 shrink-0" />
                      )}
                    </div>
                    <div className="mt-2 text-xs flex flex-wrap gap-4">
                      <span>
                        Bạn trả lời:{" "}
                        <strong className={item.is_correct ? "text-emerald-700" : "text-red-600"}>
                          {item.selected || "Bỏ trống"}
                        </strong>
                      </span>
                      <span>
                        Đáp án đúng:{" "}
                        <strong className="text-emerald-700">{item.correct_option}</strong>
                      </span>
                      <span className="text-slate-500">
                        (+{item.earned_points}/{item.max_points}đ)
                      </span>
                    </div>
                    {item.explanation && (
                      <div className="mt-3 pt-2 border-t border-slate-200/70 text-xs text-slate-600">
                        <div className="font-bold text-amber-700 mb-1">Hướng dẫn giải:</div>
                        <AzotaRichText text={item.explanation} assets={reviewAssets} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

"use client";

import { useEffect, useState, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import { formatDateTime, formatDuration } from "@/lib/utils";
import {
  ArrowLeft,
  Copy,
  Check,
  ExternalLink,
  CheckCircle2,
  Eye,
  EyeOff,
  Users,
  Clock,
  FileText,
  Trophy,
  BarChart3,
  ClipboardCheck,
  ChevronDown,
} from "lucide-react";

interface ExamDetail {
  id: number;
  title: string;
  description: string;
  duration_minutes: number;
  share_code: string;
  show_answers: number;
  classroom_id: number | null;
  classroom_ids?: number[];
  classrooms?: ClassroomOption[];
  assets_json?: string;
  classroom_name: string | null;
}

interface ClassroomOption {
  id: number;
  name: string;
}

interface Question {
  id: number;
  order_index: number;
  part: string;
  question_type: "multiple_choice" | "true_false" | "short_answer";
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
}

interface Submission {
  id: number;
  student_name: string;
  student_class: string;
  correct_count: number;
  total_questions: number;
  score: number;
  duration_seconds: number;
  submitted_at: string;
}

export default function AdminExamDetailPage() {
  const params = useParams();
  const id = String(params.id);

  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [tab, setTab] = useState<"submissions" | "questions">("submissions");
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>("ALL");
  const [showClassDropdown, setShowClassDropdown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toggling, setToggling] = useState(false);

  const assets = useMemo<Record<string, AssetItem>>(() => {
    if (!exam?.assets_json) return {};
    try {
      return JSON.parse(exam.assets_json);
    } catch {
      return {};
    }
  }, [exam?.assets_json]);

  useEffect(() => {
    Promise.all([
      fetch(`/api/exams/${id}`).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/classrooms").then((r) => (r.ok ? r.json() : null)),
    ]).then(([d, c]) => {
      if (d) {
        setExam(d.exam);
        setQuestions(d.questions || []);
        setSubmissions(d.submissions || []);
      }
      if (c) {
        setClassrooms(c.classrooms || []);
      }
    });
  }, [id]);

  function copyLink() {
    if (!exam) return;
    navigator.clipboard.writeText(`${window.location.origin}/exam/${exam.share_code}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function toggleExamClassroom(cid: number) {
    if (!exam) return;
    const current = exam.classroom_ids || (exam.classroom_id ? [exam.classroom_id] : []);
    const nextIds = current.includes(cid)
      ? current.filter((x) => x !== cid)
      : [...current, cid];
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classroom_ids: nextIds }),
    });
    if (res.ok) {
      const data = await res.json();
      setExam(data.exam);
    }
  }

  async function toggleResults() {
    if (!exam || toggling) return;
    setToggling(true);
    const nextVal = exam.show_answers ? 0 : 1;
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ show_answers: Boolean(nextVal) }),
    });
    if (res.ok) {
      setExam((prev) => (prev ? { ...prev, show_answers: nextVal } : prev));
    }
    setToggling(false);
  }

  const avgScore =
    submissions.length > 0
      ? (submissions.reduce((s, r) => s + r.score, 0) / submissions.length).toFixed(2)
      : "—";
  const maxScore =
    submissions.length > 0
      ? Math.max(...submissions.map((s) => s.score)).toFixed(2)
      : "—";

  // Group submissions by classroom name (sorted alphabetically)
  const groupedByClass = useMemo(() => {
    const groups = new Map<string, Submission[]>();
    for (const sub of submissions) {
      const key = (sub.student_class || "").trim() || "Chưa phân lớp";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(sub);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi"));
  }, [submissions]);

  const visibleGroups =
    selectedClassFilter === "ALL"
      ? groupedByClass
      : groupedByClass.filter(([cls]) => cls === selectedClassFilter);

  const selectedClassIds = exam?.classroom_ids || (exam?.classroom_id ? [exam.classroom_id] : []);
  const selectedClassNames =
    exam?.classrooms && exam.classrooms.length > 0
      ? exam.classrooms.map((c) => c.name).join(", ")
      : exam?.classroom_name || "Giao tự do (Tất cả)";

  return (
    <AdminShell title="Chi tiết đề thi">
      <div className="space-y-6">
        {/* Top Breadcrumb Bar */}
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/admin/exams"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-blue-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách đề thi</span>
          </Link>

          {exam && (
            <div className="flex items-center gap-2">
              <button
                onClick={copyLink}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 hover:border-slate-300 transition shadow-2xs cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Đã sao chép link</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    <span>Sao chép link ({exam.share_code})</span>
                  </>
                )}
              </button>
              <Link
                href={`/exam/${exam.share_code}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Xem trang thi</span>
              </Link>
            </div>
          )}
        </div>

        {/* Hero Exam Info & Quick Settings Card */}
        {exam && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 md:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              {/* Left: Title & Metadata */}
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100">
                    MÃ: {exam.share_code}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <FileText className="w-3.5 h-3.5" />
                    {questions.length} câu hỏi
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="w-3.5 h-3.5" />
                    {exam.duration_minutes} phút
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 leading-snug">{exam.title}</h2>
                {exam.description && (
                  <p className="text-xs text-slate-500 max-w-2xl">{exam.description}</p>
                )}
              </div>

              {/* Right: Clean Quick Settings Controls */}
              <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-3 shrink-0 pt-4 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                {/* Multi-Classroom Select Popover */}
                <div className="relative flex-1 sm:flex-initial min-w-[210px]">
                  <button
                    type="button"
                    onClick={() => setShowClassDropdown((v) => !v)}
                    className="w-full h-full bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl px-3.5 py-2 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                      <Users className="w-3 h-3" />
                      <span>
                        Lớp thi{" "}
                        {selectedClassIds.length > 0 ? `(${selectedClassIds.length})` : ""}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-800 truncate max-w-[180px]">
                        {selectedClassNames}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </button>

                  {showClassDropdown && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowClassDropdown(false)}
                      />
                      <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-30 space-y-1">
                        <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 uppercase">
                          Chọn các lớp thi
                        </div>
                        {classrooms.length === 0 ? (
                          <div className="px-2.5 py-2 text-xs text-slate-400">
                            Chưa có lớp học nào.
                          </div>
                        ) : (
                          classrooms.map((c) => {
                            const checked = selectedClassIds.includes(c.id);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => toggleExamClassroom(c.id)}
                                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                                  checked
                                    ? "bg-blue-50 text-blue-800 font-semibold"
                                    : "text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <span className="truncate">{c.name}</span>
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                    checked
                                      ? "bg-blue-600 border-blue-600 text-white"
                                      : "border-slate-300 bg-white"
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3" />}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Publish Results Toggle Switch */}
                <button
                  type="button"
                  onClick={toggleResults}
                  disabled={toggling}
                  className="flex-1 sm:flex-initial min-w-[205px] bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl px-3.5 py-2 flex items-center justify-between gap-3 text-left transition cursor-pointer disabled:opacity-60"
                >
                  <div>
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                      {exam.show_answers ? (
                        <Eye className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <EyeOff className="w-3 h-3 text-amber-600" />
                      )}
                      <span>Kết quả HS</span>
                    </div>
                    <div
                      className={`text-sm font-semibold ${
                        exam.show_answers ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      {exam.show_answers ? "Đang hiện điểm" : "Đang ẩn điểm"}
                    </div>
                  </div>
                  <span
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      exam.show_answers ? "bg-emerald-500 justify-end" : "bg-slate-300 justify-start"
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Summary Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Số lượt nộp bài</div>
              <div className="text-xl font-bold text-slate-800">{submissions.length}</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Điểm trung bình</div>
              <div className="text-xl font-bold text-indigo-700">{avgScore}</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Điểm cao nhất</div>
              <div className="text-xl font-bold text-emerald-600">{maxScore}</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Cấu trúc đề</div>
              <div className="text-xl font-bold text-slate-800">
                {questions.length} câu · {exam?.duration_minutes ?? 0}p
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white p-1 rounded-xl border border-slate-200/80 w-fit">
          <button
            onClick={() => setTab("submissions")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              tab === "submissions"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            Bảng điểm học sinh ({submissions.length})
          </button>
          <button
            onClick={() => setTab("questions")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              tab === "questions"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            Nội dung đề &amp; Đáp án ({questions.length})
          </button>
        </div>

        {tab === "submissions" ? (
          <div className="space-y-4">
            {/* Class Filter Bar */}
            {groupedByClass.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedClassFilter("ALL")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    selectedClassFilter === "ALL"
                      ? "bg-slate-800 border-slate-800 text-white"
                      : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                  }`}
                >
                  Tất cả các lớp ({submissions.length})
                </button>
                {groupedByClass.map(([className, list]) => (
                  <button
                    key={className}
                    type="button"
                    onClick={() => setSelectedClassFilter(className)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      selectedClassFilter === className
                        ? "bg-blue-600 border-blue-600 text-white"
                        : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                    }`}
                  >
                    {className} ({list.length})
                  </button>
                ))}
              </div>
            )}

            {visibleGroups.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-sm text-slate-400">
                Chưa có học sinh nào nộp bài cho đề thi này.
              </div>
            ) : (
              visibleGroups.map(([className, classSubs]) => {
                const classAvg = (
                  classSubs.reduce((sum, s) => sum + s.score, 0) / classSubs.length
                ).toFixed(2);
                return (
                  <div
                    key={className}
                    className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs"
                  >
                    <div className="px-5 py-3 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-blue-600" />
                        <span className="font-bold text-sm text-slate-800">{className}</span>
                        <span className="text-xs px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-semibold">
                          {classSubs.length} bài nộp
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Điểm TB lớp:{" "}
                        <strong className="text-indigo-700">{classAvg} / 10</strong>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-white text-slate-400 text-[11px] uppercase border-b border-slate-100">
                          <tr>
                            <th className="px-5 py-3">STT</th>
                            <th className="px-5 py-3">Học sinh</th>
                            <th className="px-5 py-3">Đúng trọn vẹn</th>
                            <th className="px-5 py-3">Điểm số</th>
                            <th className="px-5 py-3">Thời gian làm</th>
                            <th className="px-5 py-3">Nộp lúc</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {classSubs.map((sub, idx) => (
                            <tr key={sub.id} className="hover:bg-slate-50/70 transition">
                              <td className="px-5 py-3 text-slate-400">{idx + 1}</td>
                              <td className="px-5 py-3 font-semibold text-slate-800">
                                {sub.student_name}
                              </td>
                              <td className="px-5 py-3 text-slate-700">
                                {sub.correct_count}/{sub.total_questions}
                              </td>
                              <td className="px-5 py-3">
                                <span
                                  className={`inline-block font-bold px-2.5 py-0.5 rounded-lg text-xs ${
                                    sub.score >= 8
                                      ? "bg-emerald-50 text-emerald-700"
                                      : sub.score >= 5
                                      ? "bg-blue-50 text-blue-700"
                                      : "bg-red-50 text-red-700"
                                  }`}
                                >
                                  {sub.score} / 10
                                </span>
                              </td>
                              <td className="px-5 py-3 text-slate-600">
                                {formatDuration(sub.duration_seconds)}
                              </td>
                              <td className="px-5 py-3 text-slate-500 text-xs">
                                {formatDateTime(sub.submitted_at)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {questions.map((q) => {
              const qType = q.question_type || "multiple_choice";
              return (
                <div
                  key={q.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700">
                      Câu {q.order_index} · Phần {q.part || "I"} ({q.points}đ)
                    </span>
                    <span className="text-xs text-slate-400">
                      {qType === "true_false"
                        ? "Trắc nghiệm Đúng/Sai"
                        : qType === "short_answer"
                        ? "Trả lời ngắn"
                        : "Trắc nghiệm"}
                    </span>
                  </div>

                  <div className="font-semibold text-slate-800 text-sm leading-relaxed">
                    <AzotaRichText text={q.content} assets={assets} />
                  </div>

                  {qType === "multiple_choice" && (
                    <div className="grid sm:grid-cols-2 gap-2 text-sm">
                      {(["A", "B", "C", "D"] as const).map((opt) => {
                        const text = q[`option_${opt.toLowerCase()}` as keyof Question] as string;
                        if (!text) return null;
                        const isRight = q.correct_option === opt;
                        return (
                          <div
                            key={opt}
                            className={`px-3 py-2 rounded-xl border flex items-start gap-2 ${
                              isRight
                                ? "border-emerald-300 bg-emerald-50 text-emerald-900 font-medium"
                                : "border-slate-100 bg-slate-50/70 text-slate-700"
                            }`}
                          >
                            <span className="font-bold">{opt}.</span>
                            <span className="flex-1">
                              <AzotaRichText text={text} assets={assets} />
                            </span>
                            {isRight && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {qType === "true_false" && (
                    <div className="space-y-1.5 text-sm">
                      {(["A", "B", "C", "D"] as const).map((opt, idx) => {
                        const text = q[`option_${opt.toLowerCase()}` as keyof Question] as string;
                        if (!text) return null;
                        const tfVal = (q.correct_option.split(",")[idx] || "Đ").trim();
                        return (
                          <div
                            key={opt}
                            className="px-3 py-2 rounded-xl border border-slate-100 bg-slate-50/70 flex items-start gap-2"
                          >
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-bold shrink-0 ${
                                tfVal === "Đ"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {tfVal === "Đ" ? "Đúng" : "Sai"}
                            </span>
                            <span className="font-bold text-blue-700">
                              {["a)", "b)", "c)", "d)"][idx]}
                            </span>
                            <span className="flex-1">
                              <AzotaRichText text={text} assets={assets} />
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {qType === "short_answer" && (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold">
                      Đáp án: {q.correct_option || "—"}
                    </div>
                  )}

                  {q.explanation && (
                    <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
                      <span className="font-bold text-amber-700">Hướng dẫn giải: </span>
                      <AzotaRichText text={q.explanation} assets={assets} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AdminShell>
  );
}

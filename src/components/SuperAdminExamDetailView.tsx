"use client";

import { useEffect, useMemo, useState } from "react";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import ExamStatisticsPanel from "@/components/ExamStatisticsPanel";
import { formatDateTime, formatDuration } from "@/lib/utils";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileText,
  Loader2,
  Trophy,
  X,
  XCircle,
} from "lucide-react";

interface ExamQuestionItem {
  id: number;
  order_index: number;
  part: string;
  question_type: string;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
}

interface ExamSubmissionItem {
  id: number;
  student_user_id: number | null;
  student_name: string;
  student_class: string;
  answers_json: string;
  correct_count: number;
  total_questions: number;
  score: number;
  duration_seconds: number;
  submitted_at: string;
}

interface ExamDetailPayload {
  exam: {
    id: number;
    title: string;
    description: string;
    duration_minutes: number;
    share_code: string;
    show_answers: number;
    is_published: number;
    max_attempts: number;
    due_date: string;
    assets_json: string;
    teacher_name: string;
    teacher_email: string;
  };
  questions: ExamQuestionItem[];
  submissions: ExamSubmissionItem[];
  classrooms: Array<{ id: number; name: string }>;
}

function normalizeShortAnswer(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
}

export default function SuperAdminExamDetailView({
  examId,
  onBack,
}: {
  examId: number;
  onBack: () => void;
}) {
  const [data, setData] = useState<ExamDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"submissions" | "statistics" | "questions">("submissions");
  const [selectedSub, setSelectedSub] = useState<ExamSubmissionItem | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/admin/resources?type=exam_detail&id=${examId}`);
        if (res.ok && active) {
          const payload: ExamDetailPayload = await res.json();
          setData(payload);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [examId]);

  const assets = useMemo<Record<string, AssetItem>>(() => {
    if (!data?.exam?.assets_json) return {};
    try {
      const parsed = JSON.parse(data.exam.assets_json);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }, [data?.exam?.assets_json]);

  const stats = useMemo(() => {
    const subs = data?.submissions || [];
    if (subs.length === 0) {
      return { avg: "—", max: "—", min: "—" };
    }
    const avg = (subs.reduce((s, x) => s + x.score, 0) / subs.length).toFixed(2);
    const max = Math.max(...subs.map((x) => x.score));
    const min = Math.min(...subs.map((x) => x.score));
    return { avg, max: String(max), min: String(min) };
  }, [data?.submissions]);

  const selectedAnswersMap = useMemo<Record<string, string>>(() => {
    if (!selectedSub?.answers_json) return {};
    try {
      const parsed = JSON.parse(selectedSub.answers_json);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }, [selectedSub]);

  if (loading || !data) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Đang tải chi tiết đề thi...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại</span>
          </button>
          <div className="min-w-0">
            <h2 className="font-bold text-slate-800 text-base truncate">{data.exam.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              GV: <strong>{data.exam.teacher_name}</strong> ({data.exam.teacher_email}) · Mã đề:{" "}
              <code className="font-bold text-blue-700">{data.exam.share_code}</code> ·{" "}
              {data.questions.length} câu · {data.exam.duration_minutes} phút
            </p>
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-slate-200/80 w-fit">
        <button
          type="button"
          onClick={() => setTab("submissions")}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
            tab === "submissions"
              ? "bg-blue-600 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          Bảng điểm học sinh ({data.submissions.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("statistics")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
            tab === "statistics"
              ? "bg-blue-600 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Thống kê &amp; Phân tích</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("questions")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
            tab === "questions"
              ? "bg-blue-600 text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Nội dung đề &amp; Đáp án ({data.questions.length})</span>
        </button>
      </div>

      {tab === "submissions" ? (
        <div className="space-y-4">
          {/* Summary KPI */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Tổng lượt nộp</div>
                <div className="text-xl font-bold text-slate-800">{data.submissions.length}</div>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Điểm trung bình</div>
                <div className="text-xl font-bold text-indigo-700">{stats.avg}</div>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Cao nhất / Thấp nhất</div>
                <div className="text-lg font-bold text-emerald-700">
                  {stats.max} / {stats.min}
                </div>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Thời gian làm đề</div>
                <div className="text-xl font-bold text-slate-800">
                  {data.exam.duration_minutes} phút
                </div>
              </div>
            </div>
          </div>

          {/* Submissions Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                  <tr>
                    <th className="px-5 py-3">STT</th>
                    <th className="px-5 py-3">Học sinh</th>
                    <th className="px-5 py-3">Lớp</th>
                    <th className="px-5 py-3">Đúng trọn vẹn</th>
                    <th className="px-5 py-3">Điểm số</th>
                    <th className="px-5 py-3">Thời gian làm</th>
                    <th className="px-5 py-3">Nộp lúc</th>
                    <th className="px-5 py-3 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.submissions.map((sub, idx) => (
                    <tr key={sub.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 text-xs text-slate-400">{idx + 1}</td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{sub.student_name}</td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {sub.student_class || "—"}
                      </td>
                      <td className="px-5 py-3 text-xs font-medium text-slate-700">
                        {sub.correct_count}/{sub.total_questions}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-block text-xs font-extrabold px-2.5 py-0.5 rounded-lg border ${
                            sub.score >= 8
                              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                              : sub.score >= 5
                                ? "bg-blue-50 border-blue-200 text-blue-700"
                                : "bg-rose-50 border-rose-200 text-rose-700"
                          }`}
                        >
                          {sub.score} / 10
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {formatDuration(sub.duration_seconds)}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {formatDateTime(sub.submitted_at)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedSub(sub)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Xem bài</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                  {data.submissions.length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-10 text-center text-slate-400">
                        Chưa có học sinh nào nộp bài cho đề thi này.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === "statistics" ? (
        <ExamStatisticsPanel examId={data.exam.id} classrooms={data.classrooms} />
      ) : (
        /* QUESTIONS & ANSWERS VIEW */
        <div className="space-y-3">
          {data.questions.map((q) => {
            const qType = q.question_type || "multiple_choice";
            return (
              <div
                key={q.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700">
                    Câu {q.order_index} · Phần {q.part || "I"} ({q.points}đ)
                  </span>
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                    Đáp án đúng: {q.correct_option || "—"}
                  </span>
                </div>

                <div className="text-sm text-slate-800 leading-relaxed">
                  <AzotaRichText text={q.content} assets={assets} />
                </div>

                {qType === "multiple_choice" && (
                  <div className="grid sm:grid-cols-2 gap-2">
                    {(["A", "B", "C", "D"] as const).map((opt) => {
                      const optKey = `option_${opt.toLowerCase()}` as
                        | "option_a"
                        | "option_b"
                        | "option_c"
                        | "option_d";
                      const optText = q[optKey];
                      if (!optText) return null;
                      const isRight = q.correct_option.toUpperCase() === opt;
                      return (
                        <div
                          key={opt}
                          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                            isRight
                              ? "bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold"
                              : "bg-slate-50/70 border-slate-200 text-slate-700"
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold ${
                              isRight
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {opt}
                          </span>
                          <div className="min-w-0 flex-1">
                            <AzotaRichText text={optText} assets={assets} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {q.explanation && (
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-950">
                    <strong className="block mb-1">Hướng dẫn giải:</strong>
                    <AzotaRichText text={q.explanation} assets={assets} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Student Submission Detail Modal */}
      {selectedSub && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setSelectedSub(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="font-bold text-slate-800 text-base">
                  Bài làm của {selectedSub.student_name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Điểm: <strong className="text-blue-700">{selectedSub.score}/10</strong> · Đúng{" "}
                  {selectedSub.correct_count}/{selectedSub.total_questions} · Thời gian:{" "}
                  {formatDuration(selectedSub.duration_seconds)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSub(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {data.questions.map((q) => {
                const selectedRaw = selectedAnswersMap[String(q.id)] || "";
                const qType = q.question_type || "multiple_choice";
                let isCorrect = false;
                if (qType === "multiple_choice") {
                  isCorrect = selectedRaw.toUpperCase() === q.correct_option.toUpperCase();
                } else if (qType === "short_answer") {
                  isCorrect =
                    Boolean(selectedRaw.trim()) &&
                    normalizeShortAnswer(selectedRaw) === normalizeShortAnswer(q.correct_option);
                } else if (qType === "true_false") {
                  isCorrect =
                    selectedRaw.replace(/\s+/g, "").toUpperCase() ===
                    q.correct_option.replace(/\s+/g, "").toUpperCase();
                }

                return (
                  <div
                    key={q.id}
                    className={`p-4 rounded-xl border text-xs space-y-2 ${
                      isCorrect
                        ? "border-emerald-200 bg-emerald-50/40"
                        : "border-rose-200 bg-rose-50/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-700">
                        Câu {q.order_index} · Phần {q.part || "I"}
                      </span>
                      {isCorrect ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Đúng
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
                          <XCircle className="w-3.5 h-3.5" />
                          Sai
                        </span>
                      )}
                    </div>
                    <div className="text-slate-800 text-sm">
                      <AzotaRichText text={q.content} assets={assets} />
                    </div>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <span>
                        HS chọn:{" "}
                        <strong className={isCorrect ? "text-emerald-700" : "text-rose-700"}>
                          {selectedRaw || "(Bỏ trống)"}
                        </strong>
                      </span>
                      <span>
                        Đáp án đúng:{" "}
                        <strong className="text-emerald-700">{q.correct_option}</strong>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

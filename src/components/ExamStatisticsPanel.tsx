"use client";

import { useEffect, useMemo, useState } from "react";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import {
  BarChart3,
  Users,
  FileText,
  Trophy,
  CheckCircle2,
  XCircle,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
  X,
  Eye,
  Filter,
} from "lucide-react";

interface ClassroomOption {
  id: number;
  name: string;
}

interface StudentAnswerEntry {
  submission_id: number;
  student_name: string;
  attempt_number: number;
  selected: string;
  is_blank?: boolean;
}

interface QuestionStat {
  id: number;
  order_index: number;
  part: string;
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
  content: string;
  correct_option: string;
  correct_count: number;
  wrong_count: number;
  blank_count: number;
  total_attempts: number;
  correct_rate: number;
  wrong_rate: number;
  option_counts: Record<string, number> | null;
  wrong_students: StudentAnswerEntry[];
  correct_students: StudentAnswerEntry[];
}

interface ExamDetailStats {
  exam: {
    id: number;
    title: string;
    share_code: string;
    duration_minutes: number;
    assets_json: string;
  };
  classroom: { id: number; name: string } | null;
  summary: {
    total_submissions: number;
    unique_students: number;
    question_count: number;
    avg_score: number | null;
    max_score: number | null;
    min_score: number | null;
  };
  scoreDistribution: {
    excellent: number;
    good: number;
    average: number;
    weak: number;
  };
  questions: QuestionStat[];
  mostWrong: QuestionStat[];
  mostCorrect: QuestionStat[];
}

export default function ExamStatisticsPanel({
  examId,
  classrooms = [],
}: {
  examId: number;
  classrooms?: ClassroomOption[];
}) {
  const [selectedClassId, setSelectedClassId] = useState<string>("all");
  const [examStats, setExamStats] = useState<ExamDetailStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [questionSort, setQuestionSort] = useState<"order" | "most_wrong" | "most_correct">(
    "order"
  );
  const [modalQuestion, setModalQuestion] = useState<QuestionStat | null>(null);
  const [modalTab, setModalTab] = useState<"wrong" | "correct">("wrong");
  const [modalOptionFilter, setModalOptionFilter] = useState<string>("ALL");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const qs =
        selectedClassId !== "all" ? `?classroomId=${encodeURIComponent(selectedClassId)}` : "";
      try {
        const res = await fetch(`/api/statistics/exams/${examId}${qs}`);
        if (res.ok && active) {
          const data: ExamDetailStats = await res.json();
          setExamStats(data);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [examId, selectedClassId]);

  const assets = useMemo<Record<string, AssetItem>>(() => {
    if (!examStats?.exam?.assets_json) return {};
    try {
      const parsed = JSON.parse(examStats.exam.assets_json);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }, [examStats?.exam?.assets_json]);

  const sortedQuestions = useMemo(() => {
    if (!examStats) return [];
    const list = [...examStats.questions];
    if (questionSort === "most_wrong") {
      list.sort((a, b) => b.wrong_rate - a.wrong_rate || b.wrong_count - a.wrong_count);
    } else if (questionSort === "most_correct") {
      list.sort((a, b) => b.correct_rate - a.correct_rate || b.correct_count - a.correct_count);
    } else {
      list.sort((a, b) => a.order_index - b.order_index);
    }
    return list;
  }, [examStats, questionSort]);

  function openQuestionModal(
    q: QuestionStat,
    defaultTab: "wrong" | "correct",
    optionFilter = "ALL"
  ) {
    setModalQuestion(q);
    setModalTab(defaultTab);
    setModalOptionFilter(optionFilter);
  }

  return (
    <div className="space-y-5">
      {/* Classroom Filter Bar (shown when exam is assigned to at least 1 class) */}
      {classrooms.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <Filter className="w-4 h-4 text-blue-600" />
            <span>Lọc thống kê theo lớp:</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedClassId("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                selectedClassId === "all"
                  ? "bg-blue-600 border-blue-600 text-white"
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-300"
              }`}
            >
              Tất cả lớp
            </button>
            {classrooms.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedClassId(String(c.id))}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  selectedClassId === String(c.id)
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-300"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading || !examStats ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 bg-white rounded-2xl border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Điểm trung bình</div>
                <div className="text-xl font-bold text-indigo-700">
                  {examStats.summary.avg_score !== null
                    ? `${examStats.summary.avg_score} / 10`
                    : "—"}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Cao nhất / Thấp nhất</div>
                <div className="text-lg font-bold text-slate-800">
                  {examStats.summary.max_score !== null
                    ? `${examStats.summary.max_score} / ${examStats.summary.min_score}`
                    : "—"}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">HS đã làm / Lượt nộp</div>
                <div className="text-xl font-bold text-slate-800">
                  {examStats.summary.unique_students}{" "}
                  <span className="text-xs font-medium text-slate-400">
                    ({examStats.summary.total_submissions} lượt)
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Số câu hỏi</div>
                <div className="text-xl font-bold text-slate-800">
                  {examStats.summary.question_count} câu
                </div>
              </div>
            </div>
          </div>

          {/* Score Distribution */}
          {examStats.summary.total_submissions > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-800 text-sm">
                  Phổ điểm ({examStats.summary.total_submissions} lượt nộp
                  {examStats.classroom ? ` · Lớp ${examStats.classroom.name}` : ""})
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  {
                    label: "Giỏi (≥ 8.0)",
                    count: examStats.scoreDistribution.excellent,
                    color: "bg-emerald-50 border-emerald-200 text-emerald-700",
                    bar: "bg-emerald-500",
                  },
                  {
                    label: "Khá (6.5 – <8.0)",
                    count: examStats.scoreDistribution.good,
                    color: "bg-blue-50 border-blue-200 text-blue-700",
                    bar: "bg-blue-500",
                  },
                  {
                    label: "Trung bình (5.0 – <6.5)",
                    count: examStats.scoreDistribution.average,
                    color: "bg-amber-50 border-amber-200 text-amber-700",
                    bar: "bg-amber-500",
                  },
                  {
                    label: "Yếu (< 5.0)",
                    count: examStats.scoreDistribution.weak,
                    color: "bg-rose-50 border-rose-200 text-rose-700",
                    bar: "bg-rose-500",
                  },
                ].map((b) => {
                  const pct = Math.round(
                    (b.count / examStats.summary.total_submissions) * 100
                  );
                  return (
                    <div key={b.label} className={`rounded-xl border p-3 ${b.color}`}>
                      <div className="text-xs font-semibold">{b.label}</div>
                      <div className="flex items-baseline justify-between mt-1">
                        <span className="text-lg font-extrabold">{b.count}</span>
                        <span className="text-xs font-bold">{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/70 mt-2 overflow-hidden">
                        <div className={`h-full ${b.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {examStats.summary.total_submissions === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center text-sm text-slate-400">
              Chưa có học sinh nào nộp bài
              {examStats.classroom ? ` cho lớp ${examStats.classroom.name}` : ""} nên chưa có thống
              kê điểm và phân tích câu hỏi.
            </div>
          ) : (
            <>
              {/* Top Most Wrong & Most Correct Highlights */}
              <div className="grid lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-2xl border border-rose-200/80 overflow-hidden">
                  <div className="px-5 py-3.5 bg-rose-50/70 border-b border-rose-100 flex items-center gap-2">
                    <TrendingDown className="w-4 h-4 text-rose-600" />
                    <h3 className="font-bold text-sm text-rose-900">
                      Câu học sinh sai nhiều nhất (Top 5)
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {examStats.mostWrong.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        Chưa có câu nào bị sai!
                      </div>
                    ) : (
                      examStats.mostWrong.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => openQuestionModal(q, "wrong", "ALL")}
                          className="w-full text-left px-5 py-3 flex items-start justify-between gap-3 hover:bg-rose-50/40 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-700">
                                Câu {q.order_index} · Phần {q.part}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                Đáp án: <strong className="text-slate-600">{q.correct_option}</strong>
                              </span>
                            </div>
                            <div className="text-xs text-slate-700 line-clamp-2">
                              <AzotaRichText text={q.content} assets={assets} />
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-sm font-extrabold text-rose-600">
                              {q.wrong_rate}% sai
                            </div>
                            <div className="text-[11px] text-rose-600 font-semibold mt-0.5">
                              Xem {q.wrong_count + q.blank_count} HS →
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-emerald-200/80 overflow-hidden">
                  <div className="px-5 py-3.5 bg-emerald-50/70 border-b border-emerald-100 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    <h3 className="font-bold text-sm text-emerald-900">
                      Câu học sinh đúng nhiều nhất (Top 5)
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {examStats.mostCorrect.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        Chưa có câu nào đúng.
                      </div>
                    ) : (
                      examStats.mostCorrect.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => openQuestionModal(q, "correct", "ALL")}
                          className="w-full text-left px-5 py-3 flex items-start justify-between gap-3 hover:bg-emerald-50/40 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700">
                                Câu {q.order_index} · Phần {q.part}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                Đáp án: <strong className="text-slate-600">{q.correct_option}</strong>
                              </span>
                            </div>
                            <div className="text-xs text-slate-700 line-clamp-2">
                              <AzotaRichText text={q.content} assets={assets} />
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-sm font-extrabold text-emerald-600">
                              {q.correct_rate}% đúng
                            </div>
                            <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                              Xem {q.correct_count} HS →
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Full Per-Question Breakdown */}
              <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-bold text-slate-800 text-sm">
                    Thống kê chi tiết từng câu ({examStats.questions.length} câu)
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { key: "order", label: "Theo thứ tự câu" },
                      { key: "most_wrong", label: "Sai nhiều nhất trước" },
                      { key: "most_correct", label: "Đúng nhiều nhất trước" },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() =>
                          setQuestionSort(opt.key as "order" | "most_wrong" | "most_correct")
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                          questionSort === opt.key
                            ? "bg-blue-600 border-blue-600 text-white"
                            : "bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {sortedQuestions.map((q) => (
                    <div key={q.id} className="p-5 space-y-3 hover:bg-slate-50/50 transition">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1.5">
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700">
                              Câu {q.order_index} · Phần {q.part}
                            </span>
                            <span className="text-xs text-slate-500">
                              Đáp án đúng:{" "}
                              <strong className="text-emerald-700">{q.correct_option}</strong>
                            </span>
                            {q.wrong_rate >= 50 && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700">
                                <AlertTriangle className="w-3 h-3" />
                                Cần ôn lại
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-slate-800 leading-relaxed">
                            <AzotaRichText text={q.content} assets={assets} />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-xs shrink-0">
                          <button
                            type="button"
                            onClick={() => openQuestionModal(q, "correct", "ALL")}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 text-center transition cursor-pointer"
                            title="Xem danh sách học sinh làm đúng"
                          >
                            <div className="inline-flex items-center gap-1 font-bold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {q.correct_count} ({q.correct_rate}%)
                            </div>
                            <div className="text-[10px] text-emerald-600">Xem HS đúng</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => openQuestionModal(q, "wrong", "ALL")}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-center transition cursor-pointer"
                            title="Xem danh sách học sinh làm sai"
                          >
                            <div className="inline-flex items-center gap-1 font-bold text-rose-700">
                              <XCircle className="w-3.5 h-3.5" />
                              {q.wrong_count + q.blank_count} ({q.wrong_rate}%)
                            </div>
                            <div className="text-[10px] text-rose-600 font-semibold">
                              Xem HS sai
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div className="h-2 rounded-full bg-rose-100 overflow-hidden flex">
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${q.correct_rate}%` }}
                        />
                      </div>

                      {/* Option distribution */}
                      {q.option_counts && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-slate-400">Phân bố chọn:</span>
                            {(["A", "B", "C", "D"] as const).map((opt) => {
                              const cnt = q.option_counts?.[opt] ?? 0;
                              const isRight = q.correct_option.toUpperCase() === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={cnt === 0}
                                  onClick={() =>
                                    openQuestionModal(q, isRight ? "correct" : "wrong", opt)
                                  }
                                  className={`px-2 py-0.5 rounded-md font-medium border transition ${
                                    cnt > 0 ? "cursor-pointer hover:opacity-85" : "cursor-default"
                                  } ${
                                    isRight
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-700 font-bold"
                                      : cnt > 0
                                      ? "bg-rose-50/70 border-rose-200/70 text-rose-700"
                                      : "bg-slate-50 border-slate-200 text-slate-400"
                                  }`}
                                >
                                  {opt}: {cnt}
                                </button>
                              );
                            })}
                          </div>
                          {q.wrong_count + q.blank_count > 0 && (
                            <button
                              type="button"
                              onClick={() => openQuestionModal(q, "wrong", "ALL")}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Xem danh sách HS làm sai</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* Question Student Detail Modal */}
      {modalQuestion && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setModalQuestion(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700">
                  Câu {modalQuestion.order_index} · Phần {modalQuestion.part}
                </span>
                <span className="text-xs text-slate-500">
                  Đáp án đúng:{" "}
                  <strong className="text-emerald-700">{modalQuestion.correct_option}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setModalQuestion(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3.5 bg-slate-50/80 border-b border-slate-100 text-sm text-slate-800 max-h-32 overflow-y-auto shrink-0">
              <AzotaRichText text={modalQuestion.content} assets={assets} />
            </div>

            <div className="px-6 pt-4 pb-3 border-b border-slate-100 space-y-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalTab("wrong");
                    setModalOptionFilter("ALL");
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    modalTab === "wrong"
                      ? "bg-rose-600 text-white shadow-xs"
                      : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Làm sai / Bỏ trống ({modalQuestion.wrong_students.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalTab("correct");
                    setModalOptionFilter("ALL");
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    modalTab === "correct"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Làm đúng ({modalQuestion.correct_students.length})</span>
                </button>
              </div>

              {modalTab === "wrong" && modalQuestion.question_type === "multiple_choice" && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1">Lọc theo đáp án chọn:</span>
                  {[
                    { key: "ALL", label: `Tất cả (${modalQuestion.wrong_students.length})` },
                    ...(["A", "B", "C", "D"] as const)
                      .filter((opt) => opt !== modalQuestion.correct_option.toUpperCase())
                      .map((opt) => ({
                        key: opt,
                        label: `Chọn ${opt} (${modalQuestion.option_counts?.[opt] ?? 0})`,
                      })),
                    { key: "BLANK", label: `Bỏ trống (${modalQuestion.blank_count})` },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setModalOptionFilter(f.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        modalOptionFilter === f.key
                          ? "bg-slate-800 border-slate-800 text-white"
                          : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto">
              {(() => {
                const baseList =
                  modalTab === "wrong"
                    ? modalQuestion.wrong_students
                    : modalQuestion.correct_students;
                const filteredList =
                  modalOptionFilter === "ALL"
                    ? baseList
                    : modalOptionFilter === "BLANK"
                    ? baseList.filter((s) => s.is_blank || !s.selected)
                    : baseList.filter(
                        (s) => (s.selected || "").toUpperCase() === modalOptionFilter
                      );

                if (filteredList.length === 0) {
                  return (
                    <div className="p-10 text-center text-sm text-slate-400">
                      Không có học sinh nào trong mục này.
                    </div>
                  );
                }

                return (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-500 text-xs uppercase sticky top-0">
                      <tr>
                        <th className="px-6 py-2.5">STT</th>
                        <th className="px-6 py-2.5">Học sinh</th>
                        <th className="px-6 py-2.5">Lần nộp</th>
                        <th className="px-6 py-2.5">Đáp án đã chọn</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredList.map((st, idx) => (
                        <tr key={`${st.submission_id}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="px-6 py-2.5 text-slate-400 text-xs">{idx + 1}</td>
                          <td className="px-6 py-2.5 font-semibold text-slate-800">
                            {st.student_name}
                          </td>
                          <td className="px-6 py-2.5">
                            <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                              Lần {st.attempt_number}
                            </span>
                          </td>
                          <td className="px-6 py-2.5">
                            {st.is_blank || !st.selected ? (
                              <span className="inline-block text-xs font-semibold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-500">
                                Bỏ trống
                              </span>
                            ) : modalTab === "correct" ? (
                              <span className="inline-block text-xs font-bold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                                {st.selected}
                              </span>
                            ) : (
                              <span className="inline-block text-xs font-bold px-2.5 py-0.5 rounded-md bg-rose-50 text-rose-700">
                                {st.selected}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

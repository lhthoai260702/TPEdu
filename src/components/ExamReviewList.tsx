"use client";

import { useMemo, useState } from "react";
import AzotaRichText, { type AssetItem } from "@/components/AzotaRichText";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  XCircle,
} from "lucide-react";

export interface ReviewBreakdownItem {
  question_id: number;
  order_index: number;
  display_index?: number;
  part: string;
  question_type?: string;
  content: string;
  option_a?: string;
  option_b?: string;
  option_c?: string;
  option_d?: string;
  selected: string | null;
  correct_option?: string;
  explanation?: string;
  is_correct: boolean;
  earned_points: number;
  max_points: number;
}

interface ExamReviewListProps {
  items: ReviewBreakdownItem[];
  assets: Record<string, AssetItem>;
  title?: string;
  compact?: boolean;
}

type FilterMode = "all" | "wrong" | "correct" | "with_explanation";

export default function ExamReviewList({
  items,
  assets,
  title = "Chi tiết bài làm & Hướng dẫn giải",
  compact = false,
}: ExamReviewListProps) {
  const [filter, setFilter] = useState<FilterMode>("all");
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  const stats = useMemo(() => {
    const total = items.length;
    const correct = items.filter((i) => i.is_correct).length;
    const wrong = items.filter((i) => !i.is_correct && i.question_type !== "essay").length;
    const withExp = items.filter((i) => Boolean(i.explanation?.trim())).length;
    return { total, correct, wrong, withExp };
  }, [items]);

  const visibleItems = useMemo(() => {
    if (filter === "correct") return items.filter((i) => i.is_correct);
    if (filter === "wrong") {
      return items.filter((i) => !i.is_correct && i.question_type !== "essay");
    }
    if (filter === "with_explanation") {
      return items.filter((i) => Boolean(i.explanation?.trim()));
    }
    return items;
  }, [items, filter]);

  const allExpIds = useMemo(
    () => items.filter((i) => Boolean(i.explanation?.trim())).map((i) => i.question_id),
    [items]
  );

  const allExpanded =
    allExpIds.length > 0 && allExpIds.every((id) => Boolean(expandedIds[id]));

  function toggleAllExplanations() {
    if (allExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<number, boolean> = {};
      for (const id of allExpIds) next[id] = true;
      setExpandedIds(next);
    }
  }

  function toggleOne(qId: number) {
    setExpandedIds((prev) => ({ ...prev, [qId]: !prev[qId] }));
  }

  return (
    <div className={compact ? "space-y-3.5" : "bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4"}>
      {/* Header & Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!compact && <h2 className="font-bold text-slate-800 text-base">{title}</h2>}
          {stats.withExp > 0 && (
            <button
              type="button"
              onClick={toggleAllExplanations}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold transition cursor-pointer ml-auto"
            >
              {allExpanded ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Thu gọn tất cả hướng dẫn</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Mở tất cả hướng dẫn ({stats.withExp})</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              filter === "all"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
            }`}
          >
            Tất cả ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setFilter("wrong")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              filter === "wrong"
                ? "bg-rose-600 text-white"
                : "bg-rose-50 text-rose-700 border border-rose-200/80 hover:bg-rose-100/70"
            }`}
          >
            Cần xem lại ({stats.wrong})
          </button>
          <button
            type="button"
            onClick={() => setFilter("correct")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              filter === "correct"
                ? "bg-emerald-600 text-white"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100/70"
            }`}
          >
            Làm đúng ({stats.correct})
          </button>
          {stats.withExp > 0 && (
            <button
              type="button"
              onClick={() => setFilter("with_explanation")}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                filter === "with_explanation"
                  ? "bg-amber-600 text-white"
                  : "bg-amber-50 text-amber-800 border border-amber-200/80 hover:bg-amber-100/70"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Có hướng dẫn giải ({stats.withExp})</span>
            </button>
          )}
        </div>
      </div>

      {/* Question Cards */}
      <div className="space-y-3.5">
        {visibleItems.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Không có câu hỏi nào trong mục này.
          </div>
        ) : (
          visibleItems.map((item) => {
            const qType = item.question_type || "multiple_choice";
            const displayNum = item.display_index ?? item.order_index;
            const hasExplanation = Boolean(item.explanation?.trim());
            const isExpOpen = Boolean(expandedIds[item.question_id]);

            const hasMcOptions =
              qType === "multiple_choice" &&
              Boolean(item.option_a || item.option_b || item.option_c || item.option_d);
            const hasTfOptions =
              qType === "true_false" &&
              Boolean(item.option_a || item.option_b || item.option_c || item.option_d);

            const selectedUpper = (item.selected || "").trim().toUpperCase();
            const correctUpper = (item.correct_option || "").trim().toUpperCase();

            return (
              <div
                key={item.question_id}
                className={`p-4 rounded-2xl border ${
                  qType === "essay"
                    ? "border-amber-200/80 bg-amber-50/30"
                    : item.is_correct
                    ? "border-emerald-200/80 bg-emerald-50/30"
                    : item.earned_points > 0
                    ? "border-amber-200/80 bg-amber-50/30"
                    : "border-rose-200/80 bg-rose-50/30"
                }`}
              >
                {/* Stem */}
                <div className="flex items-start justify-between gap-3">
                  <div className="text-sm font-semibold text-slate-800 min-w-0 break-words leading-relaxed">
                    <span className="inline-flex items-center text-xs font-extrabold text-blue-700 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md mr-2 align-middle">
                      Câu {displayNum} · Phần {item.part}
                    </span>
                    <AzotaRichText text={item.content} assets={assets} />
                  </div>
                  {qType === "essay" ? (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[11px] font-bold shrink-0">
                      Tự luận (GV chấm)
                    </span>
                  ) : item.is_correct ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                  )}
                </div>

                {/* Multiple Choice Options */}
                {hasMcOptions && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(["A", "B", "C", "D"] as const).map((opt) => {
                      const optText = item[`option_${opt.toLowerCase()}` as keyof ReviewBreakdownItem] as
                        | string
                        | undefined;
                      if (!optText) return null;
                      const isCorrectOpt = correctUpper === opt;
                      const isSelectedOpt = selectedUpper === opt;
                      const isWrongSelected = isSelectedOpt && !isCorrectOpt;

                      return (
                        <div
                          key={opt}
                          className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${
                            isCorrectOpt
                              ? "border-emerald-400 bg-emerald-50 text-emerald-950 font-medium"
                              : isWrongSelected
                              ? "border-rose-300 bg-rose-50 text-rose-900"
                              : "border-slate-200/80 bg-white/80 text-slate-700"
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                              isCorrectOpt
                                ? "bg-emerald-600 text-white"
                                : isWrongSelected
                                ? "bg-rose-500 text-white"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {opt}
                          </span>
                          <div className="flex-1 min-w-0 break-words leading-relaxed">
                            <AzotaRichText text={optText} assets={assets} />
                          </div>
                          {isCorrectOpt && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          )}
                          {isWrongSelected && (
                            <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* True / False Statements */}
                {hasTfOptions && (
                  <div className="mt-3 space-y-1.5">
                    {(["A", "B", "C", "D"] as const).map((opt, idx) => {
                      const optText = item[`option_${opt.toLowerCase()}` as keyof ReviewBreakdownItem] as
                        | string
                        | undefined;
                      if (!optText) return null;
                      const selParts = (item.selected || "").split(",").map((s) => s.trim().toUpperCase());
                      const expParts = (item.correct_option || "")
                        .split(",")
                        .map((s) => s.trim().toUpperCase());
                      const stuVal = selParts[idx] || "";
                      const expVal = expParts[idx] || "";
                      const subCorrect = Boolean(stuVal && expVal && stuVal === expVal);
                      const label = ["a)", "b)", "c)", "d)"][idx];

                      return (
                        <div
                          key={opt}
                          className={`p-2.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-2 ${
                            subCorrect
                              ? "border-emerald-200 bg-white/90"
                              : "border-rose-200 bg-white/90"
                          }`}
                        >
                          <div className="flex-1 min-w-0 text-slate-800 leading-relaxed">
                            <strong className="text-blue-700 mr-1.5">{label}</strong>
                            <AzotaRichText text={optText} assets={assets} />
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-semibold">
                            <span
                              className={`px-2 py-0.5 rounded-md border ${
                                subCorrect
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                  : "bg-rose-50 border-rose-200 text-rose-700"
                              }`}
                            >
                              Chọn: {stuVal === "Đ" ? "Đúng" : stuVal === "S" ? "Sai" : "—"}
                            </span>
                            {expVal && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white">
                                ĐA: {expVal === "Đ" ? "Đúng" : "Sai"}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Answer Summary Row */}
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-slate-600">
                    Bạn trả lời:{" "}
                    <strong className={item.is_correct ? "text-emerald-700" : "text-rose-600"}>
                      {item.selected || "Bỏ trống"}
                    </strong>
                  </span>
                  {item.correct_option && (
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200/80 text-slate-600">
                      Đáp án đúng:{" "}
                      <strong className="text-emerald-700">{item.correct_option}</strong>
                    </span>
                  )}
                  <span className="ml-auto font-bold text-slate-500">
                    +{item.earned_points}/{item.max_points}đ
                  </span>
                </div>

                {/* Collapsible Solution Guide (Spoiler) */}
                {hasExplanation && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => toggleOne(item.question_id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        isExpOpen
                          ? "bg-amber-600 text-white hover:bg-amber-700"
                          : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>{isExpOpen ? "Ẩn hướng dẫn giải" : "Xem hướng dẫn giải"}</span>
                      {isExpOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {isExpOpen && (
                      <div className="mt-2.5 p-3.5 rounded-xl bg-white/95 border border-amber-200/80 text-xs text-slate-700 leading-relaxed break-words shadow-xs">
                        <div className="font-bold text-amber-700 mb-1.5 flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Hướng dẫn giải chi tiết:</span>
                        </div>
                        <AzotaRichText text={item.explanation!} assets={assets} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

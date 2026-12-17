"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useDialog } from "@/components/layout/DialogProvider";
import AzotaRichText, { type AssetItem } from "@/components/layout/AzotaRichText";
import DocxSplitEditor from "@/components/exam/DocxSplitEditor";
import { splitQuestionContext, type QuestionType } from "@/lib/exam/azota-markup";
import { formatDateTime } from "@/lib/shared/utils";
import {
  ArrowLeft,
  BookOpen,
  Upload,
  Search,
  RefreshCw,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  FileQuestion,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Layers,
} from "lucide-react";

type BankPart = "I" | "II" | "III" | "IV";

interface FolderDetailMeta {
  id: number;
  teacher_id: number;
  subject_name: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  teacher_name?: string;
  teacher_email?: string;
  total_questions: number;
  part1_count: number;
  part2_count: number;
  part3_count: number;
  part4_count: number;
}

interface BankQuestionItem {
  id: number;
  folder_id: number;
  teacher_id: number;
  part: BankPart;
  question_type: QuestionType;
  context_group_key: string;
  context_order: number;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
  assets?: Record<string, AssetItem>;
  created_at: string;
  updated_at: string;
}

interface DisplayBlock {
  key: string;
  contextGroupKey: string;
  contextText: string;
  contextAssets: Record<string, AssetItem>;
  part: BankPart;
  items: Array<{ question: BankQuestionItem; stem: string; displayIndex: number }>;
}

const PART_TABS: Array<{ key: "" | BankPart; label: string }> = [
  { key: "", label: "Tất cả" },
  { key: "I", label: "Phần I · Trắc nghiệm" },
  { key: "II", label: "Phần II · Đúng/Sai" },
  { key: "III", label: "Phần III · Trả lời ngắn" },
  { key: "IV", label: "Phần IV · Tự luận" },
];

const TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: "Trắc nghiệm",
  true_false: "Đúng / Sai",
  short_answer: "Trả lời ngắn",
  essay: "Tự luận",
};

const PART_TO_DEFAULT_TYPE: Record<BankPart, QuestionType> = {
  I: "multiple_choice",
  II: "true_false",
  III: "short_answer",
  IV: "essay",
};

interface QuestionBankFolderDetailProps {
  folderId: number;
}

export default function QuestionBankFolderDetail({
  folderId,
}: QuestionBankFolderDetailProps) {
  const dialog = useDialog();

  const [folder, setFolder] = useState<FolderDetailMeta | null>(null);
  const [questions, setQuestions] = useState<BankQuestionItem[]>([]);
  const [readOnly, setReadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState("");

  // Filters
  const [partFilter, setPartFilter] = useState<"" | BankPart>("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Importer overlay
  const [showImporter, setShowImporter] = useState(false);

  // Edit modal
  const [editTarget, setEditTarget] = useState<BankQuestionItem | null>(null);
  const [editPart, setEditPart] = useState<BankPart>("I");
  const [editType, setEditType] = useState<QuestionType>("multiple_choice");
  const [editPoints, setEditPoints] = useState("1");
  const [editContent, setEditContent] = useState("");
  const [editOptionA, setEditOptionA] = useState("");
  const [editOptionB, setEditOptionB] = useState("");
  const [editOptionC, setEditOptionC] = useState("");
  const [editOptionD, setEditOptionD] = useState("");
  const [editCorrect, setEditCorrect] = useState("");
  const [editExplanation, setEditExplanation] = useState("");
  const [showEditPreview, setShowEditPreview] = useState(false);
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4000);
  }, []);

  const loadFolder = useCallback(async () => {
    if (!Number.isInteger(folderId) || folderId <= 0) {
      setLoadError("ID thư mục kho đề không hợp lệ.");
      setLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++reqIdRef.current;

    setLoading(true);
    setLoadError("");
    try {
      const params = new URLSearchParams();
      if (partFilter) params.set("part", partFilter);
      if (debouncedSearch) params.set("q", debouncedSearch);
      const qs = params.toString();

      const res = await fetch(`/api/question-bank/folders/${folderId}${qs ? `?${qs}` : ""}`, {
        signal: controller.signal,
      });
      const data = await res.json();
      if (controller.signal.aborted || reqId !== reqIdRef.current) return;

      if (!res.ok) {
        setLoadError(data.error || "Không thể tải thông tin thư mục kho đề.");
        setQuestions([]);
      } else {
        setFolder(data.folder || null);
        setQuestions(Array.isArray(data.questions) ? data.questions : []);
        setReadOnly(Boolean(data.read_only));
      }
    } catch {
      if (controller.signal.aborted || reqId !== reqIdRef.current) return;
      setLoadError("Lỗi kết nối máy chủ khi tải thư mục kho đề.");
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [folderId, partFilter, debouncedSearch]);

  useEffect(() => {
    loadFolder();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadFolder]);

  const displayBlocks = useMemo<DisplayBlock[]>(() => {
    const blocks: DisplayBlock[] = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const { context, stem } = splitQuestionContext(q.content);
      const prev = blocks[blocks.length - 1];
      if (
        q.context_group_key &&
        context &&
        prev &&
        prev.contextGroupKey === q.context_group_key &&
        prev.contextText === context &&
        prev.part === q.part
      ) {
        prev.items.push({ question: q, stem: stem || q.content, displayIndex: i + 1 });
      } else {
        blocks.push({
          key: q.context_group_key ? `${q.context_group_key}-${i}` : `single-${q.id}`,
          contextGroupKey: q.context_group_key || "",
          contextText: context,
          contextAssets: q.assets || {},
          part: q.part,
          items: [{ question: q, stem: stem || q.content, displayIndex: i + 1 }],
        });
      }
    }
    return blocks;
  }, [questions]);

  function openEditModal(q: BankQuestionItem) {
    setEditTarget(q);
    setEditPart(q.part);
    setEditType(q.question_type);
    setEditPoints(String(q.points ?? 1));
    setEditContent(q.content);
    setEditOptionA(q.option_a || "");
    setEditOptionB(q.option_b || "");
    setEditOptionC(q.option_c || "");
    setEditOptionD(q.option_d || "");
    setEditCorrect(q.correct_option || "");
    setEditExplanation(q.explanation || "");
    setShowEditPreview(false);
    setEditError("");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setEditError("");

    const trimmedContent = editContent.trim();
    if (!trimmedContent) {
      setEditError("Nội dung câu hỏi không được để trống.");
      return;
    }

    const parsedPoints = Number(editPoints);
    if (editPoints.trim() === "" || !Number.isFinite(parsedPoints) || parsedPoints < 0) {
      setEditError("Điểm số phải là số không âm hợp lệ.");
      return;
    }

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/question-bank/questions/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          part: editPart,
          question_type: editType,
          points: parsedPoints,
          content: trimmedContent,
          option_a: editOptionA.trim(),
          option_b: editOptionB.trim(),
          option_c: editOptionC.trim(),
          option_d: editOptionD.trim(),
          correct_option: editCorrect.trim(),
          explanation: editExplanation.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || "Không thể cập nhật câu hỏi.");
        return;
      }
      setEditTarget(null);
      showToast("Đã cập nhật câu hỏi thành công.");
      await loadFolder();
    } catch {
      setEditError("Lỗi kết nối máy chủ khi lưu câu hỏi.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteQuestion(q: BankQuestionItem, displayIndex: number) {
    const confirmed = await dialog.confirm({
      title: `Xóa câu hỏi #${displayIndex}?`,
      message:
        "Câu hỏi này sẽ bị xóa vĩnh viễn khỏi thư mục kho đề. Các đề thi đã tạo trước đó không bị ảnh hưởng.",
      confirmText: "Xóa câu hỏi",
      cancelText: "Hủy",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/question-bank/questions/${q.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        await dialog.alert({
          title: "Không thể xóa câu hỏi",
          message: data.error || "Đã xảy ra lỗi khi xóa câu hỏi.",
          variant: "error",
        });
        return;
      }
      showToast("Đã xóa câu hỏi khỏi thư mục kho đề.");
      await loadFolder();
    } catch {
      await dialog.alert({
        title: "Lỗi kết nối",
        message: "Không thể kết nối máy chủ để xóa câu hỏi.",
        variant: "error",
      });
    }
  }

  function renderQuestionCard(q: BankQuestionItem, stem: string, displayIndex: number) {
    const qAssets = q.assets || {};
    const mcOptions = [
      { key: "A", value: q.option_a },
      { key: "B", value: q.option_b },
      { key: "C", value: q.option_c },
      { key: "D", value: q.option_d },
    ];
    const tfAnswers = (q.correct_option || "")
      .split(",")
      .map((s) => s.trim().toUpperCase());

    return (
      <div key={q.id} className="p-4 sm:p-5 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-bold">
              Câu {displayIndex}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">
              Phần {q.part}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-medium">
              {TYPE_LABELS[q.question_type]}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
              {q.points} điểm
            </span>
          </div>

          {!readOnly && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openEditModal(q)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-xs font-semibold transition cursor-pointer"
                title="Chỉnh sửa câu hỏi"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Sửa</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteQuestion(q, displayIndex)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-red-50 hover:text-red-700 text-slate-600 text-xs font-semibold transition cursor-pointer"
                title="Xóa câu hỏi"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa</span>
              </button>
            </div>
          )}
        </div>

        {/* Question Stem */}
        <div className="text-sm text-slate-800 leading-relaxed">
          <AzotaRichText text={stem} assets={qAssets} />
        </div>

        {/* Options / Answers */}
        {q.question_type === "multiple_choice" && (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {mcOptions.map((opt) => {
              if (!opt.value && q.correct_option.toUpperCase() !== opt.key) return null;
              const isCorrect = q.correct_option.trim().toUpperCase() === opt.key;
              return (
                <div
                  key={opt.key}
                  className={`rounded-xl border px-3 py-2 text-sm flex items-start gap-2 ${
                    isCorrect
                      ? "bg-emerald-50/80 border-emerald-300 text-emerald-950"
                      : "bg-slate-50/70 border-slate-200/80 text-slate-700"
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                      isCorrect
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {opt.key}
                  </span>
                  <div className="min-w-0 flex-1">
                    <AzotaRichText text={opt.value} assets={qAssets} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {q.question_type === "true_false" && (
          <div className="mt-3 space-y-2">
            {mcOptions.map((opt, idx) => {
              if (!opt.value) return null;
              const ans = tfAnswers[idx] || "";
              const isTrue = ans === "Đ" || ans === "D" || ans === "T";
              const isFalse = ans === "S" || ans === "F";
              const label = ["a", "b", "c", "d"][idx];
              return (
                <div
                  key={opt.key}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-sm flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <span className="font-bold text-slate-600 shrink-0">{label})</span>
                    <div className="min-w-0 flex-1 text-slate-800">
                      <AzotaRichText text={opt.value} assets={qAssets} />
                    </div>
                  </div>
                  {(isTrue || isFalse) && (
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-md text-xs font-bold ${
                        isTrue
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {isTrue ? "Đúng" : "Sai"}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {q.question_type === "short_answer" && (
          <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm">
            <span className="font-semibold text-emerald-700">Đáp án:</span>
            <span className="font-bold text-emerald-900">
              {q.correct_option || "(Chưa thiết lập)"}
            </span>
          </div>
        )}

        {q.question_type === "essay" && q.correct_option && (
          <div className="mt-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3.5 py-2.5 text-sm text-emerald-950">
            <div className="text-xs font-bold text-emerald-700 mb-1">Gợi ý / Biểu điểm:</div>
            <AzotaRichText text={q.correct_option} assets={qAssets} />
          </div>
        )}

        {/* Explanation */}
        {q.explanation && (
          <div className="mt-3 rounded-xl bg-amber-50/70 border border-amber-200/80 px-3.5 py-2.5 text-sm text-slate-800">
            <div className="text-xs font-bold text-amber-800 mb-1">Hướng dẫn giải:</div>
            <AzotaRichText text={q.explanation} assets={qAssets} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Fullscreen DocxSplitEditor Import Overlay */}
      {showImporter && !readOnly && folder && (
        <div className="fixed inset-0 z-50 bg-[#f4f6fa] overflow-y-auto">
          <DocxSplitEditor
            mode="question_bank"
            bankTarget={{
              folderId: folder.id,
              folderName: folder.name,
              subjectName: folder.subject_name,
              onCancel: () => setShowImporter(false),
              onImported: async (count) => {
                setShowImporter(false);
                showToast(`Đã nhập thành công ${count} câu hỏi vào thư mục "${folder.name}".`);
                await loadFolder();
              },
            }}
          />
        </div>
      )}

      {/* Top Navigation & Folder Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="min-w-0">
            <Link
              href="/admin/question-bank"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 mb-2.5 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại danh sách Kho đề</span>
            </Link>

            {folder ? (
              <>
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">
                    <BookOpen className="w-3.5 h-3.5" />
                    {folder.subject_name}
                  </span>
                  <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                    {folder.total_questions} câu hỏi
                  </span>
                  {readOnly && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Chỉ đọc
                    </span>
                  )}
                </div>
                <h1 className="text-xl font-bold text-slate-900">{folder.name}</h1>
                {folder.description && (
                  <p className="text-sm text-slate-500 mt-1">{folder.description}</p>
                )}
                <div className="text-xs text-slate-400 mt-2">
                  Cập nhật lần cuối: {formatDateTime(folder.updated_at || folder.created_at)}
                </div>
              </>
            ) : (
              <div className="text-sm text-slate-500">
                {loading ? "Đang tải thông tin thư mục..." : "Không tìm thấy thư mục"}
              </div>
            )}
          </div>

          {!readOnly && folder && (
            <button
              type="button"
              onClick={() => setShowImporter(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Nhập câu hỏi từ Word (.docx)</span>
            </button>
          )}
        </div>

        {/* Per-Part Count Summary */}
        {folder && (
          <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
              <div className="text-xs text-slate-500">Phần I · Trắc nghiệm</div>
              <div className="text-lg font-bold text-slate-800 mt-0.5">{folder.part1_count}</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
              <div className="text-xs text-slate-500">Phần II · Đúng/Sai</div>
              <div className="text-lg font-bold text-slate-800 mt-0.5">{folder.part2_count}</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
              <div className="text-xs text-slate-500">Phần III · Trả lời ngắn</div>
              <div className="text-lg font-bold text-slate-800 mt-0.5">{folder.part3_count}</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-2.5">
              <div className="text-xs text-slate-500">Phần IV · Tự luận</div>
              <div className="text-lg font-bold text-slate-800 mt-0.5">{folder.part4_count}</div>
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {loadError && (
        <div className="flex items-center gap-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      {folder && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PART_TABS.map((tab) => {
              const active = partFilter === tab.key;
              const count =
                tab.key === ""
                  ? folder.total_questions
                  : tab.key === "I"
                  ? folder.part1_count
                  : tab.key === "II"
                  ? folder.part2_count
                  : tab.key === "III"
                  ? folder.part3_count
                  : folder.part4_count;
              return (
                <button
                  key={tab.key || "all"}
                  type="button"
                  onClick={() => setPartFilter(tab.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-md text-[11px] ${
                      active ? "bg-white/20 text-white" : "bg-white text-slate-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm kiếm câu hỏi theo nội dung, phương án hoặc hướng dẫn giải..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={() => loadFolder()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition cursor-pointer disabled:opacity-50"
              title="Làm mới"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>
        </div>
      )}

      {/* Question List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-sm text-slate-400">
          Đang tải danh sách câu hỏi...
        </div>
      ) : folder && questions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <FileQuestion className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800">
            {partFilter || debouncedSearch
              ? "Không tìm thấy câu hỏi phù hợp"
              : "Thư mục chưa có câu hỏi nào"}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {partFilter || debouncedSearch
              ? "Hãy thử chọn lại Phần câu hỏi hoặc thay đổi từ khóa tìm kiếm."
              : readOnly
              ? "Thư mục kho đề này hiện chưa được giáo viên nhập câu hỏi."
              : "Tải lên file Word (.docx) hoặc dán nội dung đề để nhập hàng loạt câu hỏi vào thư mục này."}
          </p>
          {!readOnly && !partFilter && !debouncedSearch && (
            <button
              type="button"
              onClick={() => setShowImporter(true)}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Nhập câu hỏi từ Word (.docx)</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {displayBlocks.map((block) => {
            const isSharedContext = Boolean(block.contextGroupKey && block.contextText);
            if (isSharedContext) {
              return (
                <div
                  key={block.key}
                  className="rounded-2xl border border-sky-200 bg-white overflow-hidden shadow-xs"
                >
                  <div className="bg-sky-50/80 border-b border-sky-200/80 px-4 sm:px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-sky-800 bg-sky-100 border border-sky-200 px-2.5 py-0.5 rounded-md">
                        <Layers className="w-3.5 h-3.5" />
                        Nhóm ngữ liệu chung · Phần {block.part}
                      </span>
                      <span className="text-xs font-medium text-sky-700">
                        {block.items.length} câu hỏi dùng chung đoạn dữ kiện
                      </span>
                    </div>
                    <div className="text-sm text-slate-800 leading-relaxed">
                      <AzotaRichText text={block.contextText} assets={block.contextAssets} />
                    </div>
                  </div>
                  <div className="divide-y divide-slate-200/80">
                    {block.items.map(({ question, stem, displayIndex }) =>
                      renderQuestionCard(question, stem, displayIndex)
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={block.key}
                className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden divide-y divide-slate-200/80"
              >
                {block.items.map(({ question, displayIndex }) =>
                  renderQuestionCard(question, question.content, displayIndex)
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Question Modal */}
      {editTarget && !readOnly && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !savingEdit && setEditTarget(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Chỉnh sửa câu hỏi</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Các thẻ ảnh <code className="text-[11px]">[img:$...$]</code> và công thức{" "}
                  <code className="text-[11px]">[!m:$...$]</code> được giữ nguyên khi lưu.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditPreview((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  {showEditPreview ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ẩn xem trước</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Xem trước</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => !savingEdit && setEditTarget(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveEdit} className="flex flex-col min-h-0 flex-1">
              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                {editError && (
                  <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{editError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phần đề thi
                    </label>
                    <select
                      value={editPart}
                      onChange={(e) => {
                        const p = e.target.value as BankPart;
                        setEditPart(p);
                        setEditType(PART_TO_DEFAULT_TYPE[p]);
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="I">Phần I (Trắc nghiệm)</option>
                      <option value="II">Phần II (Đúng/Sai)</option>
                      <option value="III">Phần III (Trả lời ngắn)</option>
                      <option value="IV">Phần IV (Tự luận)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Loại câu hỏi
                    </label>
                    <select
                      value={editType}
                      onChange={(e) => setEditType(e.target.value as QuestionType)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="multiple_choice">Trắc nghiệm</option>
                      <option value="true_false">Đúng / Sai</option>
                      <option value="short_answer">Trả lời ngắn</option>
                      <option value="essay">Tự luận</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Điểm mặc định
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={editPoints}
                      onChange={(e) => setEditPoints(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nội dung câu hỏi <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={4}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  {showEditPreview && (
                    <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800">
                      <div className="text-[11px] font-semibold text-slate-400 mb-1">
                        Xem trước nội dung:
                      </div>
                      <AzotaRichText text={editContent} assets={editTarget.assets || {}} />
                    </div>
                  )}
                </div>

                {(editType === "multiple_choice" || editType === "true_false") && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {editType === "true_false" ? "Ý a)" : "Phương án A"}
                      </label>
                      <input
                        type="text"
                        value={editOptionA}
                        onChange={(e) => setEditOptionA(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {editType === "true_false" ? "Ý b)" : "Phương án B"}
                      </label>
                      <input
                        type="text"
                        value={editOptionB}
                        onChange={(e) => setEditOptionB(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {editType === "true_false" ? "Ý c)" : "Phương án C"}
                      </label>
                      <input
                        type="text"
                        value={editOptionC}
                        onChange={(e) => setEditOptionC(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {editType === "true_false" ? "Ý d)" : "Phương án D"}
                      </label>
                      <input
                        type="text"
                        value={editOptionD}
                        onChange={(e) => setEditOptionD(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {editType === "multiple_choice"
                      ? "Đáp án đúng (A, B, C hoặc D)"
                      : editType === "true_false"
                      ? "Đáp án đúng/sai (ví dụ: Đ,S,S,Đ)"
                      : editType === "short_answer"
                      ? "Đáp án trả lời ngắn"
                      : "Gợi ý / Biểu điểm (tùy chọn)"}
                  </label>
                  <input
                    type="text"
                    value={editCorrect}
                    onChange={(e) => setEditCorrect(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hướng dẫn giải
                  </label>
                  <textarea
                    rows={3}
                    value={editExplanation}
                    onChange={(e) => setEditExplanation(e.target.value)}
                    placeholder="Nhập hướng dẫn giải chi tiết (tùy chọn)..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  {showEditPreview && editExplanation.trim() && (
                    <div className="mt-2 p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-sm text-slate-800">
                      <div className="text-[11px] font-semibold text-amber-800 mb-1">
                        Xem trước hướng dẫn giải:
                      </div>
                      <AzotaRichText text={editExplanation} assets={editTarget.assets || {}} />
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    <span>Lưu thay đổi</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

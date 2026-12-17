"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AzotaRichText, { AssetItem } from "@/components/layout/AzotaRichText";
import {
  groupQuestionsByContext,
  parseAzotaMarkup,
  ParsedQuestion,
} from "@/lib/exam/azota-markup";
import { type ExamResultMode } from "@/lib/shared/utils";
import {
  Award,
  Upload,
  Download,
  FileText,
  CheckCircle2,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Sparkles,
  Eye,
  EyeOff,
  X,
  Clock,
  Calculator,
  Shuffle,
  Repeat,
  Pencil,
  BookOpen,
} from "lucide-react";
import ExamClassroomScopePicker, {
  type ExamScope,
  type PickerClassroomOption,
} from "@/components/exam/ExamClassroomScopePicker";

export interface QuestionBankImportTarget {
  folderId: number;
  folderName: string;
  subjectName: string;
  onImported: (count: number) => void;
  onCancel?: () => void;
}

interface DocxSplitEditorProps {
  classrooms?: PickerClassroomOption[];
  schoolClassrooms?: PickerClassroomOption[];
  canCreateSchoolExam?: boolean;
  onSwitchManual?: () => void;
  onSwitchBank?: () => void;
  mode?: "exam" | "question_bank";
  bankTarget?: QuestionBankImportTarget;
}

export default function DocxSplitEditor({
  classrooms = [],
  schoolClassrooms = [],
  canCreateSchoolExam = false,
  onSwitchManual,
  onSwitchBank,
  mode = "exam",
  bankTarget,
}: DocxSplitEditorProps) {
  const isBankMode = mode === "question_bank" && Boolean(bankTarget);
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("Đề thi mới từ file Word");
  const [classroomIds, setClassroomIds] = useState<number[]>([]);
  const [scope, setScope] = useState<ExamScope>("class");
  const [targetGrade, setTargetGrade] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(50);
  const [showAnswers, setShowAnswers] = useState<ExamResultMode>(0);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleParts, setShuffleParts] = useState<Array<"I" | "II" | "III">>([
    "I",
    "II",
    "III",
  ]);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [isPublished, setIsPublished] = useState(true);
  const [startTime, setStartTime] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishStep, setPublishStep] = useState<"scoring" | "config">("scoring");
  const [scoreMode, setScoreMode] = useState<"auto" | "equal" | "custom">("auto");
  const [pointOverrides, setPointOverrides] = useState<Record<number, number>>({});
  const [partPoints, setPartPoints] = useState({
    multiple_choice: 0.25,
    true_false: 1.0,
    short_answer: 0.25,
    essay: 1.0,
  });

  const [markup, setMarkup] = useState("");
  const [assets, setAssets] = useState<Record<string, AssetItem>>({});
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [explanationOverrides, setExplanationOverrides] = useState<Record<number, string>>({});
  const [editingExpIdx, setEditingExpIdx] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [copiedMarkup, setCopiedMarkup] = useState(false);
  const [jumpTo, setJumpTo] = useState("1");

  const parsed = useMemo(() => {
    if (!markup.trim()) {
      return {
        questions: [] as ParsedQuestion[],
        summary: { total: 0, part1: 0, part2: 0, part3: 0, part4: 0 },
      };
    }
    return parseAzotaMarkup(markup);
  }, [markup]);

  const effectiveQuestions = useMemo(() => {
    const total = parsed.questions.length;
    const equalPoint = total > 0 ? Math.round((10 / total) * 100) / 100 : 1;
    return parsed.questions.map((q, idx) => {
      let points = q.points;
      if (scoreMode === "equal") {
        points = equalPoint;
      } else if (scoreMode === "custom") {
        points =
          pointOverrides[idx] !== undefined
            ? pointOverrides[idx]
            : partPoints[q.question_type] ?? q.points;
      }
      return {
        ...q,
        points,
        correct_option: overrides[idx] !== undefined ? overrides[idx] : q.correct_option,
        explanation:
          explanationOverrides[idx] !== undefined ? explanationOverrides[idx] : q.explanation,
      };
    });
  }, [parsed.questions, overrides, explanationOverrides, scoreMode, pointOverrides, partPoints]);

  const explanationCount = useMemo(
    () => effectiveQuestions.filter((q) => Boolean(q.explanation && q.explanation.trim())).length,
    [effectiveQuestions]
  );

  const availableShuffleParts = useMemo(() => {
    const list: Array<{ key: "I" | "II" | "III"; label: string; count: number }> = [];
    if (parsed.summary.part1 > 0) {
      list.push({ key: "I", label: "Phần I · Trắc nghiệm", count: parsed.summary.part1 });
    }
    if (parsed.summary.part2 > 0) {
      list.push({ key: "II", label: "Phần II · Đúng/Sai", count: parsed.summary.part2 });
    }
    if (parsed.summary.part3 > 0) {
      list.push({ key: "III", label: "Phần III · Trả lời ngắn", count: parsed.summary.part3 });
    }
    return list;
  }, [parsed.summary]);

  const effectiveShuffleParts = useMemo(() => {
    const availKeys = new Set(availableShuffleParts.map((p) => p.key));
    return shuffleParts.filter((k) => availKeys.has(k));
  }, [shuffleParts, availableShuffleParts]);

  function toggleShufflePart(partKey: "I" | "II" | "III") {
    const current = effectiveShuffleParts;
    const exists = current.includes(partKey);
    const next = exists ? current.filter((k) => k !== partKey) : [...current, partKey];
    if (next.length === 0) {
      setShuffleQuestions(false);
      setShuffleParts(availableShuffleParts.map((p) => p.key));
    } else {
      setShuffleParts(next);
    }
  }

  const totalScorePoints = useMemo(() => {
    return Math.round(effectiveQuestions.reduce((acc, q) => acc + (Number(q.points) || 0), 0) * 100) / 100;
  }, [effectiveQuestions]);

  function applyPartPoints(
    type: "multiple_choice" | "true_false" | "short_answer" | "essay",
    val: number
  ) {
    const safeVal = Math.max(0, Number.isFinite(val) ? val : 0);
    setPartPoints((prev) => ({ ...prev, [type]: safeVal }));
    setPointOverrides((prev) => {
      const next = { ...prev };
      parsed.questions.forEach((q, idx) => {
        if (q.question_type === type) {
          delete next[idx];
        }
      });
      return next;
    });
  }

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setError("Tệp Word vượt quá 20MB. Vui lòng nén ảnh trong file Word rồi tải lên lại.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setError("");
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/exams/parse-docx", {
        method: "POST",
        body: formData,
      });
      const text = await res.text();
      let data: Record<string, any> = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        if (res.status === 413) {
          setError("Tệp Word quá lớn (tối đa 20MB).");
        } else if (res.status === 429) {
          setError("Hệ thống đang bận, vui lòng chờ vài giây rồi tải lại.");
        } else if (res.status >= 500) {
          setError(data.error || "Máy chủ quá tải hoặc hết thời gian xử lý tệp Word. Vui lòng thử lại.");
        } else {
          setError(data.error || "Không thể xử lý tệp .docx.");
        }
      } else {
        setTitle(data.title || file.name.replace(/\.docx$/i, ""));
        setMarkup(data.markup || "");
        setAssets(data.assets || {});
        setOverrides({});
        setExplanationOverrides({});
        setEditingExpIdx(null);
        setPointOverrides({});
        setScoreMode("auto");
        setPartPoints({ multiple_choice: 0.25, true_false: 1.0, short_answer: 0.25, essay: 1.0 });
        if (isBankMode && (data.parsed?.questions?.length || 0) === 0) {
          setError(
            "Không nhận diện được câu hỏi hợp lệ nào trong tệp Word. Vui lòng kiểm tra lại định dạng đề trước khi lưu."
          );
        }
      }
    } catch {
      setError("Lỗi kết nối khi tải file lên máy chủ.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleCopyMarkup() {
    navigator.clipboard.writeText(markup);
    setCopiedMarkup(true);
    setTimeout(() => setCopiedMarkup(false), 1800);
  }

  function handleJump() {
    const num = Number(jumpTo);
    if (!num) return;
    const el = document.getElementById(`preview-q-${num}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggleTfItem(qIdx: number, subIdx: number, currentVal: string) {
    const parts = (currentVal || "Đ,Đ,Đ,Đ").split(",").map((s) => s.trim() || "Đ");
    while (parts.length < 4) parts.push("Đ");
    parts[subIdx] = parts[subIdx] === "Đ" ? "S" : "Đ";
    setOverrides((prev) => ({ ...prev, [qIdx]: parts.join(",") }));
  }

  async function handlePublish() {
    setError("");
    if (!title.trim()) {
      setError("Vui lòng nhập tên đề thi.");
      return;
    }
    if (effectiveQuestions.length === 0) {
      setError("Chưa nhận diện được câu hỏi nào. Hãy tải tệp .docx hoặc nhập nội dung đề.");
      return;
    }

    setPublishing(true);
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: `Đề gồm ${parsed.summary.part1} câu trắc nghiệm, ${parsed.summary.part2} câu đúng/sai, ${parsed.summary.part3} câu trả lời ngắn${
            parsed.summary.part4 > 0 ? `, ${parsed.summary.part4} câu tự luận` : ""
          }.`,
          classroom_ids: classroomIds,
          scope,
          target_grade: targetGrade,
          subject_name: subjectName,
          duration_minutes: durationMinutes,
          is_published: isPublished,
          show_answers: showAnswers,
          shuffle_questions: shuffleQuestions && effectiveShuffleParts.length > 0,
          shuffle_parts: shuffleQuestions ? effectiveShuffleParts : [],
          max_attempts: maxAttempts,
          start_time: startTime,
          due_date: dueDate,
          raw_markup: markup,
          assets,
          questions: effectiveQuestions,
        }),
      });
      const text = await res.text();
      let data: Record<string, any> = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        if (res.status === 413) {
          setError("Nội dung đề thi quá lớn (tối đa 8MB). Vui lòng giảm bớt ảnh nhúng.");
        } else if (res.status === 429) {
          setError("Hệ thống đang nhận quá nhiều yêu cầu. Vui lòng thử lưu lại sau vài giây.");
        } else if (res.status >= 500) {
          setError(data.error || "Máy chủ đang bận hoặc quá tải tạm thời. Vui lòng thử lưu lại.");
        } else {
          setError(data.error || "Không thể lưu đề thi.");
        }
        setPublishing(false);
        return;
      }
      router.push(`/admin/exams/${data.exam.id}`);
    } catch {
      setError("Lỗi kết nối máy chủ.");
      setPublishing(false);
    }
  }

  async function handleImportToBank() {
    if (!bankTarget) return;
    setError("");
    if (effectiveQuestions.length === 0 && !markup.trim()) {
      setError("Chưa nhận diện được câu hỏi hợp lệ nào. Hãy tải tệp .docx hoặc nhập nội dung đề.");
      return;
    }

    setPublishing(true);
    try {
      const res = await fetch(`/api/question-bank/folders/${bankTarget.folderId}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questions: effectiveQuestions,
          assets,
        }),
      });
      const text = await res.text();
      let data: Record<string, any> = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        if (res.status === 413) {
          setError("Nội dung nhập kho đề quá lớn (tối đa 8MB). Vui lòng giảm bớt ảnh nhúng.");
        } else if (res.status === 429) {
          setError("Hệ thống đang nhận quá nhiều yêu cầu. Vui lòng thử lại sau vài giây.");
        } else if (res.status >= 500) {
          setError(data.error || "Máy chủ đang bận hoặc gặp lỗi khi lưu vào kho đề.");
        } else {
          setError(data.error || "Không thể lưu câu hỏi vào thư mục kho đề.");
        }
        setPublishing(false);
        return;
      }
      setPublishing(false);
      bankTarget.onImported(Number(data.imported_count ?? effectiveQuestions.length));
    } catch {
      setError("Lỗi kết nối máy chủ khi lưu câu hỏi vào kho đề.");
      setPublishing(false);
    }
  }

  const lineCount = markup ? markup.split("\n").length : 1;

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6fa]">
      {/* Azota-style Top Bar */}
      <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-3 sticky top-0 z-30">
        {isBankMode && bankTarget ? (
          <>
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {bankTarget.onCancel ? (
                <button
                  type="button"
                  onClick={bankTarget.onCancel}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
                  title="Quay lại thư mục kho đề"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              ) : (
                <Link
                  href={`/admin/question-bank/${bankTarget.folderId}`}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
                  title="Quay lại thư mục kho đề"
                >
                  <ChevronLeft className="w-5 h-5" />
                </Link>
              )}

              <div className="min-w-0 flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold shrink-0">
                  <BookOpen className="w-3.5 h-3.5" />
                  {bankTarget.subjectName}
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400 font-medium leading-none">
                    Nhập câu hỏi vào thư mục kho đề
                  </div>
                  <div className="text-sm font-bold text-slate-800 truncate mt-0.5">
                    {bankTarget.folderName}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {bankTarget.onCancel ? (
                <button
                  type="button"
                  disabled={publishing}
                  onClick={bankTarget.onCancel}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-sm font-medium transition cursor-pointer"
                >
                  Hủy
                </button>
              ) : (
                <Link
                  href={`/admin/question-bank/${bankTarget.folderId}`}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition"
                >
                  Hủy
                </Link>
              )}
              <button
                type="button"
                disabled={publishing || (effectiveQuestions.length === 0 && !markup.trim())}
                onClick={handleImportToBank}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
              >
                {publishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Lưu vào thư mục kho đề</span>
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Link
                href="/admin/exams"
                className="flex items-center gap-1.5 text-blue-700 font-bold text-base shrink-0"
              >
                <img
                  src="/school-logo.png"
                  alt="Logo Trường THCS và THPT Tân Phước"
                  className="w-8 h-8 object-contain shrink-0"
                />
                <span className="hidden sm:inline">TPEdu</span>
              </Link>

              <Link
                href="/admin/exams"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
                title="Quay lại"
              >
                <ChevronLeft className="w-5 h-5" />
              </Link>

              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nhập tên đề thi..."
                className="flex-1 max-w-md px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none truncate"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onSwitchBank && (
                <button
                  type="button"
                  onClick={onSwitchBank}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Tạo từ Kho đề</span>
                </button>
              )}
              {onSwitchManual && (
                <button
                  type="button"
                  onClick={onSwitchManual}
                  className="hidden md:inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  Soạn thủ công
                </button>
              )}
              <Link
                href="/admin/exams"
                className="px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition"
              >
                Hủy
              </Link>
              <button
                type="button"
                disabled={effectiveQuestions.length === 0}
                onClick={() => {
                  setError("");
                  setPublishStep("scoring");
                  setShowPublishModal(true);
                }}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
              >
                Tiếp tục
              </button>
            </div>
          </>
        )}
      </header>

      {/* Secondary Toolbar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx"
            className="hidden"
            onChange={(e) => handleFileSelect(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>{uploading ? "Đang đọc file .docx..." : "Upload file Word (.docx)"}</span>
          </button>

          <a
            href="/templates/Bo_de_mau_TPEdu.zip"
            download="Bo_de_mau_TPEdu.zip"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold transition"
            title="Tải bộ 8 đề mẫu (.zip): Hoa_10_11, Hoa_12, Hoa_12_Co_Huong_Dan_Giai, Ly_12, Toan_12, DiaLi, LichSu, SinhHoc"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Tải bộ đề mẫu (.zip)</span>
          </a>

          {effectiveQuestions.length > 0 && (
            <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
              <span className="text-slate-500">Đi đến câu:</span>
              <input
                type="number"
                min={1}
                max={effectiveQuestions.length}
                value={jumpTo}
                onChange={(e) => setJumpTo(e.target.value)}
                className="w-14 px-2 py-1 border border-slate-200 rounded-md text-center outline-none"
              />
              <button
                type="button"
                onClick={handleJump}
                className="px-2.5 py-1 rounded-md bg-blue-700 text-white font-semibold hover:bg-blue-800 cursor-pointer"
              >
                Đến
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {effectiveQuestions.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                {parsed.summary.total} câu ({parsed.summary.part1} TN · {parsed.summary.part2} Đ/S ·{" "}
                {parsed.summary.part3} TLN
                {parsed.summary.part4 > 0 ? ` · ${parsed.summary.part4} TL` : ""})
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold ${
                  explanationCount > 0
                    ? "bg-amber-50 text-amber-800 border border-amber-200/70"
                    : "bg-slate-100 text-slate-500"
                }`}
                title="Số câu hỏi đã có hướng dẫn giải"
              >
                <BookOpen className="w-3.5 h-3.5" />
                {explanationCount}/{effectiveQuestions.length} câu có HDG
              </span>
            </div>
          )}
          {markup && (
            <button
              type="button"
              onClick={handleCopyMarkup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
            >
              {copiedMarkup ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Đã copy markup</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy định dạng</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {error && !showPublishModal && (
        <div className="mx-4 mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* Main Split-Screen Area */}
      <div className="flex-1 grid lg:grid-cols-2 min-h-0 overflow-hidden">
        {/* LEFT PANE: Live Question Cards Preview */}
        <div className="overflow-y-auto p-4 space-y-4 border-r border-slate-200 bg-[#f4f6fa] max-h-[calc(100vh-110px)]">
          {effectiveQuestions.length === 0 ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="h-full min-h-[420px] bg-white rounded-2xl border-2 border-dashed border-blue-300 hover:border-blue-500 hover:bg-blue-50/30 flex flex-col items-center justify-center p-8 text-center transition cursor-pointer"
            >
              <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <Upload className="w-8 h-8" />
              </div>
              <h2 className="text-lg font-bold text-slate-800">
                Tải lên đề thi Word (.docx)
              </h2>
              <p className="text-sm text-slate-500 mt-1.5 max-w-md">
                Hệ thống tự động trích xuất văn bản, chỉ số trên/dưới, hình ảnh, công thức, tách
                Phần I / II / III / IV (Tự luận), nhận diện bảng Đáp án và Hướng dẫn giải.
              </p>
              <span className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold shadow-sm">
                <FileText className="w-4 h-4" />
                Chọn tệp .docx từ máy tính
              </span>
              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-5 pt-4 border-t border-slate-100 w-full max-w-md flex flex-col items-center gap-2"
              >
                <span className="text-xs text-slate-500">
                  Chưa biết cách định dạng đề thi để tải lên? Tải bộ 8 đề mẫu (Hóa, Hóa có HDG, Lý, Toán, Địa, Sử, Sinh):
                </span>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <a
                    href="/templates/Bo_de_mau_TPEdu.zip"
                    download="Bo_de_mau_TPEdu.zip"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Tải bộ đề mẫu (.zip · 8 đề, có HDG)</span>
                  </a>
                </div>
              </div>
            </div>
          ) : (
            groupQuestionsByContext(effectiveQuestions).map((group, gIdx) => {
              const hasSharedContext = Boolean(group.context);
              const firstQ = group.items[0]?.item;
              const lastQ = group.items[group.items.length - 1]?.item;

              const renderQuestionInner = (q: ParsedQuestion, idx: number, stemText: string) => (
                <div
                  key={idx}
                  id={`preview-q-${idx + 1}`}
                  className={
                    hasSharedContext
                      ? "p-4 space-y-3 bg-white"
                      : "bg-white rounded-xl border border-slate-200/90 shadow-xs p-4 space-y-3"
                  }
                >
                  {/* Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700 font-bold text-xs border border-blue-200">
                        Câu {q.number_in_part} (Phần {q.part})
                      </span>
                      <span className="text-xs text-slate-500 font-medium">
                        {q.points} điểm
                      </span>
                      {q.question_type === "short_answer" && !q.correct_option.trim() && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                          Chưa có đáp án
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        q.question_type === "essay"
                          ? "bg-amber-100 text-amber-800"
                          : q.question_type === "short_answer"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {q.question_type === "multiple_choice"
                        ? "Trắc nghiệm nhiều lựa chọn"
                        : q.question_type === "true_false"
                        ? "Trắc nghiệm Đ/S"
                        : q.question_type === "essay"
                        ? "Tự luận"
                        : "Trả lời ngắn"}
                    </span>
                  </div>

                  {/* Question Stem */}
                  <div className="text-sm text-slate-800 leading-relaxed">
                    <AzotaRichText text={stemText} assets={assets} />
                  </div>

                  {/* Options based on Question Type */}
                  {q.question_type === "multiple_choice" && (
                    <div className="grid sm:grid-cols-2 gap-2">
                      {(["A", "B", "C", "D"] as const).map((opt) => {
                        const val = q[`option_${opt.toLowerCase()}` as keyof ParsedQuestion] as string;
                        if (!val) return null;
                        const isCorrect = q.correct_option === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setOverrides((prev) => ({ ...prev, [idx]: opt }))}
                            className={`text-left px-3 py-2 rounded-lg border text-sm flex items-start gap-2 transition cursor-pointer ${
                              isCorrect
                                ? "border-blue-500 bg-blue-50/80 text-blue-950 font-medium"
                                : "border-slate-200 hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <span
                              className={`w-6 h-6 rounded-md text-xs font-bold flex items-center justify-center shrink-0 ${
                                isCorrect
                                  ? "bg-blue-600 text-white"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {opt}
                            </span>
                            <span className="flex-1 pt-0.5">
                              <AzotaRichText text={val} assets={assets} />
                            </span>
                            {isCorrect && (
                              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-1" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.question_type === "true_false" && (
                    <div className="space-y-2">
                      {(["A", "B", "C", "D"] as const).map((opt, subIdx) => {
                        const val = q[`option_${opt.toLowerCase()}` as keyof ParsedQuestion] as string;
                        if (!val) return null;
                        const tfParts = (q.correct_option || "Đ,Đ,Đ,Đ").split(",");
                        const isTrue = (tfParts[subIdx] || "Đ").trim() === "Đ";
                        const subLabel = ["a)", "b)", "c)", "d)"][subIdx];
                        return (
                          <div
                            key={opt}
                            className="flex items-start gap-2.5 p-2.5 rounded-lg border border-blue-200/80 bg-blue-50/20"
                          >
                            <button
                              type="button"
                              onClick={() => toggleTfItem(idx, subIdx, q.correct_option)}
                              className={`px-2 py-1 rounded-md text-xs font-bold shrink-0 transition cursor-pointer ${
                                isTrue
                                  ? "bg-emerald-600 text-white"
                                  : "bg-rose-600 text-white"
                              }`}
                              title="Nhấn để đổi Đúng/Sai"
                            >
                              {isTrue ? "Đúng" : "Sai"}
                            </button>
                            <div className="text-sm text-slate-800 flex-1 pt-0.5">
                              <strong className="mr-1.5 text-blue-700">{subLabel}</strong>
                              <AzotaRichText text={val} assets={assets} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.question_type === "short_answer" && (
                    <div
                      className={`flex items-center gap-2 rounded-lg px-3 py-2 border ${
                        q.correct_option.trim()
                          ? "bg-emerald-50/70 border-emerald-200"
                          : "bg-amber-50/60 border-amber-200"
                      }`}
                    >
                      <span
                        className={`text-xs font-bold shrink-0 ${
                          q.correct_option.trim() ? "text-emerald-800" : "text-amber-800"
                        }`}
                      >
                        Đáp án đúng:
                      </span>
                      <input
                        type="text"
                        value={q.correct_option}
                        onChange={(e) =>
                          setOverrides((prev) => ({ ...prev, [idx]: e.target.value }))
                        }
                        placeholder="Nhập đáp án ngắn (VD: 2,06 hoặc 68,4)"
                        className="flex-1 bg-white px-2.5 py-1 rounded border border-slate-300 text-sm font-bold text-slate-900 outline-none focus:border-blue-500"
                      />
                    </div>
                  )}

                  {q.question_type === "essay" && (
                    <div className="space-y-1.5 bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2.5">
                      <div className="text-xs font-bold text-amber-800">
                        Câu hỏi Tự luận · Học sinh nhập bài làm dạng văn bản
                      </div>
                      <input
                        type="text"
                        value={q.correct_option}
                        onChange={(e) =>
                          setOverrides((prev) => ({ ...prev, [idx]: e.target.value }))
                        }
                        placeholder="Gợi ý đáp án / hướng dẫn chấm (tùy chọn)..."
                        className="w-full bg-white px-2.5 py-1.5 rounded border border-amber-300 text-xs text-slate-700 outline-none"
                      />
                    </div>
                  )}

                  {/* Explanation Section (View + Inline Edit) */}
                  <div className="pt-2">
                    {editingExpIdx === idx ? (
                      <div className="rounded-lg border border-amber-300 bg-amber-50/50 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5" />
                            Chỉnh sửa hướng dẫn giải
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingExpIdx(null)}
                            className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold transition cursor-pointer"
                          >
                            Xong
                          </button>
                        </div>
                        <textarea
                          rows={4}
                          value={q.explanation || ""}
                          onChange={(e) =>
                            setExplanationOverrides((prev) => ({
                              ...prev,
                              [idx]: e.target.value,
                            }))
                          }
                          placeholder="Nhập hướng dẫn giải từng bước cho học sinh tự xem lại sau khi làm bài..."
                          className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-white text-xs text-slate-700 leading-relaxed focus:ring-2 focus:ring-amber-400 outline-none resize-y"
                        />
                        {q.explanation?.trim() && (
                          <div className="text-xs text-slate-600 bg-white/80 rounded-md p-2.5 border border-amber-100">
                            <div className="text-[10px] font-semibold uppercase text-slate-400 mb-1">
                              Xem trước:
                            </div>
                            <AzotaRichText text={q.explanation} assets={assets} />
                          </div>
                        )}
                      </div>
                    ) : q.explanation?.trim() ? (
                      <div>
                        <div className="flex items-center gap-2 my-2">
                          <div className="h-px flex-1 bg-amber-200" />
                          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                            Hướng dẫn giải
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingExpIdx(idx)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100/80 hover:bg-amber-200/80 text-amber-800 text-[11px] font-semibold transition cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Sửa
                          </button>
                          <div className="h-px flex-1 bg-amber-200" />
                        </div>
                        <div className="text-xs text-slate-600 bg-amber-50/40 rounded-lg p-3 leading-relaxed">
                          <AzotaRichText text={q.explanation} assets={assets} />
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setEditingExpIdx(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-amber-300 bg-amber-50/30 hover:bg-amber-50 text-amber-700 text-[11px] font-semibold transition cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3" />
                          + Thêm hướng dẫn giải
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );

              if (!hasSharedContext) {
                const entry = group.items[0];
                return renderQuestionInner(entry.item, entry.index, entry.stem);
              }

              const rangeLabel =
                group.items.length > 1
                  ? `Câu ${firstQ.number_in_part} – Câu ${lastQ.number_in_part}`
                  : `Câu ${firstQ.number_in_part}`;

              return (
                <div
                  key={`ctx-group-${gIdx}`}
                  className="rounded-xl border border-sky-200/90 bg-white shadow-xs overflow-hidden"
                >
                  <div className="bg-sky-50/85 border-b border-sky-200/80 px-4 py-3 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-sky-800 bg-sky-100/90 border border-sky-200 px-2.5 py-0.5 rounded-md">
                        Dữ kiện chung · Phần {firstQ.part} · {rangeLabel}
                      </span>
                      <span className="text-[11px] font-medium text-sky-700">
                        {group.items.length} câu hỏi dùng chung ngữ liệu
                      </span>
                    </div>
                    <div className="text-sm text-slate-800 leading-relaxed">
                      <AzotaRichText text={group.context} assets={assets} />
                    </div>
                  </div>
                  <div className="divide-y divide-slate-200/80">
                    {group.items.map(({ item, index, stem }) =>
                      renderQuestionInner(item, index, stem)
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* RIGHT PANE: Azota Markup Editor with Line Numbers */}
        <div className="flex flex-col bg-white max-h-[calc(100vh-110px)]">
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/80">
            <span className="font-semibold text-slate-700">
              Định dạng TPEdu Markup (chỉnh sửa trực tiếp)
            </span>
            <span>
              {lineCount} dòng · {Object.keys(assets).length} hình ảnh / công thức
            </span>
          </div>

          <div className="flex-1 flex overflow-hidden relative">
            {/* Line Numbers Gutter */}
            <div
              aria-hidden
              className="w-12 bg-slate-50 border-r border-slate-200 py-3 px-2 text-right font-mono text-[12px] leading-6 text-slate-400 select-none overflow-hidden"
            >
              {Array.from({ length: Math.min(lineCount, 400) }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>

            {/* Editable Markup Textarea */}
            <textarea
              value={markup}
              onChange={(e) => setMarkup(e.target.value)}
              spellCheck={false}
              placeholder={`Tải file Word (.docx) ở thanh công cụ phía trên, hoặc dán nội dung đề thi vào đây...\n\nVí dụ:\n[!b:$PHẦN I.$] [!b:$Câu trắc nghiệm nhiều phương án lựa chọn.$]\nCâu 1. Công thức phân tử của glucose là\n\tA. C[!sub:$6$]H[!sub:$10$]O[!sub:$5$].\tB. C[!sub:$6$]H[!sub:$12$]O[!sub:$6$].`}
              className="flex-1 p-3 font-mono text-[12.5px] leading-6 text-slate-800 outline-none resize-none overflow-auto whitespace-pre"
            />
          </div>
        </div>
      </div>

      {/* Step 1 (Scoring) & Step 2 (Config) Publish Popup Modal */}
      {!isBankMode && showPublishModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-slate-800 text-base">
                    {publishStep === "scoring" ? "Phân bổ điểm" : "Cấu hình đề thi"}
                  </h3>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                    Bước {publishStep === "scoring" ? "1/2" : "2/2"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Đã nhận diện {parsed.summary.total} câu ({parsed.summary.part1} TN ·{" "}
                  {parsed.summary.part2} Đ/S · {parsed.summary.part3} TLN
                  {parsed.summary.part4 > 0 ? ` · ${parsed.summary.part4} TL` : ""}) · Tổng điểm:{" "}
                  <strong className="text-slate-700">{totalScorePoints}đ</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {publishStep === "scoring" ? (
              <>
                <div className="p-6 space-y-4 overflow-y-auto">
                  {error && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                      {error}
                    </div>
                  )}

                  {/* Mode Selector */}
                  <div>
                    <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-2">
                      <Calculator className="w-4 h-4 text-blue-600" />
                      <span>Chọn cách phân bổ điểm</span>
                    </label>
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setScoreMode("auto");
                          setError("");
                        }}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          scoreMode === "auto"
                            ? "border-blue-600 bg-blue-50/80 text-blue-950 ring-1 ring-blue-600"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <div className="text-xs font-bold">Mặc định (THPT)</div>
                        <div className="text-[11px] opacity-80 mt-0.5">
                          TN 0.25đ · Đ/S 1đ · TLN 0.25đ{parsed.summary.part4 > 0 ? " · TL 1đ" : ""}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setScoreMode("equal");
                          setError("");
                        }}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          scoreMode === "equal"
                            ? "border-blue-600 bg-blue-50/80 text-blue-950 ring-1 ring-blue-600"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <div className="text-xs font-bold">Chia đều thang 10</div>
                        <div className="text-[11px] opacity-80 mt-0.5">
                          Mỗi câu{" "}
                          {parsed.summary.total > 0
                            ? `${Math.round((10 / parsed.summary.total) * 100) / 100}đ`
                            : "0đ"}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setScoreMode("custom");
                          setError("");
                        }}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          scoreMode === "custom"
                            ? "border-blue-600 bg-blue-50/80 text-blue-950 ring-1 ring-blue-600"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <div className="text-xs font-bold">Tùy chỉnh điểm</div>
                        <div className="text-[11px] opacity-80 mt-0.5">
                          Chỉnh theo phần hoặc từng câu
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Custom Part-Level & Per-Question Controls */}
                  {scoreMode === "custom" && (
                    <div className="space-y-4">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                        <div className="text-xs font-bold text-slate-700">
                          Điểm mặc định theo từng phần
                        </div>
                        <div className="grid sm:grid-cols-3 gap-3">
                          {parsed.summary.part1 > 0 && (
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Phần I · TN ({parsed.summary.part1} câu)
                              </label>
                              <input
                                type="number"
                                step="0.05"
                                min="0.05"
                                value={partPoints.multiple_choice}
                                onChange={(e) =>
                                  applyPartPoints("multiple_choice", Number(e.target.value))
                                }
                                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                          )}
                          {parsed.summary.part2 > 0 && (
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Phần II · Đ/S ({parsed.summary.part2} câu)
                              </label>
                              <input
                                type="number"
                                step="0.05"
                                min="0.05"
                                value={partPoints.true_false}
                                onChange={(e) =>
                                  applyPartPoints("true_false", Number(e.target.value))
                                }
                                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                          )}
                          {parsed.summary.part3 > 0 && (
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Phần III · TLN ({parsed.summary.part3} câu)
                              </label>
                              <input
                                type="number"
                                step="0.05"
                                min="0.05"
                                value={partPoints.short_answer}
                                onChange={(e) =>
                                  applyPartPoints("short_answer", Number(e.target.value))
                                }
                                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                          )}
                          {parsed.summary.part4 > 0 && (
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Phần IV · Tự luận ({parsed.summary.part4} câu)
                              </label>
                              <input
                                type="number"
                                step="0.25"
                                min="0.05"
                                value={partPoints.essay}
                                onChange={(e) =>
                                  applyPartPoints("essay", Number(e.target.value))
                                }
                                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-slate-700">
                            Chi tiết điểm từng câu
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Có thể sửa riêng từng câu
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-1">
                          {effectiveQuestions.map((q, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                            >
                              <span className="text-xs font-medium text-slate-600 truncate">
                                Câu {idx + 1}{" "}
                                <span className="text-[10px] text-slate-400">
                                  ({q.part || "I"})
                                </span>
                              </span>
                              <input
                                type="number"
                                step="0.05"
                                min="0.05"
                                value={q.points}
                                onChange={(e) => {
                                  const v = Math.max(0, Number(e.target.value));
                                  setPointOverrides((prev) => ({
                                    ...prev,
                                    [idx]: Number.isFinite(v) ? v : 0,
                                  }));
                                }}
                                className="w-16 px-2 py-1 border border-slate-200 rounded-md text-xs font-semibold text-right text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Summary Banner */}
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                      Math.abs(totalScorePoints - 10) < 0.01
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-blue-50/70 border-blue-200 text-blue-900"
                    }`}
                  >
                    <div>
                      <div className="font-bold">
                        Tổng điểm phân bổ: {totalScorePoints} điểm
                      </div>
                      <div className="opacity-85 mt-0.5">
                        {Math.abs(totalScorePoints - 10) < 0.01
                          ? "Tổng điểm đã khớp chính xác thang điểm 10."
                          : "Khi chấm bài, hệ thống sẽ tự động quy đổi điểm về thang 10 theo tỉ lệ điểm từng câu."}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowPublishModal(false)}
                    className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const hasZero = effectiveQuestions.some((q) => !(Number(q.points) > 0));
                      if (hasZero) {
                        setError("Điểm của mỗi câu hỏi phải lớn hơn 0.");
                        return;
                      }
                      setError("");
                      setPublishStep("config");
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition cursor-pointer"
                  >
                    <span>Tiếp tục</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-6 space-y-4 overflow-y-auto">
                  {error && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                      {error}
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                      Tên bài thi *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="VD: Kiểm tra chương 2 - Hóa học 12"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <ExamClassroomScopePicker
                    classrooms={classrooms}
                    schoolClassrooms={schoolClassrooms}
                    canCreateSchoolExam={canCreateSchoolExam}
                    scope={scope}
                    targetGrade={targetGrade}
                    classroomIds={classroomIds}
                    subjectName={subjectName}
                    onChangeScope={setScope}
                    onChangeTargetGrade={setTargetGrade}
                    onChangeClassroomIds={setClassroomIds}
                    onChangeSubjectName={setSubjectName}
                  />

                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5">
                        <Clock className="w-4 h-4 text-blue-600" />
                        <span>Thời gian làm bài (phút)</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value)))}
                        className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5">
                        <Repeat className="w-4 h-4 text-blue-600" />
                        <span>Số lần nộp cho phép</span>
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={maxAttempts}
                        onChange={(e) =>
                          setMaxAttempts(Math.max(0, Math.floor(Number(e.target.value) || 0)))
                        }
                        className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {[
                          { label: "1 lần", val: 1 },
                          { label: "2 lần", val: 2 },
                          { label: "3 lần", val: 3 },
                          { label: "Không giới hạn", val: 0 },
                        ].map((preset) => (
                          <button
                            key={preset.val}
                            type="button"
                            onClick={() => setMaxAttempts(preset.val)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition cursor-pointer ${
                              maxAttempts === preset.val
                                ? "bg-blue-600 border-blue-600 text-white"
                                : "bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-300"
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Publish / Hide Exam Toggle */}
                  <div className="pt-1">
                    <label className="block text-sm font-semibold text-slate-700 mb-2">
                      Trạng thái hiển thị đề thi
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setIsPublished(true)}
                        className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                          isPublished
                            ? "border-emerald-500 bg-emerald-50/80 text-emerald-900 ring-1 ring-emerald-500"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                        <div>
                          <div className="text-xs font-bold">Bật đề thi</div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            HS nhìn thấy đề và tham gia làm bài
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsPublished(false)}
                        className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                          !isPublished
                            ? "border-slate-500 bg-slate-100 text-slate-900 ring-1 ring-slate-500"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-slate-600" />
                        <div>
                          <div className="text-xs font-bold">Tắt đề thi</div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            Ẩn hoàn toàn với HS đến khi GV bật
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Start Time & Deadline */}
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                          <Clock className="w-4 h-4 text-emerald-600" />
                          <span>Thời gian bắt đầu</span>
                        </label>
                        {startTime && (
                          <button
                            type="button"
                            onClick={() => setStartTime("")}
                            className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                      <input
                        type="datetime-local"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                      <p className="text-[11px] text-slate-400 mt-1">
                        Để trống = mở ngay. Nếu đặt giờ, HS chỉ làm được từ thời điểm này.
                      </p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                          <Clock className="w-4 h-4 text-rose-600" />
                          <span>Hạn kết thúc</span>
                        </label>
                        {dueDate && (
                          <button
                            type="button"
                            onClick={() => setDueDate("")}
                            className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                      <input
                        type="datetime-local"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                      <p className="text-[11px] text-slate-400 mt-1">
                        Để trống = không giới hạn. Qua giờ này HS không thể nộp bài.
                      </p>
                    </div>
                  </div>

                  {/* Show / Hide Results Toggle Card */}
                  <div className="pt-1">
                    <label className="block text-sm font-semibold text-slate-700 mb-2">
                      Hiển thị kết quả &amp; hướng dẫn giải cho học sinh
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowAnswers(1)}
                        className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                          showAnswers === 1
                            ? "border-emerald-500 bg-emerald-50/80 text-emerald-900 ring-1 ring-emerald-500"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <Eye className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                        <div>
                          <div className="text-xs font-bold">Bật kết quả &amp; HDG ngay</div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            HS thấy điểm, đáp án &amp; hướng dẫn giải ngay khi nộp
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowAnswers(3)}
                        className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                          showAnswers === 3
                            ? "border-blue-500 bg-blue-50/80 text-blue-950 ring-1 ring-blue-500"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <Clock className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                        <div>
                          <div className="text-xs font-bold">Mở HDG sau hạn nộp</div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            Hiện điểm ngay; tự động mở đáp án &amp; HDG sau hạn kết thúc
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowAnswers(2)}
                        className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                          showAnswers === 2
                            ? "border-blue-500 bg-blue-50/80 text-blue-950 ring-1 ring-blue-500"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <Award className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                        <div>
                          <div className="text-xs font-bold">Chỉ hiện điểm</div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            HS chỉ thấy điểm khi nộp, ẩn đáp án &amp; HDG
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowAnswers(0)}
                        className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                          showAnswers === 0
                            ? "border-amber-500 bg-amber-50/80 text-amber-950 ring-1 ring-amber-500"
                            : "border-slate-200 hover:border-slate-300 text-slate-600"
                        }`}
                      >
                        <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                        <div>
                          <div className="text-xs font-bold">Tắt kết quả</div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            Ẩn điểm, đáp án &amp; HDG đến khi GV mở
                          </div>
                        </div>
                      </button>
                    </div>
                    {showAnswers === 3 && !dueDate && (
                      <p className="text-[11px] text-blue-700 bg-blue-50/80 border border-blue-200 rounded-lg px-2.5 py-1.5 mt-2">
                        Lưu ý: Bạn chưa đặt <strong>Hạn kết thúc</strong> ở trên, nên đáp án &amp; hướng dẫn giải sẽ mở ngay sau khi học sinh nộp bài.
                      </p>
                    )}
                  </div>

                  {/* Shuffle Questions & Options Toggle Card */}
                  <div className="pt-1 space-y-2.5">
                    <button
                      type="button"
                      disabled={availableShuffleParts.length === 0}
                      onClick={() => {
                        setShuffleQuestions((prev) => {
                          const next = !prev;
                          if (next && effectiveShuffleParts.length === 0) {
                            setShuffleParts(availableShuffleParts.map((p) => p.key));
                          }
                          return next;
                        });
                      }}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition cursor-pointer disabled:opacity-50 ${
                        shuffleQuestions
                          ? "border-blue-500 bg-blue-50/80 text-blue-950 ring-1 ring-blue-500"
                          : "border-slate-200 hover:border-slate-300 text-slate-700"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <Shuffle
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            shuffleQuestions ? "text-blue-600" : "text-slate-400"
                          }`}
                        />
                        <div>
                          <div className="text-xs font-bold">
                            Trộn đề theo phần (câu hỏi &amp; đáp án trong từng phần)
                          </div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            {shuffleQuestions && effectiveShuffleParts.length > 0
                              ? `Đang chọn trộn: Phần ${effectiveShuffleParts.join(", ")} · Giữ nguyên thứ tự các phần`
                              : "Trộn ngẫu nhiên câu hỏi và đáp án trong các phần bạn chọn, giữ nguyên thứ tự Phần I → II → III"}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          shuffleQuestions
                            ? "bg-blue-600 justify-end"
                            : "bg-slate-300 justify-start"
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                      </span>
                    </button>

                    {shuffleQuestions && availableShuffleParts.length > 0 && (
                      <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-blue-900 uppercase tracking-wide">
                            Chọn phần muốn trộn
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setShuffleParts(availableShuffleParts.map((p) => p.key))
                            }
                            className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            Chọn tất cả
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {availableShuffleParts.map((part) => {
                            const active = effectiveShuffleParts.includes(part.key);
                            return (
                              <button
                                key={part.key}
                                type="button"
                                onClick={() => toggleShufflePart(part.key)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                                  active
                                    ? "bg-blue-600 border-blue-600 text-white shadow-2xs"
                                    : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                                }`}
                              >
                                <Check
                                  className={`w-3.5 h-3.5 ${
                                    active ? "opacity-100" : "opacity-25"
                                  }`}
                                />
                                <span>{part.label}</span>
                                <span
                                  className={`text-[10px] px-1.5 py-0.5 rounded ${
                                    active
                                      ? "bg-white/20 text-white"
                                      : "bg-slate-100 text-slate-500"
                                  }`}
                                >
                                  {part.count} câu
                                </span>
                              </button>
                            );
                          })}
                          {parsed.summary.part4 > 0 && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-slate-400 text-xs font-medium">
                              Phần IV · Tự luận (giữ nguyên)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-blue-800/80">
                          Các phần không được chọn sẽ giữ nguyên thứ tự câu hỏi và đáp án gốc. Các câu dùng chung dữ kiện trong Phần III luôn được giữ liền nhau.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setPublishStep("scoring");
                    }}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Quay lại phân bổ điểm</span>
                  </button>
                  <button
                    type="button"
                    disabled={publishing}
                    onClick={handlePublish}
                    className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white shadow-sm transition cursor-pointer"
                  >
                    {publishing ? "Đang xuất bản..." : "Xuất bản đề thi"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

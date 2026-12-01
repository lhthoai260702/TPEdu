"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import { parseAzotaMarkup, ParsedQuestion } from "@/lib/azota-markup";
import {
  Upload,
  FileText,
  CheckCircle2,
  Copy,
  Check,
  GraduationCap,
  ChevronLeft,
  Loader2,
  Sparkles,
  Eye,
  EyeOff,
  X,
  Clock,
  Users,
} from "lucide-react";

interface ClassroomOption {
  id: number;
  name: string;
}

interface DocxSplitEditorProps {
  classrooms: ClassroomOption[];
  onSwitchManual: () => void;
}

export default function DocxSplitEditor({
  classrooms,
  onSwitchManual,
}: DocxSplitEditorProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("Đề thi mới từ file Word");
  const [classroomIds, setClassroomIds] = useState<number[]>([]);
  const [durationMinutes, setDurationMinutes] = useState(50);
  const [showAnswers, setShowAnswers] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);

  function toggleClassroom(id: number) {
    setClassroomIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  const [markup, setMarkup] = useState("");
  const [assets, setAssets] = useState<Record<string, AssetItem>>({});
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [copiedMarkup, setCopiedMarkup] = useState(false);
  const [jumpTo, setJumpTo] = useState("1");

  const parsed = useMemo(() => {
    if (!markup.trim()) {
      return { questions: [] as ParsedQuestion[], summary: { total: 0, part1: 0, part2: 0, part3: 0 } };
    }
    return parseAzotaMarkup(markup);
  }, [markup]);

  const effectiveQuestions = useMemo(() => {
    return parsed.questions.map((q, idx) => ({
      ...q,
      correct_option: overrides[idx] !== undefined ? overrides[idx] : q.correct_option,
    }));
  }, [parsed.questions, overrides]);

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/exams/parse-docx", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể xử lý tệp .docx.");
      } else {
        setTitle(data.title || file.name.replace(/\.docx$/i, ""));
        setMarkup(data.markup || "");
        setAssets(data.assets || {});
        setOverrides({});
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
          description: `Đề gồm ${parsed.summary.part1} câu trắc nghiệm, ${parsed.summary.part2} câu đúng/sai, ${parsed.summary.part3} câu trả lời ngắn.`,
          classroom_ids: classroomIds,
          duration_minutes: durationMinutes,
          show_answers: showAnswers,
          raw_markup: markup,
          assets,
          questions: effectiveQuestions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể lưu đề thi.");
        setPublishing(false);
        return;
      }
      router.push(`/admin/exams/${data.exam.id}`);
    } catch {
      setError("Lỗi kết nối máy chủ.");
      setPublishing(false);
    }
  }

  const lineCount = markup ? markup.split("\n").length : 1;

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6fa]">
      {/* Azota-style Top Bar */}
      <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <Link
            href="/admin/exams"
            className="flex items-center gap-1.5 text-blue-700 font-bold text-base shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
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
          <button
            type="button"
            onClick={onSwitchManual}
            className="hidden md:inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
          >
            Soạn thủ công
          </button>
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
              setShowPublishModal(true);
            }}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
          >
            Tiếp tục
          </button>
        </div>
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
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              {parsed.summary.total} câu ({parsed.summary.part1} TN · {parsed.summary.part2} Đ/S ·{" "}
              {parsed.summary.part3} TLN)
            </span>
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
                Phần I / II / III, nhận diện bảng Đáp án và Hướng dẫn giải.
              </p>
              <span className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold shadow-sm">
                <FileText className="w-4 h-4" />
                Chọn tệp .docx từ máy tính
              </span>
            </div>
          ) : (
            effectiveQuestions.map((q, idx) => (
              <div
                key={idx}
                id={`preview-q-${idx + 1}`}
                className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-4 space-y-3"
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
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {q.question_type === "multiple_choice"
                      ? "Trắc nghiệm nhiều lựa chọn"
                      : q.question_type === "true_false"
                      ? "Trắc nghiệm Đ/S"
                      : "Trả lời ngắn"}
                  </span>
                </div>

                {/* Question Stem */}
                <div className="text-sm text-slate-800 leading-relaxed">
                  <AzotaRichText text={q.content} assets={assets} />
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
                  <div className="flex items-center gap-2 bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
                    <span className="text-xs font-bold text-emerald-800 shrink-0">Đáp án đúng:</span>
                    <input
                      type="text"
                      value={q.correct_option}
                      onChange={(e) =>
                        setOverrides((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      placeholder="Nhập đáp án ngắn (VD: 26 hoặc 68,4)"
                      className="flex-1 bg-white px-2.5 py-1 rounded border border-emerald-300 text-sm font-bold text-emerald-900 outline-none"
                    />
                  </div>
                )}

                {/* Explanation Section */}
                {q.explanation && (
                  <div className="pt-2">
                    <div className="flex items-center gap-2 my-2">
                      <div className="h-px flex-1 bg-amber-200" />
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                        Hướng dẫn giải
                      </span>
                      <div className="h-px flex-1 bg-amber-200" />
                    </div>
                    <div className="text-xs text-slate-600 bg-amber-50/40 rounded-lg p-3 leading-relaxed">
                      <AzotaRichText text={q.explanation} assets={assets} />
                    </div>
                  </div>
                )}
              </div>
            ))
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

      {/* Step 2: Configuration & Publish Popup Modal */}
      {showPublishModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Cấu hình đề thi</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Đã nhận diện {parsed.summary.total} câu ({parsed.summary.part1} TN ·{" "}
                  {parsed.summary.part2} Đ/S · {parsed.summary.part3} TLN)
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

            <div className="p-6 space-y-4">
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

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                    <Users className="w-4 h-4 text-blue-600" />
                    <span>
                      Lớp thi{" "}
                      {classroomIds.length > 0 ? (
                        <span className="text-blue-600">({classroomIds.length} lớp)</span>
                      ) : (
                        <span className="text-slate-400 font-normal">(Giao tự do)</span>
                      )}
                    </span>
                  </label>
                  {classrooms.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setClassroomIds(
                          classroomIds.length === classrooms.length
                            ? []
                            : classrooms.map((c) => c.id)
                        )
                      }
                      className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                    >
                      {classroomIds.length === classrooms.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                    </button>
                  )}
                </div>
                {classrooms.length === 0 ? (
                  <div className="text-xs text-slate-400 p-3 rounded-xl border border-dashed border-slate-200">
                    Chưa có lớp học nào. Đề sẽ được giao tự do qua link.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50/50 max-h-32 overflow-y-auto">
                    {classrooms.map((c) => {
                      const selected = classroomIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleClassroom(c.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                            selected
                              ? "bg-blue-600 border-blue-600 text-white shadow-2xs"
                              : "bg-white border-slate-200 text-slate-700 hover:border-blue-300"
                          }`}
                        >
                          {selected && <Check className="w-3.5 h-3.5" />}
                          <span>{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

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

              {/* Show / Hide Results Toggle Card */}
              <div className="pt-1">
                <label className="block text-sm font-semibold text-slate-700 mb-2">
                  Hiển thị kết quả cho học sinh
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAnswers(true)}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                      showAnswers
                        ? "border-emerald-500 bg-emerald-50/80 text-emerald-900 ring-1 ring-emerald-500"
                        : "border-slate-200 hover:border-slate-300 text-slate-600"
                    }`}
                  >
                    <Eye className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <div>
                      <div className="text-xs font-bold">Bật kết quả</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        HS thấy điểm &amp; đáp án ngay khi nộp
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAnswers(false)}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                      !showAnswers
                        ? "border-amber-500 bg-amber-50/80 text-amber-950 ring-1 ring-amber-500"
                        : "border-slate-200 hover:border-slate-300 text-slate-600"
                    }`}
                  >
                    <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <div className="text-xs font-bold">Tắt kết quả</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        Ẩn điểm &amp; đáp án đến khi GV mở
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
              >
                Quay lại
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
          </div>
        </div>
      )}
    </div>
  );
}

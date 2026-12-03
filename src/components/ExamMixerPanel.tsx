"use client";

import { useMemo, useRef, useState } from "react";
import {
  Upload,
  FileText,
  Shuffle,
  Download,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileSpreadsheet,
  FileCheck2,
  Package,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Info,
  X,
  Dices,
} from "lucide-react";
import type { ParsedExamPreview, ExamMixFormat } from "@/lib/docx-exam-mixer";

type CodeMode = "3_digits" | "4_digits" | "custom";

function generateSequentialCodes(count: number, start: number, digits: 3 | 4): string[] {
  const safeCount = Math.max(1, Math.min(50, count));
  const codes: string[] = [];
  for (let i = 0; i < safeCount; i++) {
    codes.push(String(start + i).padStart(digits, "0"));
  }
  return codes;
}

function generateRandomCodes(count: number, digits: 3 | 4): string[] {
  const safeCount = Math.max(1, Math.min(50, count));
  const min = digits === 3 ? 101 : 1001;
  const max = digits === 3 ? 999 : 9999;
  const set = new Set<string>();
  while (set.size < safeCount) {
    const n = Math.floor(Math.random() * (max - min + 1)) + min;
    set.add(String(n));
  }
  return [...set].sort();
}

function getDefaultAcademicYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return month >= 8 ? `${year} - ${year + 1}` : `${year - 1} - ${year}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ExamMixerPanel() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Upload & Parse state
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedExamPreview | null>(null);
  const [showQuestionsPreview, setShowQuestionsPreview] = useState(false);

  // Configuration state
  const [examFormat, setExamFormat] = useState<ExamMixFormat>("grade_12");
  const [examCount, setExamCount] = useState<number>(4);
  const [codeMode, setCodeMode] = useState<CodeMode>("3_digits");
  const [threeDigitCodes, setThreeDigitCodes] = useState<string[]>(() =>
    generateSequentialCodes(4, 101, 3)
  );
  const [fourDigitCodes, setFourDigitCodes] = useState<string[]>(() =>
    generateSequentialCodes(4, 1001, 4)
  );
  const [customCodes, setCustomCodes] = useState<string[]>(["101", "102", "103", "104"]);

  const [department, setDepartment] = useState("");
  const [school, setSchool] = useState("");
  const [examName, setExamName] = useState("");
  const [academicYear, setAcademicYear] = useState(() => getDefaultAcademicYear());
  const [subject, setSubject] = useState("");
  const [duration, setDuration] = useState("45");

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  const activeExamCodes = useMemo(() => {
    if (codeMode === "3_digits") return threeDigitCodes.slice(0, examCount);
    if (codeMode === "4_digits") return fourDigitCodes.slice(0, examCount);
    return customCodes.slice(0, examCount);
  }, [codeMode, threeDigitCodes, fourDigitCodes, customCodes, examCount]);

  const codeValidationError = useMemo(() => {
    const trimmed = activeExamCodes.map((c) => c.trim());
    if (trimmed.some((c) => !c)) {
      return "Vui lòng nhập đầy đủ tất cả các mã đề.";
    }
    const lowerSet = new Set(trimmed.map((c) => c.toLowerCase()));
    if (lowerSet.size !== trimmed.length) {
      return "Các mã đề bị trùng nhau. Vui lòng kiểm tra lại.";
    }
    return null;
  }, [activeExamCodes]);

  function handleExamCountChange(nextVal: number) {
    const clamped = Math.max(1, Math.min(50, Number.isNaN(nextVal) ? 1 : nextVal));
    setExamCount(clamped);

    setThreeDigitCodes((prev) => {
      if (prev.length >= clamped) return prev.slice(0, clamped);
      const next = [...prev];
      let cursor = Number(prev[prev.length - 1]) || 100;
      while (next.length < clamped) {
        cursor += 1;
        const candidate = String(cursor).padStart(3, "0");
        if (!next.includes(candidate)) next.push(candidate);
      }
      return next;
    });

    setFourDigitCodes((prev) => {
      if (prev.length >= clamped) return prev.slice(0, clamped);
      const next = [...prev];
      let cursor = Number(prev[prev.length - 1]) || 1000;
      while (next.length < clamped) {
        cursor += 1;
        const candidate = String(cursor).padStart(4, "0");
        if (!next.includes(candidate)) next.push(candidate);
      }
      return next;
    });

    setCustomCodes((prev) => {
      if (prev.length >= clamped) return prev.slice(0, clamped);
      const next = [...prev];
      let cursor = Number(prev[prev.length - 1]) || 100;
      while (next.length < clamped) {
        cursor += 1;
        next.push(String(cursor));
      }
      return next;
    });
  }

  function handleRandomizeAutoCodes() {
    if (codeMode === "3_digits") {
      setThreeDigitCodes(generateRandomCodes(examCount, 3));
    } else if (codeMode === "4_digits") {
      setFourDigitCodes(generateRandomCodes(examCount, 4));
    }
  }

  function handleResetSequentialCodes() {
    if (codeMode === "3_digits") {
      setThreeDigitCodes(generateSequentialCodes(examCount, 101, 3));
    } else if (codeMode === "4_digits") {
      setFourDigitCodes(generateSequentialCodes(examCount, 1001, 4));
    }
  }

  function handleCustomCodeChange(index: number, value: string) {
    setCustomCodes((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }

  async function processUploadedFile(selected: File) {
    if (!selected.name.toLowerCase().endsWith(".docx")) {
      setParseError("Chỉ hỗ trợ tệp Word định dạng .docx.");
      return;
    }

    setFile(selected);
    setParseError(null);
    setExportError(null);
    setExportSuccess(null);
    setPreview(null);
    setParsing(true);

    try {
      const formData = new FormData();
      formData.append("file", selected);

      const res = await fetch("/api/exam-mixer/parse", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể đọc nội dung tệp Word.");
      }

      const parsedPreview = data.preview as ParsedExamPreview;
      setPreview(parsedPreview);
      setExamFormat(parsedPreview.detectedFormat || (parsedPreview.counts?.essay > 0 ? "grade_10_11" : "grade_12"));
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Lỗi đọc tệp Word.");
      setFile(null);
    } finally {
      setParsing(false);
    }
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) {
      processUploadedFile(f);
    }
    e.target.value = "";
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      processUploadedFile(f);
    }
  }

  function handleClearFile() {
    setFile(null);
    setPreview(null);
    setParseError(null);
    setExportError(null);
    setExportSuccess(null);
    setShowQuestionsPreview(false);
  }

  async function handleExportZip() {
    if (!file || !preview) return;
    if (codeValidationError) {
      setExportError(codeValidationError);
      return;
    }

    setExporting(true);
    setExportError(null);
    setExportSuccess(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append(
        "metadata",
        JSON.stringify({
          department: department.trim(),
          school: school.trim(),
          examName: examName.trim(),
          academicYear: academicYear.trim(),
          subject: subject.trim(),
          duration: duration.trim(),
          examCodes: activeExamCodes.map((c) => c.trim()),
          format: examFormat,
        })
      );

      const res = await fetch("/api/exam-mixer/export", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Xuất bộ đề thi thất bại.");
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const fileMatch = disposition.match(/filename="([^"]+)"/i);
      const downloadName = fileMatch?.[1] || `Bo_de_tron_${activeExamCodes.length}_ma.zip`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      const excelLabel =
        examFormat === "english"
          ? "file Excel đáp án Tiếng Anh (kèm sheet QM 2025)"
          : examFormat === "grade_10_11"
          ? "file Excel đáp án Hóa 10-11 (kèm Phần IV Tự luận)"
          : "file Excel đáp án QM 2025";
      setExportSuccess(
        `Đã xuất thành công ${downloadName} gồm đề gốc, ${activeExamCodes.length} mã đề trộn, ${excelLabel} và phiếu trả lời trắc nghiệm A4.`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Có lỗi xảy ra khi xuất file ZIP.");
    } finally {
      setExporting(false);
    }
  }

  const previewDurationText = useMemo(() => {
    const d = duration.trim();
    if (!d) return "Thời gian làm bài: ___ phút";
    return /phút|giờ|tiết/i.test(d) ? `Thời gian làm bài: ${d}` : `Thời gian làm bài: ${d} phút`;
  }, [duration]);

  return (
      <div className="space-y-6">
        {/* Intro Banner */}
        <div className="bg-gradient-to-r from-[#172554] via-blue-900 to-indigo-900 rounded-2xl p-6 text-white shadow-lg">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Shuffle className="w-6 h-6 text-blue-200" />
              </div>
              <div>
                <h2 className="text-xl font-bold tracking-tight">Trộn đề thi in giấy</h2>
                <p className="text-sm text-blue-100/90 mt-1 max-w-2xl">
                  Tải lên 1 tệp đề gốc (.docx) để tự động trộn thành nhiều mã đề giữ nguyên công thức
                  toán/hóa, hình ảnh, bảng biểu và xuất trọn bộ ZIP gồm đề gốc, các mã đề trộn, file
                  Excel đáp án QM 2025 và phiếu trả lời trắc nghiệm A4.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Step 1: Upload DOCX */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                1
              </span>
              <h3 className="text-base font-bold text-slate-800">Tải lên đề thi gốc (.docx)</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/templates/de-mau.docx"
                download="de-mau-hoa-12.docx"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition"
                title="Tải tệp Word đề mẫu Hóa 12 (3 phần trắc nghiệm chuẩn THPT 2025)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Đề mẫu Hóa 12</span>
              </a>
              <a
                href="/templates/de-mau-10-11.docx"
                download="de-mau-hoa-10-11.docx"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition"
                title="Tải tệp Word đề mẫu Hóa 10-11 (4 phần gồm Trắc nghiệm, Đúng/Sai, Trả lời ngắn và Tự luận)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Đề mẫu Hóa 10-11</span>
              </a>
              <a
                href="/templates/de-mau-tieng-anh.docx"
                download="de-mau-tieng-anh.docx"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
                title="Tải tệp Word đề mẫu Tiếng Anh (YoungMix: Question 1..40, đoạn văn điền khuyết, đọc hiểu)"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Đề mẫu Tiếng Anh</span>
              </a>
              {file && (
                <button
                  type="button"
                  onClick={handleClearFile}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Chọn tệp khác
                </button>
              )}
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".docx"
            onChange={handleFileInputChange}
            className="hidden"
          />

          {!file ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition ${
                isDragging
                  ? "border-blue-500 bg-blue-50/70"
                  : "border-slate-300 hover:border-blue-400 hover:bg-slate-50/80"
              }`}
            >
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <Upload className="w-7 h-7" />
              </div>
              <p className="text-base font-semibold text-slate-800">
                Kéo thả tệp Word (.docx) đề gốc vào đây hoặc bấm để chọn tệp
              </p>
              <p className="text-xs text-slate-500 mt-1.5">
                Hỗ trợ đề Hóa 12 (3 phần TN), đề Hóa 10-11 (thêm Phần IV Tự luận &lt;g4&gt;) và đề
                Tiếng Anh (Question 1..40, &lt;g2&gt;/&lt;g3&gt;/&lt;#g0&gt;) — tối đa 25MB
              </p>
              <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium shadow-sm hover:bg-blue-700 transition">
                <FileText className="w-4 h-4" />
                Chọn tệp đề gốc (.docx)
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Uploaded File Card */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-blue-50/60 border border-blue-200/80">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                    {parsing ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <FileText className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-800 truncate">{file.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {formatFileSize(file.size)}
                      {parsing && " · Đang phân tích cấu trúc đề thi..."}
                      {preview && ` · Đã nhận diện ${preview.totalQuestions} câu hỏi`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={parsing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Đổi tệp
                </button>
              </div>

              {/* Parse Summary */}
              {preview && (
                <div className="space-y-3">
                  <div
                    className={`grid grid-cols-2 ${
                      preview.counts.essay > 0 ? "md:grid-cols-5" : "md:grid-cols-4"
                    } gap-3`}
                  >
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="text-xs text-slate-500 font-medium">Tổng số câu</div>
                      <div className="text-2xl font-bold text-slate-800 mt-0.5">
                        {preview.totalQuestions}
                      </div>
                    </div>
                    <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5">
                      <div className="text-xs text-blue-700 font-medium">Phần I · Trắc nghiệm</div>
                      <div className="text-2xl font-bold text-blue-800 mt-0.5">
                        {preview.counts.multiple_choice}
                      </div>
                    </div>
                    <div className="rounded-xl border border-purple-100 bg-purple-50/50 p-3.5">
                      <div className="text-xs text-purple-700 font-medium">Phần II · Đúng / Sai</div>
                      <div className="text-2xl font-bold text-purple-800 mt-0.5">
                        {preview.counts.true_false}
                      </div>
                    </div>
                    <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                      <div className="text-xs text-emerald-700 font-medium">
                        Phần III · Trả lời ngắn
                      </div>
                      <div className="text-2xl font-bold text-emerald-800 mt-0.5">
                        {preview.counts.short_answer}
                      </div>
                    </div>
                    {preview.counts.essay > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                        <div className="text-xs text-amber-800 font-medium">
                          Phần IV · Tự luận
                        </div>
                        <div className="text-2xl font-bold text-amber-900 mt-0.5">
                          {preview.counts.essay}
                        </div>
                      </div>
                    )}
                  </div>

                  {preview.warnings.length > 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                      <div className="flex items-center gap-2 font-semibold mb-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Lưu ý khi đọc đề gốc ({preview.warnings.length})</span>
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-xs text-amber-800">
                        {preview.warnings.slice(0, 8).map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                        {preview.warnings.length > 8 && (
                          <li>... và {preview.warnings.length - 8} cảnh báo khác.</li>
                        )}
                      </ul>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-800">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Đã nhận diện đầy đủ cấu trúc và đáp án cho toàn bộ {preview.totalQuestions} câu
                        hỏi. Công thức và hình ảnh sẽ được giữ nguyên khi trộn.
                      </span>
                    </div>
                  )}

                  {/* Collapsible Questions & Answers Preview */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowQuestionsPreview((v) => !v)}
                      className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between text-xs font-semibold text-slate-700 transition cursor-pointer"
                    >
                      <span>Xem chi tiết câu hỏi &amp; đáp án gốc đã nhận diện</span>
                      {showQuestionsPreview ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                    </button>

                    {showQuestionsPreview && (
                      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 bg-white">
                        {preview.parts.map((part) => (
                          <div key={part.index} className="p-4">
                            <div className="text-xs font-bold text-blue-800 mb-2">
                              {part.title} ({part.questionCount} câu)
                            </div>
                            <div className="space-y-1.5">
                              {preview.questions
                                .filter((q) => q.partIndex === part.index)
                                .map((q) => (
                                  <div
                                    key={`${q.partIndex}-${q.number}`}
                                    className={`flex items-start justify-between gap-3 rounded-lg px-3 py-2 text-xs ${
                                      q.hasWarning
                                        ? "bg-amber-50 border border-amber-200"
                                        : "bg-slate-50/80"
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1 text-slate-700">
                                      <span className="font-bold text-slate-900">
                                        Câu {q.number}.{" "}
                                      </span>
                                      <span className="line-clamp-1">{q.stemPreview}</span>
                                    </div>
                                    <span
                                      className={`shrink-0 px-2 py-0.5 rounded-md font-bold ${
                                        q.hasWarning
                                          ? "bg-amber-200 text-amber-900"
                                          : "bg-emerald-100 text-emerald-800"
                                      }`}
                                    >
                                      ĐA: {q.answerSummary}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {parseError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Quick Format Guide */}
          {!preview && (
            <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-xs text-slate-600 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Info className="w-4 h-4 text-blue-600" />
                <span>Quy ước định dạng đề gốc (.docx)</span>
              </div>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <strong>Phần I (Nhiều lựa chọn):</strong> Gạch chân đáp án đúng tại nhãn{" "}
                  <code className="px-1 py-0.5 bg-white border rounded underline font-bold">A.</code>{" "}
                  hoặc <code className="px-1 py-0.5 bg-white border rounded underline font-bold">B.</code>{" "}
                  / <code className="px-1 py-0.5 bg-white border rounded underline font-bold">C.</code>{" "}
                  / <code className="px-1 py-0.5 bg-white border rounded underline font-bold">D.</code>.
                </li>
                <li>
                  <strong>Phần II (Đúng/Sai):</strong> Gạch chân các ý đúng tại nhãn{" "}
                  <code className="px-1 py-0.5 bg-white border rounded underline font-bold">a)</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded underline font-bold">b)</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded underline font-bold">c)</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded underline font-bold">d)</code>{" "}
                  (ý không gạch chân là Sai).
                </li>
                <li>
                  <strong>Phần III (Trả lời ngắn):</strong> Ghi đáp án ngay dưới câu hỏi theo dạng{" "}
                  <code className="px-1 py-0.5 bg-white border rounded font-semibold">A. 24</code> hoặc{" "}
                  <code className="px-1 py-0.5 bg-white border rounded font-semibold">Đáp án: 3,1</code>{" "}
                  (tự động ẩn khi xuất đề in cho học sinh).
                </li>
                <li>
                  <strong>Phần IV (Tự luận - Mẫu Hóa 10-11):</strong> Dùng thẻ nhóm{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">&lt;g4&gt;</code> và tiêu đề{" "}
                  <code className="px-1 py-0.5 bg-white border rounded font-semibold">PHẦN IV. Tự luận</code>{" "}
                  (giữ nguyên thứ tự câu hỏi tự luận khi trộn đề).
                </li>
                <li>
                  <strong>Đề Tiếng Anh (Mẫu YoungMix):</strong> Dùng{" "}
                  <code className="px-1 py-0.5 bg-white border rounded font-semibold">Question 1.</code>{" "}
                  … <code className="px-1 py-0.5 bg-white border rounded font-semibold">Question 40.</code>, tô màu đỏ đáp án đúng, hỗ trợ nhóm{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">&lt;g2&gt;</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">&lt;g3&gt;</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">&lt;#g0&gt;</code> và ký hiệu điền khuyết{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">###s</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">###e</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">(####)</code>.
                </li>
                <li>
                  Hỗ trợ thẻ nhóm trộn <code className="px-1 py-0.5 bg-white border rounded">&lt;g3&gt;</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">&lt;g1&gt;</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">&lt;g2&gt;</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">&lt;g0&gt;</code>,{" "}
                  <code className="px-1 py-0.5 bg-white border rounded">&lt;g4&gt;</code> và giữ nguyên
                  toàn bộ công thức MathType, Equation, bảng biểu, hình ảnh.
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* Step 2 & 3: Exam Info Form + Live Header Preview + Export */}
        {preview && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Form */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-6">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <h3 className="text-base font-bold text-slate-800">Thông tin đề thi &amp; cấu hình trộn</h3>
              </div>

              {/* Chọn định dạng đề & mẫu Excel đáp án */}
              <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800">
                    Định dạng đề &amp; mẫu file Excel đáp án
                  </label>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-700">
                    Tự nhận diện:{" "}
                    {preview.detectedFormat === "english"
                      ? "Tiếng Anh"
                      : preview.detectedFormat === "grade_10_11"
                      ? "Hóa 10-11"
                      : "Hóa 12"}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setExamFormat("grade_12")}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      examFormat === "grade_12"
                        ? "border-blue-600 bg-white ring-2 ring-blue-500/20 shadow-xs"
                        : "border-slate-200 bg-white/70 hover:border-blue-300"
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">Hóa 12 (THPT 2025)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Xuất <code className="font-semibold text-blue-700">Dap_an_excel_app_QM_2025.xlsx</code>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExamFormat("grade_10_11")}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      examFormat === "grade_10_11"
                        ? "border-indigo-600 bg-white ring-2 ring-indigo-500/20 shadow-xs"
                        : "border-slate-200 bg-white/70 hover:border-indigo-300"
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">Hóa 10-11 (Tự luận)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Xuất <code className="font-semibold text-indigo-700">Dap_an_de_thi_10_11.xlsx</code>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExamFormat("english")}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      examFormat === "english"
                        ? "border-emerald-600 bg-white ring-2 ring-emerald-500/20 shadow-xs"
                        : "border-slate-200 bg-white/70 hover:border-emerald-300"
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">Tiếng Anh (YoungMix)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Xuất <code className="font-semibold text-emerald-700">Dap_an_de_thi_Tieng_Anh.xlsx</code>
                    </div>
                  </button>
                </div>
              </div>

              {/* Số lượng đề & Mã đề */}
              <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Số lượng đề cần trộn <span className="text-red-500">*</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={examCount}
                        onChange={(e) => handleExamCountChange(parseInt(e.target.value, 10))}
                        className="w-24 px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <div className="flex items-center gap-1">
                        {[2, 4, 6, 8].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => handleExamCountChange(n)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                              examCount === n
                                ? "bg-blue-600 text-white"
                                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Kiểu mã đề <span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
                      {(
                        [
                          { id: "3_digits", label: "3 số" },
                          { id: "4_digits", label: "4 số" },
                          { id: "custom", label: "Tự tuỳ chỉnh" },
                        ] as Array<{ id: CodeMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCodeMode(opt.id)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            codeMode === opt.id
                              ? "bg-blue-600 text-white shadow-sm"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Exam Codes Preview or Custom Inputs */}
                {codeMode !== "custom" ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">
                        Danh sách mã đề sẽ tạo ({activeExamCodes.length} mã):
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleResetSequentialCodes}
                          className="text-xs font-medium text-slate-600 hover:text-blue-600 transition cursor-pointer"
                        >
                          Liên tiếp
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={handleRandomizeAutoCodes}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 transition cursor-pointer"
                        >
                          <Dices className="w-3.5 h-3.5" />
                          Ngẫu nhiên
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {activeExamCodes.map((code, idx) => (
                        <span
                          key={`${code}-${idx}`}
                          className="px-3 py-1 rounded-lg bg-white border border-blue-200 text-xs font-bold text-blue-800 shadow-xs"
                        >
                          Mã đề {code}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-600">
                      Nhập mã đề tuỳ chỉnh cho {examCount} đề:
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {activeExamCodes.map((code, idx) => (
                        <div key={idx} className="relative">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400">
                            #{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={code}
                            onChange={(e) => handleCustomCodeChange(idx, e.target.value)}
                            placeholder={`VD: ${101 + idx}`}
                            maxLength={12}
                            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {codeValidationError && (
                  <p className="text-xs font-medium text-red-600 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {codeValidationError}
                  </p>
                )}
              </div>

              {/* Header metadata fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Sở / Phòng GD
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="VD: SỞ GD&ĐT TP. ĐÀ NẴNG"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Trường
                  </label>
                  <input
                    type="text"
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                    placeholder="VD: TRƯỜNG THPT PHAN CHÂU TRINH"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kì kiểm tra
                  </label>
                  <input
                    type="text"
                    value={examName}
                    onChange={(e) => setExamName(e.target.value)}
                    placeholder="VD: KIỂM TRA HỌC KỲ I"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Năm học <span className="text-slate-400 font-normal">(tuỳ chọn)</span>
                  </label>
                  <input
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    placeholder="VD: 2026 - 2027"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Môn học
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="VD: HÓA HỌC 12"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Thời gian làm bài
                  </label>
                  <input
                    type="text"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    placeholder="VD: 45 hoặc 45 phút"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Right: Live Header Preview + Export Package Summary */}
            <div className="lg:col-span-5 space-y-6">
              {/* Paper Header Live Preview */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Xem trước đầu trang đề in
                </div>
                <div
                  className="rounded-xl border border-slate-300 bg-white p-4 shadow-inner text-slate-900"
                  style={{ fontFamily: '"Times New Roman", Times, serif' }}
                >
                  <div className="grid grid-cols-2 gap-3 text-center text-[11px] leading-snug">
                    <div>
                      <div className="uppercase">
                        {department.trim() || "SỞ GD&ĐT ..."}
                      </div>
                      <div className="font-bold uppercase">
                        {school.trim() || "TRƯỜNG ..."}
                      </div>
                      <div className="my-0.5 text-slate-500">--------------------</div>
                      <div className="italic">(Đề thi có ___ trang)</div>
                    </div>
                    <div>
                      <div className="font-bold uppercase">
                        {examName.trim() || "KIỂM TRA ĐỊNH KỲ"}
                      </div>
                      {academicYear.trim() && (
                        <div className="font-bold uppercase">
                          {academicYear.trim().toUpperCase().startsWith("NĂM HỌC")
                            ? academicYear.trim().toUpperCase()
                            : `NĂM HỌC ${academicYear.trim().toUpperCase()}`}
                        </div>
                      )}
                      <div className="font-bold uppercase">
                        MÔN: {subject.trim() || "__________________"}
                      </div>
                      <div className="italic">{previewDurationText}</div>
                      <div className="italic">(không kể thời gian phát đề)</div>
                    </div>
                  </div>
                  <div className="mt-3 pt-2 border-b-2 border-slate-900 pb-1.5 flex items-center justify-between text-[10.5px] gap-2">
                    <span className="truncate">Họ và tên: .........................................</span>
                    <span className="shrink-0">SBD: .......</span>
                    <span className="font-bold shrink-0">
                      Mã đề {activeExamCodes[0]?.trim() || "101"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Export Box */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center">
                    3
                  </span>
                  <h3 className="text-base font-bold text-slate-800">Xuất bộ đề thi (.zip)</h3>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2 text-xs text-slate-700">
                  <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-blue-600" />
                    <span>Nội dung tệp ZIP xuất ra ({activeExamCodes.length + 3} tệp):</span>
                  </div>
                  <ul className="space-y-1.5 pl-1">
                    <li className="flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>
                        <code className="font-semibold">De_goc.docx</code> (Đề gốc chuẩn hoá - Mã đề
                        000)
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Shuffle className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>
                        <code className="font-semibold">
                          Ma_de_{activeExamCodes[0]?.trim() || "101"}.docx
                        </code>
                        {activeExamCodes.length > 1
                          ? ` … (${activeExamCodes.length} mã đề đã trộn)`
                          : " (1 mã đề đã trộn)"}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>
                        {examFormat === "english" ? (
                          <>
                            <code className="font-semibold">Dap_an_de_thi_Tieng_Anh.xlsx</code>{" "}
                            (Bảng đáp án Tiếng Anh Q1–Q40 &amp; sheet QM 2025)
                          </>
                        ) : examFormat === "grade_10_11" ? (
                          <>
                            <code className="font-semibold">Dap_an_de_thi_10_11.xlsx</code> (Bảng
                            đáp án Hóa 10-11 gồm 4 phần, sheet QM 2025 &amp; danh sách Tự luận)
                          </>
                        ) : (
                          <>
                            <code className="font-semibold">Dap_an_excel_app_QM_2025.xlsx</code>{" "}
                            (Bảng đáp án chuẩn chấm QM 2025)
                          </>
                        )}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <FileCheck2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span>
                        <code className="font-semibold">QM_2025_A4_Ky-kiem-tra.pdf</code> (Phiếu trả
                        lời trắc nghiệm A4)
                      </span>
                    </li>
                  </ul>
                </div>

                {exportError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{exportError}</span>
                  </div>
                )}

                {exportSuccess && (
                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{exportSuccess}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleExportZip}
                  disabled={exporting || Boolean(codeValidationError)}
                  className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 transition cursor-pointer"
                >
                  {exporting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang trộn đề &amp; đóng gói ZIP...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Xuất bộ đề thi (.zip)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );
}

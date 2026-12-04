"use client";

import { useMemo, useRef, useState } from "react";
import {
  ScanLine,
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Trash2,
  Download,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  X,
  Image as ImageIcon,
  Info,
} from "lucide-react";
import {
  DEFAULT_SCORING_CONFIG,
  OMR_TEMPLATES,
  exportGradesToExcel,
  generateDemoFilledSheetFile,
  getOmrTemplate,
  gradeSheetImageFile,
  parseQm2025AnswerKeyExcel,
  rerenderOverlayFromWarped,
  scoreOmrAnswers,
  type GradedSheetResult,
  type OmrDetectedAnswers,
  type OmrTemplateId,
  type ParsedAnswerKeyBook,
  type ScoringConfig,
} from "@/lib/omr-qm2025";

export default function OmrGraderPanel() {
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const imagesInputRef = useRef<HTMLInputElement | null>(null);

  // Selected answer sheet template
  const [selectedTemplateId, setSelectedTemplateId] = useState<OmrTemplateId>("qm_2025");
  const selectedTemplate = useMemo(
    () => getOmrTemplate(selectedTemplateId),
    [selectedTemplateId]
  );

  // Answer key & config
  const [excelName, setExcelName] = useState<string | null>(null);
  const [keyBook, setKeyBook] = useState<ParsedAnswerKeyBook | null>(null);
  const [excelError, setExcelError] = useState<string | null>(null);
  const [config, setConfig] = useState<ScoringConfig>(DEFAULT_SCORING_CONFIG);
  const [showSettings, setShowSettings] = useState(false);

  // Grading state
  const [results, setResults] = useState<GradedSheetResult[]>([]);
  const [gradingProgress, setGradingProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [isDraggingImages, setIsDraggingImages] = useState(false);

  // Review modal state
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [showCleanImage, setShowCleanImage] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "warnings">("all");

  const reviewingResult = useMemo(
    () => results.find((r) => r.id === reviewId) || null,
    [results, reviewId]
  );

  const stats = useMemo(() => {
    if (results.length === 0) {
      return { count: 0, avg: 0, max: 0, min: 0, warnings: 0 };
    }
    const scores = results.map((r) => r.score.totalScore);
    const sum = scores.reduce((a, b) => a + b, 0);
    const warnings = results.filter((r) => r.detected.warnings.length > 0).length;
    return {
      count: results.length,
      avg: Math.round((sum / results.length) * 100) / 100,
      max: Math.max(...scores),
      min: Math.min(...scores),
      warnings,
    };
  }, [results]);

  const filteredResults = useMemo(() => {
    if (filterMode === "warnings") {
      return results.filter((r) => r.detected.warnings.length > 0);
    }
    return results;
  }, [results, filterMode]);

  function recalculateAllScores(nextConfig: ScoringConfig) {
    setConfig(nextConfig);
    if (!keyBook || results.length === 0) return;
    setResults((prev) =>
      prev.map((item) => ({
        ...item,
        score: scoreOmrAnswers(item.detected, keyBook, nextConfig),
      }))
    );
  }

  async function handleExcelUpload(file: File) {
    setExcelError(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseQm2025AnswerKeyExcel(buf);
      setKeyBook(parsed);
      setExcelName(file.name);
      // Re-score any already-uploaded sheets if teacher replaces the answer key
      if (results.length > 0) {
        const updated = await Promise.all(
          results.map(async (item) => {
            const nextScore = scoreOmrAnswers(item.detected, parsed, config);
            const nextOverlay = await rerenderOverlayFromWarped(
              item.warpedDataUrl,
              item.detected,
              parsed,
              item.templateId
            );
            return { ...item, score: nextScore, overlayDataUrl: nextOverlay };
          })
        );
        setResults(updated);
      }
    } catch (err) {
      setExcelError(err instanceof Error ? err.message : "Không thể đọc tệp Excel đáp án.");
    }
  }

  async function handleGradeImageFiles(files: File[]) {
    if (!keyBook) {
      setGradeError("Vui lòng tải lên tệp Excel đáp án QM 2025 trước khi chấm phiếu.");
      return;
    }
    const validFiles = files.filter((f) => f.type.startsWith("image/"));
    if (validFiles.length === 0) {
      setGradeError("Vui lòng chọn tệp ảnh (.jpg, .png, .webp) chụp hoặc scan phiếu trả lời.");
      return;
    }

    setGradeError(null);
    setGradingProgress({ current: 0, total: validFiles.length });

    const newlyGraded: GradedSheetResult[] = [];
    for (let i = 0; i < validFiles.length; i++) {
      try {
        const graded = await gradeSheetImageFile(
          validFiles[i],
          keyBook,
          config,
          selectedTemplateId
        );
        newlyGraded.push(graded);
      } catch (err) {
        console.error("Grade image error:", err);
        setGradeError(
          `Lỗi khi chấm ảnh "${validFiles[i].name}": ${
            err instanceof Error ? err.message : "Không đọc được ảnh."
          }`
        );
      }
      setGradingProgress({ current: i + 1, total: validFiles.length });
    }

    setResults((prev) => [...newlyGraded, ...prev]);
    setGradingProgress(null);
  }

  async function handleRunDemoSheet() {
    if (!keyBook) return;
    setGradeError(null);
    setGradingProgress({ current: 0, total: 1 });
    try {
      const randomSbd = String(Math.floor(100000 + Math.random() * 899999));
      const nonZeroCodes = keyBook.examCodes.filter((c) => c !== "000");
      const pickCode =
        nonZeroCodes.length > 0
          ? nonZeroCodes[Math.floor(Math.random() * nonZeroCodes.length)]
          : keyBook.examCodes[0];
      const demoFile = await generateDemoFilledSheetFile(
        keyBook,
        randomSbd,
        pickCode,
        selectedTemplateId
      );
      const graded = await gradeSheetImageFile(demoFile, keyBook, config, selectedTemplateId);
      setResults((prev) => [graded, ...prev]);
      setReviewId(graded.id);
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : "Không thể tạo phiếu mẫu.");
    } finally {
      setGradingProgress(null);
    }
  }

  async function updateReviewingDetected(mutator: (prev: OmrDetectedAnswers) => OmrDetectedAnswers) {
    if (!reviewingResult || !keyBook) return;
    const nextDetected = mutator({
      ...reviewingResult.detected,
      part1: [...reviewingResult.detected.part1],
      part2: reviewingResult.detected.part2.map((t) => [...t]),
      part3: [...reviewingResult.detected.part3],
      warnings: reviewingResult.detected.warnings.filter(
        (w) => !w.startsWith("Mã đề") && !w.startsWith("Số báo danh")
      ),
    });

    if (!keyBook.entries[nextDetected.examCode]) {
      nextDetected.warnings.unshift(
        `Mã đề "${nextDetected.examCode}" không có trong file đáp án Excel.`
      );
    }

    const nextScore = scoreOmrAnswers(nextDetected, keyBook, config);
    const nextOverlay = await rerenderOverlayFromWarped(
      reviewingResult.warpedDataUrl,
      nextDetected,
      keyBook,
      reviewingResult.templateId
    );

    setResults((prev) =>
      prev.map((item) =>
        item.id === reviewingResult.id
          ? { ...item, detected: nextDetected, score: nextScore, overlayDataUrl: nextOverlay }
          : item
      )
    );
  }

  function handleDeleteResult(id: string) {
    setResults((prev) => prev.filter((r) => r.id !== id));
    if (reviewId === id) setReviewId(null);
  }

  return (
      <div className="space-y-6">
        {/* Hero Banner */}
        <div className="bg-gradient-to-r from-[#172554] via-blue-900 to-indigo-900 rounded-2xl p-6 text-white shadow-lg">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <ScanLine className="w-6 h-6 text-blue-200" />
              </div>
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  Chấm phiếu trắc nghiệm tự động OMR (4 mẫu phiếu)
                </h2>
                <p className="text-sm text-blue-100/90 mt-1 max-w-2xl">
                  Xử lý ảnh trực tiếp trên trình duyệt (miễn phí 100%, không tốn tài nguyên máy chủ).
                  Hỗ trợ 4 mẫu phiếu chuẩn: QM 2025, Phiếu 40 câu TN, Phiếu 12-2-8 có Tự luận và
                  Phiếu ngang 2025 có Tự luận.
                </p>
              </div>
            </div>
            <a
              href="/templates/Bo_4_phieu_tra_loi_TPEdu.zip"
              download="Bo_4_phieu_tra_loi_TPEdu.zip"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-900 text-xs font-bold shadow-md transition shrink-0"
              title="Tải bộ ZIP gồm đầy đủ 4 mẫu phiếu trả lời PDF để in cho học sinh"
            >
              <Download className="w-4 h-4" />
              <span>Tải bộ 4 phiếu trả lời (.zip)</span>
            </a>
          </div>
        </div>

        {/* Template Selector */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                Chọn mẫu phiếu trả lời đang chấm
              </h3>
              <p className="text-xs text-slate-500">
                Hãy chọn đúng loại phiếu học sinh đã tô để hệ thống căn tọa độ ô tô chính xác nhất.
              </p>
            </div>
            <a
              href={selectedTemplate.pdfUrl}
              download={selectedTemplate.pdfFileName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải mẫu đang chọn (PDF)</span>
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {OMR_TEMPLATES.map((tpl) => {
              const active = tpl.id === selectedTemplateId;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setSelectedTemplateId(tpl.id)}
                  className={`text-left p-3.5 rounded-xl border-2 transition cursor-pointer ${
                    active
                      ? "border-blue-600 bg-blue-50/70 shadow-xs"
                      : "border-slate-200 hover:border-blue-300 hover:bg-slate-50/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-bold ${
                        active ? "text-blue-900" : "text-slate-800"
                      }`}
                    >
                      {tpl.name}
                    </span>
                    {active && (
                      <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    {tpl.description}
                  </p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {tpl.part1Max > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-100/80 text-blue-800 text-[10px] font-semibold">
                        {tpl.part1Max} TN
                      </span>
                    )}
                    {tpl.part2Max > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-purple-100/80 text-purple-800 text-[10px] font-semibold">
                        {tpl.part2Max} Đ/S
                      </span>
                    )}
                    {tpl.part3Max > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-800 text-[10px] font-semibold">
                        {tpl.part3Max} TLN
                      </span>
                    )}
                    {tpl.cornerSearchMode === "top_half" && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100/80 text-amber-800 text-[10px] font-semibold">
                        + Tự luận
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 1 & Step 2 Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Step 1: Upload Answer Key Excel */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                  1
                </span>
                <h3 className="text-base font-bold text-slate-800">Tải lên Excel đáp án QM 2025</h3>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="/templates/Dap_an_mau_QM_2025.xlsx"
                  download="Dap_an_mau_QM_2025.xlsx"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
                  title="Tải file Excel đáp án mẫu chuẩn QM 2025"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>File mẫu</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowSettings((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-blue-600 transition cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Thang điểm
                </button>
              </div>
            </div>

            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleExcelUpload(f);
                e.target.value = "";
              }}
              className="hidden"
            />

            {!keyBook ? (
              <button
                type="button"
                onClick={() => excelInputRef.current?.click()}
                className="w-full border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/40 rounded-2xl p-7 text-center transition cursor-pointer"
              >
                <div className="w-12 h-12 mx-auto rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-slate-800">
                  Chọn tệp <code className="text-emerald-700">Dap_an_excel_app_QM_2025.xlsx</code>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Dùng trực tiếp tệp Excel đáp án xuất ra từ chức năng <strong>Trộn đề thi</strong>
                </p>
              </button>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-800 truncate">{excelName}</div>
                      <div className="text-xs text-emerald-800">
                        {keyBook.examCodes.length} mã đề · P1: {keyBook.part1Count} câu · P2:{" "}
                        {keyBook.part2Count} câu · P3: {keyBook.part3Count} câu
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => excelInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    Đổi tệp
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {keyBook.examCodes.map((code) => (
                    <span
                      key={code}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"
                    >
                      Mã {code}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {excelError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{excelError}</span>
              </div>
            )}

            {/* Collapsible Scoring Settings */}
            {showSettings && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="font-bold text-slate-700">Cấu hình thang điểm &amp; độ nhạy</div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Phần I (điểm/câu)</label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={config.part1PointsPerQuestion}
                      onChange={(e) =>
                        recalculateAllScores({
                          ...config,
                          part1PointsPerQuestion: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Phần III (điểm/câu)</label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={config.part3PointsPerQuestion}
                      onChange={(e) =>
                        recalculateAllScores({
                          ...config,
                          part3PointsPerQuestion: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    Phần II (lũy tiến 1 / 2 / 3 / 4 ý đúng)
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[1, 2, 3, 4].map((k) => (
                      <input
                        key={k}
                        type="number"
                        step="0.05"
                        min="0"
                        value={config.part2PointsTable[k]}
                        onChange={(e) => {
                          const nextTable = [...config.part2PointsTable] as [
                            number,
                            number,
                            number,
                            number,
                            number,
                          ];
                          nextTable[k] = Number(e.target.value) || 0;
                          recalculateAllScores({ ...config, part2PointsTable: nextTable });
                        }}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-semibold"
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-600">Ngưỡng nhận diện tô đậm</label>
                    <span className="font-bold text-blue-700">
                      {Math.round(config.fillThreshold * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.18"
                    max="0.55"
                    step="0.02"
                    value={config.fillThreshold}
                    onChange={(e) =>
                      setConfig({ ...config, fillThreshold: Number(e.target.value) })
                    }
                    className="w-full accent-blue-600"
                  />
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>Nhạy hơn (bút chì nhạt)</span>
                    <span>Chặt hơn (tránh nhiễu)</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Upload Student Answer Sheet Photos */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <h3 className="text-base font-bold text-slate-800">
                  Tải lên ảnh chụp / scan phiếu học sinh
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={selectedTemplate.pdfUrl}
                  download={selectedTemplate.pdfFileName}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition"
                  title={`Tải ${selectedTemplate.name} khổ A4 để in cho học sinh`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Phiếu mẫu (PDF)</span>
                </a>
                {keyBook && (
                  <button
                    type="button"
                    onClick={handleRunDemoSheet}
                    disabled={Boolean(gradingProgress)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Chấm thử phiếu mẫu
                  </button>
                )}
              </div>
            </div>

            <input
              ref={imagesInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (list.length > 0) handleGradeImageFiles(list);
                e.target.value = "";
              }}
              className="hidden"
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingImages(true);
              }}
              onDragLeave={() => setIsDraggingImages(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingImages(false);
                const list = Array.from(e.dataTransfer.files);
                if (list.length > 0) handleGradeImageFiles(list);
              }}
              onClick={() => {
                if (keyBook && !gradingProgress) imagesInputRef.current?.click();
              }}
              className={`border-2 border-dashed rounded-2xl p-8 text-center transition ${
                !keyBook
                  ? "border-slate-200 bg-slate-50/70 opacity-70 cursor-not-allowed"
                  : isDraggingImages
                  ? "border-blue-500 bg-blue-50/70 cursor-pointer"
                  : "border-slate-300 hover:border-blue-400 hover:bg-slate-50/80 cursor-pointer"
              }`}
            >
              {gradingProgress ? (
                <div className="space-y-3 py-2">
                  <Loader2 className="w-10 h-10 mx-auto text-blue-600 animate-spin" />
                  <div className="text-sm font-semibold text-slate-800">
                    Đang chấm phiếu {gradingProgress.current}/{gradingProgress.total}...
                  </div>
                </div>
              ) : (
                <>
                  <div className="w-12 h-12 mx-auto rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
                    <ImageIcon className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-semibold text-slate-800">
                    {keyBook
                      ? "Kéo thả nhiều ảnh phiếu (.jpg, .png) vào đây hoặc bấm để chọn"
                      : "Hãy tải lên tệp Excel đáp án ở Bước 1 trước"}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Chụp thẳng, đủ sáng và thấy rõ đủ 4 ô vuông đen định vị của{" "}
                    <strong>{selectedTemplate.name}</strong>
                  </p>
                  {keyBook && (
                    <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold shadow-sm hover:bg-blue-700 transition">
                      <Upload className="w-3.5 h-3.5" />
                      Chọn ảnh phiếu học sinh
                    </div>
                  )}
                </>
              )}
            </div>

            {gradeError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{gradeError}</span>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 text-xs text-slate-600">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                Mẹo: Bạn có thể chọn cùng lúc 30–50 ảnh chụp điện thoại của cả lớp. Sau khi chấm xong,
                nhấn <strong>Xem &amp; Sửa</strong> ở từng bài để đối chiếu trực tiếp vòng xanh/đỏ
                trên ảnh phiếu.
              </span>
            </div>
          </div>
        </div>

        {/* Step 3: Results Summary & Table */}
        {results.length > 0 && (
          <div className="space-y-4">
            {/* Stats Cards */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
                <div className="text-xs text-slate-500 font-medium">Đã chấm</div>
                <div className="text-2xl font-bold text-slate-800 mt-0.5">{stats.count}</div>
              </div>
              <div className="bg-white rounded-xl border border-blue-100 p-4 shadow-xs">
                <div className="text-xs text-blue-600 font-medium">Điểm trung bình</div>
                <div className="text-2xl font-bold text-blue-800 mt-0.5">{stats.avg}</div>
              </div>
              <div className="bg-white rounded-xl border border-emerald-100 p-4 shadow-xs">
                <div className="text-xs text-emerald-600 font-medium">Điểm cao nhất</div>
                <div className="text-2xl font-bold text-emerald-700 mt-0.5">{stats.max}</div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs">
                <div className="text-xs text-slate-500 font-medium">Điểm thấp nhất</div>
                <div className="text-2xl font-bold text-slate-700 mt-0.5">{stats.min}</div>
              </div>
              <div className="bg-white rounded-xl border border-amber-200 p-4 shadow-xs">
                <div className="text-xs text-amber-700 font-medium">Cần kiểm tra</div>
                <div className="text-2xl font-bold text-amber-700 mt-0.5">{stats.warnings}</div>
              </div>
            </div>

            {/* Table Card */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFilterMode("all")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      filterMode === "all"
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    Tất cả ({results.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode("warnings")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      filterMode === "warnings"
                        ? "bg-amber-500 text-white"
                        : "bg-amber-50 text-amber-800 hover:bg-amber-100"
                    }`}
                  >
                    Có cảnh báo ({stats.warnings})
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResults([]);
                      setReviewId(null);
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:text-red-600 hover:border-red-200 transition cursor-pointer"
                  >
                    Xóa danh sách
                  </button>
                  <button
                    type="button"
                    onClick={() => exportGradesToExcel(results)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Xuất Excel bảng điểm
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 text-left">STT</th>
                      <th className="px-4 py-3 text-left">Số báo danh</th>
                      <th className="px-4 py-3 text-left">Mã đề</th>
                      <th className="px-4 py-3 text-center">Phần I</th>
                      <th className="px-4 py-3 text-center">Phần II</th>
                      <th className="px-4 py-3 text-center">Phần III</th>
                      <th className="px-4 py-3 text-center">Tổng điểm</th>
                      <th className="px-4 py-3 text-left">Trạng thái</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredResults.map((r, idx) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-slate-500 text-xs">{idx + 1}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-800">{r.detected.sbd}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-[180px]">
                            {r.fileName}
                          </div>
                          <div className="text-[10px] font-medium text-blue-600">
                            {getOmrTemplate(r.templateId).shortLabel}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                              r.score.matchedExamCode
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            {r.detected.examCode}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-xs">
                          <div className="font-semibold text-slate-800">{r.score.part1Score}</div>
                          <div className="text-slate-400">
                            {r.score.part1Correct}/{r.score.part1Total}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center text-xs">
                          <div className="font-semibold text-slate-800">{r.score.part2Score}</div>
                          <div className="text-slate-400">
                            {r.score.part2CorrectSubItems}/{r.score.part2TotalQuestions * 4} ý
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center text-xs">
                          <div className="font-semibold text-slate-800">{r.score.part3Score}</div>
                          <div className="text-slate-400">
                            {r.score.part3Correct}/{r.score.part3Total}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-block px-3 py-1 rounded-xl bg-blue-50 text-blue-800 font-extrabold text-sm">
                            {r.score.totalScore}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {r.detected.warnings.length === 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Khớp chuẩn
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {r.detected.warnings.length} cảnh báo
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setReviewId(r.id);
                                setShowCleanImage(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Xem &amp; Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteResult(r.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                              title="Xóa phiếu này"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Review & Manual Override Modal */}
        {reviewingResult && keyBook && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-800 truncate">
                    Đối chiếu &amp; Chỉnh sửa phiếu: {reviewingResult.fileName}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tổng điểm:{" "}
                    <strong className="text-blue-700">
                      {reviewingResult.score.totalScore} / {reviewingResult.score.maxScore}
                    </strong>{" "}
                    · Vòng xanh = đúng · Vòng đỏ = học sinh tô sai · Vòng nét đứt xanh = đáp án đúng
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewId(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                {/* Left: Warped Sheet with Overlay */}
                <div className="lg:col-span-6 p-4 bg-slate-100 flex flex-col items-center gap-3">
                  <div className="flex items-center gap-2 self-end">
                    <button
                      type="button"
                      onClick={() => setShowCleanImage(false)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        !showCleanImage ? "bg-blue-600 text-white" : "bg-white text-slate-600"
                      }`}
                    >
                      Hiện đánh dấu chấm
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCleanImage(true)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        showCleanImage ? "bg-blue-600 text-white" : "bg-white text-slate-600"
                      }`}
                    >
                      Ảnh đã căn phẳng
                    </button>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      showCleanImage
                        ? reviewingResult.warpedDataUrl
                        : reviewingResult.overlayDataUrl
                    }
                    alt="Phiếu trả lời đã căn phẳng"
                    className="w-full max-w-lg rounded-xl border border-slate-300 shadow-md bg-white"
                  />
                </div>

                {/* Right: Editable SBD, Mã đề, Part I, II, III */}
                <div className="lg:col-span-6 p-5 space-y-5 overflow-y-auto max-h-[75vh]">
                  {reviewingResult.detected.warnings.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                        Cảnh báo nhận diện
                      </div>
                      <ul className="list-disc pl-5 space-y-0.5">
                        {reviewingResult.detected.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* SBD & Mã đề */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Số báo danh
                      </label>
                      <input
                        type="text"
                        value={reviewingResult.detected.sbd}
                        onChange={(e) =>
                          updateReviewingDetected((d) => ({ ...d, sbd: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Mã đề
                      </label>
                      <select
                        value={reviewingResult.detected.examCode}
                        onChange={(e) =>
                          updateReviewingDetected((d) => ({ ...d, examCode: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold text-slate-800 bg-white"
                      >
                        {!keyBook.examCodes.includes(reviewingResult.detected.examCode) && (
                          <option value={reviewingResult.detected.examCode}>
                            {reviewingResult.detected.examCode} (Chưa khớp)
                          </option>
                        )}
                        {keyBook.examCodes.map((code) => (
                          <option key={code} value={code}>
                            Mã đề {code}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Part I Editable */}
                  {keyBook.part1Count > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-blue-800 uppercase">
                        Phần I ({reviewingResult.score.part1Correct}/
                        {reviewingResult.score.part1Total} câu · {reviewingResult.score.part1Score}{" "}
                        điểm)
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {Array.from({ length: keyBook.part1Count }).map((_, idx) => {
                          const got = reviewingResult.detected.part1[idx] || "";
                          const exp =
                            keyBook.entries[reviewingResult.detected.examCode]?.part1[idx] || "";
                          const ok = Boolean(exp) && got === exp;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border text-xs ${
                                ok
                                  ? "border-emerald-200 bg-emerald-50/50"
                                  : "border-rose-200 bg-rose-50/50"
                              }`}
                            >
                              <span className="font-bold text-slate-700">C{idx + 1}</span>
                              <div className="flex items-center gap-0.5">
                                {["A", "B", "C", "D"].map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() =>
                                      updateReviewingDetected((d) => {
                                        d.part1[idx] = d.part1[idx] === opt ? "" : opt;
                                        return d;
                                      })
                                    }
                                    className={`w-5 h-5 rounded text-[11px] font-bold cursor-pointer ${
                                      got === opt
                                        ? ok
                                          ? "bg-emerald-600 text-white"
                                          : "bg-rose-600 text-white"
                                        : exp === opt
                                        ? "border border-emerald-500 text-emerald-700 bg-white"
                                        : "bg-white text-slate-500 hover:bg-slate-100"
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Part II Editable */}
                  {keyBook.part2Count > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-purple-800 uppercase">
                        Phần II ({reviewingResult.score.part2CorrectSubItems}/
                        {reviewingResult.score.part2TotalQuestions * 4} ý ·{" "}
                        {reviewingResult.score.part2Score} điểm)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {Array.from({ length: keyBook.part2Count }).map((_, qIdx) => (
                          <div
                            key={qIdx}
                            className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                              <span>Câu {qIdx + 1}</span>
                              <span className="text-purple-700">
                                {reviewingResult.score.part2QuestionScores[qIdx] ?? 0}đ
                              </span>
                            </div>
                            <div className="grid grid-cols-4 gap-1">
                              {["a", "b", "c", "d"].map((lbl, sIdx) => {
                                const got = reviewingResult.detected.part2[qIdx]?.[sIdx] || "";
                                const exp =
                                  keyBook.entries[reviewingResult.detected.examCode]?.part2[
                                    qIdx
                                  ]?.[sIdx] || "";
                                const ok = Boolean(exp) && got === exp;
                                return (
                                  <button
                                    key={lbl}
                                    type="button"
                                    onClick={() =>
                                      updateReviewingDetected((d) => {
                                        const cur = d.part2[qIdx][sIdx];
                                        d.part2[qIdx][sIdx] =
                                          cur === "D" ? "S" : cur === "S" ? "" : "D";
                                        return d;
                                      })
                                    }
                                    title={`Đáp án đúng: ${exp === "D" ? "Đúng" : "Sai"} (bấm để đổi)`}
                                    className={`py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                      ok
                                        ? "bg-emerald-600 text-white border-emerald-600"
                                        : got
                                        ? "bg-rose-600 text-white border-rose-600"
                                        : "bg-white text-slate-500 border-slate-300"
                                    }`}
                                  >
                                    {lbl}:{got === "D" ? "Đ" : got === "S" ? "S" : "—"}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Part III Editable */}
                  {keyBook.part3Count > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-emerald-800 uppercase">
                        Phần III ({reviewingResult.score.part3Correct}/
                        {reviewingResult.score.part3Total} câu · {reviewingResult.score.part3Score}{" "}
                        điểm)
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {Array.from({ length: keyBook.part3Count }).map((_, qIdx) => {
                          const got = reviewingResult.detected.part3[qIdx] || "";
                          const exp =
                            keyBook.entries[reviewingResult.detected.examCode]?.part3[qIdx] || "";
                          return (
                            <div
                              key={qIdx}
                              className="p-2 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1"
                            >
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-slate-700">Câu {qIdx + 1}</span>
                                <span className="text-emerald-700 font-semibold">ĐA: {exp}</span>
                              </div>
                              <input
                                type="text"
                                value={got}
                                maxLength={4}
                                onChange={(e) =>
                                  updateReviewingDetected((d) => {
                                    d.part3[qIdx] = e.target.value;
                                    return d;
                                  })
                                }
                                placeholder="Trống"
                                className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
  );
}

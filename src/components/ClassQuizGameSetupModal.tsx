"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  Upload,
  Loader2,
  Trophy,
  Clock,
  Calculator,
  CheckCircle2,
  AlertCircle,
  Play,
  FileText,
  Sparkles,
  Minus,
  Plus,
  Shuffle,
  Eye,
  EyeOff,
  Download,
  Snowflake,
  SlidersHorizontal,
  Power,
} from "lucide-react";
import type { ParsedQuestion } from "@/lib/azota-markup";

interface ClassQuizGameSetupModalProps {
  classroomId: number;
  classroomName: string;
  onClose: () => void;
}

type PartKey = "I" | "II" | "III";

export default function ClassQuizGameSetupModal({
  classroomId,
  classroomName,
  onClose,
}: ClassQuizGameSetupModalProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(`Đấu trường lấy điểm - ${classroomName}`);
  const [durationMinutes, setDurationMinutes] = useState<number>(15);
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");

  const [allQuestions, setAllQuestions] = useState<ParsedQuestion[]>([]);
  const [assets, setAssets] = useState<Record<string, unknown>>({});
  const [selectedParts, setSelectedParts] = useState<PartKey[]>(["I", "II", "III"]);
  const [partLimits, setPartLimits] = useState<Record<PartKey, number>>({
    I: 0,
    II: 0,
    III: 0,
  });
  const [randomSample, setRandomSample] = useState<boolean>(false);
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(true);
  const [showAnswers, setShowAnswers] = useState<boolean>(false);
  const [startImmediately, setStartImmediately] = useState<boolean>(true);
  const [controlMode, setControlMode] = useState<"auto" | "teacher">("auto");
  const [freezeLastN, setFreezeLastN] = useState<number>(3);

  // Scoring mode on 10-point scale
  const [scoreMode, setScoreMode] = useState<"equal" | "custom">("equal");
  const [customPoints, setCustomPoints] = useState<Record<number, number>>({});

  const partCounts = useMemo(() => {
    return {
      I: allQuestions.filter((q) => q.part === "I").length,
      II: allQuestions.filter((q) => q.part === "II").length,
      III: allQuestions.filter((q) => q.part === "III").length,
    };
  }, [allQuestions]);

  const filteredQuestions = useMemo(() => {
    const partSet = new Set(selectedParts);
    const result: ParsedQuestion[] = [];
    for (const part of ["I", "II", "III"] as const) {
      if (!partSet.has(part)) continue;
      const inPart = allQuestions.filter((q) => q.part === part);
      const limit = Math.max(0, Math.min(inPart.length, partLimits[part] ?? inPart.length));
      result.push(...inPart.slice(0, limit));
    }
    return result;
  }, [allQuestions, selectedParts, partLimits]);

  const equalPoint = useMemo(() => {
    if (filteredQuestions.length === 0) return 0;
    return Math.round((10 / filteredQuestions.length) * 100) / 100;
  }, [filteredQuestions.length]);

  const effectiveQuestions = useMemo(() => {
    const n = filteredQuestions.length;
    const exactEqual = n > 0 ? 10 / n : 0;
    return filteredQuestions.map((q, idx) => ({
      ...q,
      points:
        scoreMode === "equal"
          ? Math.round(exactEqual * 1000) / 1000
          : customPoints[idx] !== undefined
          ? customPoints[idx]
          : equalPoint,
    }));
  }, [filteredQuestions, scoreMode, customPoints, equalPoint]);

  const totalScore = useMemo(() => {
    if (effectiveQuestions.length === 0) return 0;
    if (scoreMode === "equal") return 10;
    return (
      Math.round(
        effectiveQuestions.reduce((acc, q) => acc + (Number(q.points) || 0), 0) * 100
      ) / 100
    );
  }, [effectiveQuestions, scoreMode]);

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/exams/parse-docx", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể đọc tệp .docx.");
      } else {
        const qs: ParsedQuestion[] = data.parsed?.questions || [];
        if (qs.length === 0) {
          setError("Không tìm thấy câu hỏi nào trong tệp Word này.");
        } else {
          setFileName(file.name);
          if (data.title) {
            setTitle(`${data.title} - ${classroomName}`);
          }
          setAllQuestions(qs);
          setAssets(data.assets || {});
          const countI = qs.filter((q) => q.part === "I").length;
          const countII = qs.filter((q) => q.part === "II").length;
          const countIII = qs.filter((q) => q.part === "III").length;
          const availableParts: PartKey[] = [];
          if (countI > 0) availableParts.push("I");
          if (countII > 0) availableParts.push("II");
          if (countIII > 0) availableParts.push("III");
          setSelectedParts(availableParts);
          setPartLimits({ I: countI, II: countII, III: countIII });
          setCustomPoints({});
          setScoreMode("equal");
        }
      }
    } catch {
      setError("Lỗi kết nối khi phân tích tệp Word.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function togglePart(part: PartKey) {
    setSelectedParts((prev) => {
      if (prev.includes(part)) {
        return prev.filter((p) => p !== part);
      }
      if ((partLimits[part] ?? 0) === 0 && partCounts[part] > 0) {
        setPartLimits((pl) => ({ ...pl, [part]: partCounts[part] }));
      }
      return [...prev, part];
    });
    setCustomPoints({});
  }

  function updatePartLimit(part: PartKey, value: number) {
    const max = partCounts[part];
    const clamped = Math.max(1, Math.min(max, Math.floor(value) || 1));
    setPartLimits((prev) => ({ ...prev, [part]: clamped }));
    setCustomPoints({});
  }

  async function handleStartGame() {
    setError("");
    if (effectiveQuestions.length === 0) {
      setError("Vui lòng tải file đề và chọn ít nhất 1 phần câu hỏi.");
      return;
    }

    // Build final question list (optionally sampling randomly within each part)
    let questionsToSend = effectiveQuestions;
    if (randomSample) {
      const partSet = new Set(selectedParts);
      const sampled: ParsedQuestion[] = [];
      for (const part of ["I", "II", "III"] as const) {
        if (!partSet.has(part)) continue;
        const pool = [...allQuestions.filter((q) => q.part === part)];
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        const limit = Math.max(0, Math.min(pool.length, partLimits[part] ?? pool.length));
        sampled.push(...pool.slice(0, limit));
      }
      const n = sampled.length;
      const exactEqual = n > 0 ? 10 / n : 0;
      questionsToSend = sampled.map((q, idx) => ({
        ...q,
        points:
          scoreMode === "equal"
            ? Math.round(exactEqual * 1000) / 1000
            : customPoints[idx] !== undefined
            ? customPoints[idx]
            : equalPoint,
      }));
    }

    setCreating(true);
    try {
      const res = await fetch(`/api/classrooms/${classroomId}/quiz-games`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || `Đấu trường lấy điểm - ${classroomName}`,
          duration_minutes: controlMode === "teacher" ? 0 : durationMinutes,
          start_immediately: startImmediately,
          control_mode: controlMode,
          shuffle_questions: controlMode === "teacher" ? false : shuffleQuestions,
          show_answers: controlMode === "teacher" ? false : showAnswers,
          freeze_last_n: freezeLastN,
          selected_parts: selectedParts,
          assets,
          questions: questionsToSend,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể tạo trò chơi.");
        setCreating(false);
        return;
      }
      router.push(`/admin/classes/${classroomId}/quiz-game/${data.game.code}`);
    } catch {
      setError("Lỗi kết nối máy chủ.");
      setCreating(false);
    }
  }

  const partLabels: Array<{ key: PartKey; title: string; subtitle: string; count: number }> = [
    {
      key: "I",
      title: "Phần I · Trắc nghiệm",
      subtitle: "Chọn 1 đáp án A / B / C / D",
      count: partCounts.I,
    },
    {
      key: "II",
      title: "Phần II · Đúng / Sai",
      subtitle: "4 ý a, b, c, d mỗi câu",
      count: partCounts.II,
    },
    {
      key: "III",
      title: "Phần III · Trả lời ngắn",
      subtitle: "Nhập đáp án số / chuỗi ngắn",
      count: partCounts.III,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={() => !creating && onClose()}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50 via-white to-amber-50 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 text-base">
                Đấu trường lấy điểm · {classroomName}
              </h3>
              <p className="text-xs text-slate-500">
                Tải đề Word, chọn loại câu hỏi, thang điểm 10 &amp; xuất Excel bảng điểm
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Step 1: Upload Word file */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Tải file đề Word (.docx)
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <a
                  href="/templates/de-mau.docx"
                  download="de-mau-lop-12.docx"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition"
                  title="Tải file Word đề mẫu Lớp 12"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Đề mẫu Lớp 12</span>
                </a>
                <a
                  href="/templates/de-mau-10-11.docx"
                  download="de-mau-lop-10-11.docx"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition"
                  title="Tải file Word đề mẫu Lớp 10-11"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Đề mẫu Lớp 10-11</span>
                </a>
              </div>
            </div>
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
              className={`w-full rounded-2xl border-2 border-dashed p-5 text-center transition cursor-pointer ${
                fileName
                  ? "border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50"
                  : "border-indigo-300 bg-indigo-50/30 hover:border-indigo-500 hover:bg-indigo-50/60"
              }`}
            >
              {uploading ? (
                <div className="flex items-center justify-center gap-2 text-indigo-700 font-semibold text-sm">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Đang đọc và tách câu hỏi từ file Word...</span>
                </div>
              ) : fileName ? (
                <div className="flex flex-col items-center gap-1">
                  <div className="inline-flex items-center gap-1.5 text-emerald-700 font-bold text-sm">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{fileName}</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Đã nhận diện <strong>{allQuestions.length} câu hỏi</strong> ({partCounts.I} TN ·{" "}
                    {partCounts.II} Đ/S · {partCounts.III} TLN) — Nhấn để đổi file khác
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-bold text-slate-800">
                    Chọn tệp đề Word (.docx)
                  </div>
                  <p className="text-xs text-slate-500 max-w-md">
                    Hỗ trợ đề định dạng chuẩn (Phần I Trắc nghiệm, Phần II Đúng/Sai, Phần III Trả
                    lời ngắn — tự động nhận diện đáp án gạch chân &amp; công thức).
                  </p>
                </div>
              )}
            </button>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Tên vòng đấu
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Kiểm tra miệng Hóa 12 - Chương Ester"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          {/* Step 2: Select Question Types / Parts & Count per Part */}
          {allQuestions.length > 0 && (
            <div className="space-y-2.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                2. Chọn loại câu hỏi &amp; số câu từng phần
              </label>
              <div className="grid sm:grid-cols-3 gap-2.5">
                {partLabels.map((p) => {
                  const hasQuestions = p.count > 0;
                  const checked = selectedParts.includes(p.key);
                  const currentLimit = Math.min(p.count, Math.max(1, partLimits[p.key] || p.count));
                  return (
                    <div
                      key={p.key}
                      onClick={() => hasQuestions && togglePart(p.key)}
                      className={`p-3 rounded-xl border text-left transition ${
                        !hasQuestions
                          ? "opacity-40 cursor-not-allowed border-slate-200 bg-white"
                          : checked
                          ? "border-indigo-600 bg-indigo-50/80 ring-1 ring-indigo-600 cursor-pointer"
                          : "border-slate-200 hover:border-slate-300 bg-white cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-800">{p.title}</span>
                        <span
                          className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md ${
                            checked && hasQuestions
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {checked && hasQuestions ? `${currentLimit}/${p.count}` : `${p.count} câu`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">{p.subtitle}</div>

                      {checked && hasQuestions && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-2.5 pt-2 border-t border-indigo-200/70 flex items-center justify-between gap-1.5"
                        >
                          <span className="text-[11px] font-semibold text-indigo-800">Số câu:</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={currentLimit <= 1}
                              onClick={() => updatePartLimit(p.key, currentLimit - 1)}
                              className="w-6 h-6 rounded-md bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={p.count}
                              value={currentLimit}
                              onChange={(e) => updatePartLimit(p.key, Number(e.target.value))}
                              className="w-11 h-6 bg-white border border-indigo-200 rounded-md text-center text-xs font-bold text-indigo-900 outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                            <button
                              type="button"
                              disabled={currentLimit >= p.count}
                              onClick={() => updatePartLimit(p.key, currentLimit + 1)}
                              className="w-6 h-6 rounded-md bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={randomSample}
                  onChange={(e) => setRandomSample(e.target.checked)}
                  className="w-3.5 h-3.5 accent-indigo-600 rounded cursor-pointer"
                />
                <Shuffle className="w-3.5 h-3.5 text-indigo-500" />
                <span>Lấy ngẫu nhiên câu hỏi trong từng phần (thay vì lấy theo thứ tự từ đầu)</span>
              </label>
            </div>
          )}

          {/* Step 3: Time Limit (only in auto mode) */}
          {controlMode === "auto" ? (
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                <Clock className="w-3.5 h-3.5 text-indigo-600" />
                <span>3. Giới hạn thời gian (mặc định 15 phút)</span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {[5, 10, 15, 20, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDurationMinutes(m)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      durationMinutes === m
                        ? "bg-indigo-600 border-indigo-600 text-white shadow-xs"
                        : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300"
                    }`}
                  >
                    {m} phút
                  </button>
                ))}
                <div className="flex items-center gap-1.5 ml-auto">
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={durationMinutes}
                    onChange={(e) =>
                      setDurationMinutes(Math.max(1, Math.min(180, Number(e.target.value) || 15)))
                    }
                    className="w-20 px-2.5 py-2 border border-slate-200 rounded-xl text-sm font-bold text-center text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <span className="text-xs text-slate-500 font-medium">phút</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="px-3.5 py-2.5 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-800 flex items-center gap-2">
              <Clock className="w-4 h-4 text-violet-600 shrink-0" />
              <span>
                <strong>Mặc định vô hạn thời gian (∞)</strong> — Giáo viên chủ động bấm chuyển
                từng câu và kết thúc khi hoàn thành.
              </span>
            </div>
          )}

          {/* Step 4: Per-question points on 10-point scale */}
          {filteredQuestions.length > 0 && (
            <div className="space-y-3">
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Calculator className="w-3.5 h-3.5 text-indigo-600" />
                <span>4. Phân bổ điểm trên thang 10 ({filteredQuestions.length} câu đã chọn)</span>
              </label>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setScoreMode("equal")}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    scoreMode === "equal"
                      ? "border-indigo-600 bg-indigo-50/80 ring-1 ring-indigo-600"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-800">Chia đều trên thang 10 (Mặc định)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Mỗi câu ~<strong>{equalPoint}đ</strong> · Tổng chính xác <strong>10đ</strong>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setScoreMode("custom")}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    scoreMode === "custom"
                      ? "border-indigo-600 bg-indigo-50/80 ring-1 ring-indigo-600"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-800">Tùy chỉnh điểm từng câu</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Tự nhập trọng số điểm cho từng câu hỏi
                  </div>
                </button>
              </div>

              {scoreMode === "custom" && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-40 overflow-y-auto p-3 rounded-xl bg-slate-50 border border-slate-200">
                  {effectiveQuestions.map((q, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200"
                    >
                      <span className="text-xs font-semibold text-slate-600 truncate">
                        C{idx + 1} <span className="text-[10px] text-slate-400">({q.part})</span>
                      </span>
                      <input
                        type="number"
                        step="0.05"
                        min="0.05"
                        value={q.points}
                        onChange={(e) => {
                          const v = Math.max(0.05, Number(e.target.value) || 0.05);
                          setCustomPoints((prev) => ({ ...prev, [idx]: v }));
                        }}
                        className="w-14 px-1.5 py-0.5 border border-slate-200 rounded text-xs font-bold text-right text-slate-800 outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  Thang 10 (sổ điểm): Tổng {totalScore}đ
                  {Math.abs(totalScore - 10) > 0.05 && " (tự quy đổi chuẩn về 10)"}
                </span>
                <span className="text-emerald-700 font-medium">
                  + Điểm xếp hạng (100đ/câu + thưởng thời gian)
                </span>
              </div>
            </div>
          )}

          {/* Step 5: Control Mode, Publish Toggle & Freeze Leaderboard */}
          <div className="space-y-3 pt-1">
            {/* Start Immediately vs Prepare in Advance */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                <Power className="w-3.5 h-3.5 text-emerald-600" />
                <span>4. Trạng thái mở vòng đấu</span>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setStartImmediately(true)}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    startImmediately
                      ? "border-emerald-500 bg-emerald-50/80 text-emerald-950 ring-1 ring-emerald-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <div className="text-xs font-bold">Mở phòng chờ ngay</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    HS vào phòng chờ tập trung, đủ người GV bấm Bắt đầu
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setStartImmediately(false)}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    !startImmediately
                      ? "border-amber-500 bg-amber-50/80 text-amber-950 ring-1 ring-amber-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <div className="text-xs font-bold">Tắt (Chuẩn bị trước ở nhà)</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    Ẩn với HS cho tới khi GV bấm Bắt đầu trên lớp
                  </div>
                </button>
              </div>
            </div>

            {/* Question Pacing Mode */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                <span>5. Chế độ chuyển câu hỏi</span>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setControlMode("auto")}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    controlMode === "auto"
                      ? "border-indigo-500 bg-indigo-50/80 text-indigo-950 ring-1 ring-indigo-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <div className="text-xs font-bold">Tự động (HS tự làm)</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    HS tự làm hết đề theo tốc độ riêng
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setControlMode("teacher");
                    setShuffleQuestions(false);
                    setShowAnswers(false);
                  }}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    controlMode === "teacher"
                      ? "border-violet-500 bg-violet-50/80 text-violet-950 ring-1 ring-violet-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <div className="text-xs font-bold">Giáo viên chuyển câu</div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    Cả lớp làm cùng 1 câu (tự động tắt trộn câu &amp; hiện đáp án)
                  </div>
                </button>
              </div>
            </div>

            {/* Freeze Last X Questions */}
            <div className="p-3.5 rounded-xl border border-cyan-200 bg-cyan-50/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-cyan-950 flex items-center gap-1.5">
                  <Snowflake className="w-4 h-4 text-cyan-600" />
                  <span>Đóng băng bảng xếp hạng ở X câu cuối</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[0, 2, 3, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setFreezeLastN(n)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        freezeLastN === n
                          ? "bg-cyan-600 border-cyan-600 text-white"
                          : "bg-white border-cyan-200 text-cyan-800 hover:border-cyan-400"
                      }`}
                    >
                      {n === 0 ? "Tắt" : `${n} câu`}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, effectiveQuestions.length - 1)}
                    value={freezeLastN}
                    onChange={(e) =>
                      setFreezeLastN(Math.max(0, Math.floor(Number(e.target.value) || 0)))
                    }
                    className="w-14 px-2 py-1 text-center text-xs font-bold rounded-lg border border-cyan-300 bg-white text-cyan-900 outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              </div>
              <p className="text-[11px] text-cyan-800/85">
                {freezeLastN > 0
                  ? `Bảng điểm sẽ đóng băng ở ${freezeLastN} câu cuối để tạo kịch tính. Khi GV bấm "Giải băng", BXH sẽ chạy từng câu đến hết cuộc thi!`
                  : "Bảng xếp hạng cập nhật trực tiếp toàn bộ vòng đấu (không đóng băng)."}
              </p>
            </div>

            {/* Shuffle & Show Answers */}
            <div className="grid sm:grid-cols-2 gap-2.5">
              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border transition select-none ${
                  controlMode === "teacher"
                    ? "border-slate-200 bg-slate-100/80 opacity-60 cursor-not-allowed"
                    : "border-slate-200 bg-slate-50/70 hover:border-indigo-300 cursor-pointer"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={controlMode === "teacher"}
                  checked={controlMode === "teacher" ? false : shuffleQuestions}
                  onChange={(e) => setShuffleQuestions(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-indigo-600 rounded cursor-pointer disabled:cursor-not-allowed"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Shuffle className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Trộn thứ tự câu hỏi</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {controlMode === "teacher"
                      ? "Tự động tắt khi GV chuyển câu thủ công"
                      : "Mỗi học sinh nhận thứ tự câu khác nhau"}
                  </div>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border transition select-none ${
                  controlMode === "teacher"
                    ? "border-slate-200 bg-slate-100/80 opacity-60 cursor-not-allowed"
                    : "border-slate-200 bg-slate-50/70 hover:border-indigo-300 cursor-pointer"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={controlMode === "teacher"}
                  checked={controlMode === "teacher" ? false : showAnswers}
                  onChange={(e) => setShowAnswers(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-indigo-600 rounded cursor-pointer disabled:cursor-not-allowed"
                />
                <div>
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    {controlMode !== "teacher" && showAnswers ? (
                      <Eye className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <span>Hiện đáp án sau mỗi câu</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {controlMode === "teacher"
                      ? "Tự động tắt khi GV chuyển câu (GV công bố đáp án trên màn chiếu)"
                      : showAnswers
                        ? "Học sinh thấy ngay đúng/sai & đáp án đúng"
                        : "Ẩn đáp án để tránh lộ đáp án (Mặc định: Ẩn)"}
                  </div>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 hidden sm:flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" />
            <span>
              {startImmediately
                ? "HS sẽ vào phòng chờ trước — đủ người GV bấm Bắt đầu để chạy đồng loạt"
                : "Đề sẽ lưu ẩn hoàn toàn — HS chưa thấy cho tới khi GV bấm Mở phòng chờ"}
            </span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={creating}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={creating || effectiveQuestions.length === 0}
              onClick={handleStartGame}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50 text-white text-sm font-bold shadow-sm transition cursor-pointer"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              <span>
                {creating
                  ? "Đang khởi tạo..."
                  : startImmediately
                    ? `Mở phòng chờ (${effectiveQuestions.length} câu)`
                    : `Lưu chuẩn bị trước (${effectiveQuestions.length} câu)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

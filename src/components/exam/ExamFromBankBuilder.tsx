"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AdminShell from "@/components/layout/AdminShell";
import AzotaRichText, { type AssetItem } from "@/components/layout/AzotaRichText";
import ExamClassroomScopePicker, {
  type ExamScope,
  type PickerClassroomOption,
} from "@/components/exam/ExamClassroomScopePicker";
import { DEFAULT_THPT_SUBJECTS } from "@/lib/classroom/classroom-constants";
import { splitQuestionContext, type QuestionType } from "@/lib/exam/azota-markup";
import type { BankPart } from "@/lib/exam/question-bank-draw";
import type { ExamResultMode } from "@/lib/shared/utils";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FolderOpen,
  Layers,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  Shuffle,
  Sparkles,
  Upload,
} from "lucide-react";

interface BankFolderOption {
  id: number;
  subject_name: string;
  name: string;
  description: string;
  total_questions: number;
  part1_count: number;
  part2_count: number;
  part3_count: number;
  part4_count: number;
}

interface DraftQuestionItem {
  bank_question_id: number;
  folder_id: number;
  folder_name: string;
  part: BankPart;
  question_type: QuestionType;
  context_group_key: string;
  context_order: number;
  unit_key: string;
  unit_size: number;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
  assets: Record<string, AssetItem>;
}

interface PreviewUnitBlock {
  unitKey: string;
  part: BankPart;
  contextGroupKey: string;
  contextText: string;
  contextAssets: Record<string, AssetItem>;
  startIndex: number;
  items: Array<{ item: DraftQuestionItem; globalIndex: number; stem: string }>;
}

interface UnsolvableHint {
  part: BankPart;
  requested: number;
  nearest: number[];
}

const PART_META: Array<{
  key: BankPart;
  label: string;
  shortLabel: string;
  defaultPoints: number;
  countField: "part1_count" | "part2_count" | "part3_count" | "part4_count";
}> = [
  {
    key: "I",
    label: "Phần I · Trắc nghiệm",
    shortLabel: "Phần I",
    defaultPoints: 0.25,
    countField: "part1_count",
  },
  {
    key: "II",
    label: "Phần II · Đúng / Sai",
    shortLabel: "Phần II",
    defaultPoints: 1.0,
    countField: "part2_count",
  },
  {
    key: "III",
    label: "Phần III · Trả lời ngắn",
    shortLabel: "Phần III",
    defaultPoints: 0.25,
    countField: "part3_count",
  },
  {
    key: "IV",
    label: "Phần IV · Tự luận",
    shortLabel: "Phần IV",
    defaultPoints: 1.0,
    countField: "part4_count",
  },
];

interface ExamFromBankBuilderProps {
  classrooms: PickerClassroomOption[];
  schoolClassrooms?: PickerClassroomOption[];
  canCreateSchoolExam?: boolean;
  onSwitchDocx: () => void;
  onSwitchManual: () => void;
}

export default function ExamFromBankBuilder({
  classrooms,
  schoolClassrooms = [],
  canCreateSchoolExam = false,
  onSwitchDocx,
  onSwitchManual,
}: ExamFromBankBuilderProps) {
  const router = useRouter();

  // Step 1: Subject & folders (INV-1)
  const [subject, setSubject] = useState("");
  const [folders, setFolders] = useState<BankFolderOption[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [folderError, setFolderError] = useState("");
  const [selectedFolderIds, setSelectedFolderIds] = useState<number[]>([]);

  // Step 2: Part configuration (REQ-15, REQ-16, REQ-19)
  const [partCounts, setPartCounts] = useState<Record<BankPart, number>>({
    I: 0,
    II: 0,
    III: 0,
    IV: 0,
  });
  const [partPoints, setPartPoints] = useState<Record<BankPart, number>>({
    I: 0.25,
    II: 1.0,
    III: 0.25,
    IV: 1.0,
  });
  const [partFolderFilters, setPartFolderFilters] = useState<Record<BankPart, number[]>>({
    I: [],
    II: [],
    III: [],
    IV: [],
  });

  // Step 3: Draft & swap state (REQ-17..21)
  const [draftItems, setDraftItems] = useState<DraftQuestionItem[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState("");
  const [unsolvableHint, setUnsolvableHint] = useState<UnsolvableHint | null>(null);
  const [swappingUnitKey, setSwappingUnitKey] = useState<string | null>(null);
  const [swapNotice, setSwapNotice] = useState<{
    type: "warning" | "success";
    message: string;
  } | null>(null);

  // Step 4: Exam metadata & save state (REQ-22)
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [scope, setScope] = useState<ExamScope>("class");
  const [targetGrade, setTargetGrade] = useState("");
  const [classroomIds, setClassroomIds] = useState<number[]>([]);
  const [durationMinutes, setDurationMinutes] = useState(45);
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
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const folderReqRef = useRef(0);
  const drawSwapReqRef = useRef(0);
  const drawSwapAbortRef = useRef<AbortController | null>(null);

  function cancelInFlightDrawSwap() {
    drawSwapReqRef.current += 1;
    drawSwapAbortRef.current?.abort();
    drawSwapAbortRef.current = null;
    setDrawing(false);
    setSwappingUnitKey(null);
  }

  useEffect(() => {
    return () => {
      drawSwapReqRef.current += 1;
      drawSwapAbortRef.current?.abort();
      drawSwapAbortRef.current = null;
    };
  }, []);

  // Load owned folders whenever subject changes; REQ-14 clears all stale selections/drafts
  useEffect(() => {
    const reqId = ++folderReqRef.current;
    cancelInFlightDrawSwap();

    setSelectedFolderIds([]);
    setPartFolderFilters({ I: [], II: [], III: [], IV: [] });
    setPartCounts({ I: 0, II: 0, III: 0, IV: 0 });
    setDraftItems([]);
    setDrawError("");
    setUnsolvableHint(null);
    setSwapNotice(null);
    setSaveError("");

    if (!subject) {
      setFolders([]);
      setFolderError("");
      setLoadingFolders(false);
      return;
    }

    setLoadingFolders(true);
    setFolderError("");

    fetch(`/api/question-bank/folders?subject_name=${encodeURIComponent(subject)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (reqId !== folderReqRef.current) return;
        if (!res.ok) {
          setFolderError(data.error || "Không thể tải danh sách thư mục kho đề.");
          setFolders([]);
          return;
        }
        setFolders(Array.isArray(data.folders) ? data.folders : []);
      })
      .catch(() => {
        if (reqId !== folderReqRef.current) return;
        setFolderError("Không thể kết nối máy chủ để tải thư mục kho đề.");
        setFolders([]);
      })
      .finally(() => {
        if (reqId === folderReqRef.current) {
          setLoadingFolders(false);
        }
      });
  }, [subject]);

  const selectedFolderSet = useMemo(() => new Set(selectedFolderIds), [selectedFolderIds]);

  const selectedFolders = useMemo(
    () => folders.filter((f) => selectedFolderSet.has(f.id)),
    [folders, selectedFolderSet]
  );

  // Keep per-Part folder filters inside selectedFolderIds
  function toggleFolder(folderId: number) {
    setSelectedFolderIds((prev) => {
      const exists = prev.includes(folderId);
      const next = exists ? prev.filter((id) => id !== folderId) : [...prev, folderId];
      const nextSet = new Set(next);
      setPartFolderFilters((pf) => ({
        I: pf.I.filter((id) => nextSet.has(id)),
        II: pf.II.filter((id) => nextSet.has(id)),
        III: pf.III.filter((id) => nextSet.has(id)),
        IV: pf.IV.filter((id) => nextSet.has(id)),
      }));
      return next;
    });
    setDrawError("");
    setUnsolvableHint(null);
  }

  function toggleAllFolders() {
    if (folders.length === 0) return;
    if (selectedFolderIds.length === folders.length) {
      setSelectedFolderIds([]);
      setPartFolderFilters({ I: [], II: [], III: [], IV: [] });
    } else {
      setSelectedFolderIds(folders.map((f) => f.id));
    }
    setDrawError("");
    setUnsolvableHint(null);
  }

  function togglePartFolder(part: BankPart, folderId: number) {
    setPartFolderFilters((prev) => {
      const current = prev[part];
      const next = current.includes(folderId)
        ? current.filter((id) => id !== folderId)
        : [...current, folderId];
      return { ...prev, [part]: next };
    });
    setDrawError("");
    setUnsolvableHint(null);
  }

  // Compute live available question counts per Part based on selected folders + per-Part filter
  const availableByPart = useMemo(() => {
    const out: Record<BankPart, number> = { I: 0, II: 0, III: 0, IV: 0 };
    for (const meta of PART_META) {
      const narrowed = partFolderFilters[meta.key];
      const activeFolders =
        narrowed.length > 0
          ? selectedFolders.filter((f) => narrowed.includes(f.id))
          : selectedFolders;
      out[meta.key] = activeFolders.reduce(
        (sum, f) => sum + Number(f[meta.countField] || 0),
        0
      );
    }
    return out;
  }, [selectedFolders, partFolderFilters]);

  const totalRequested =
    partCounts.I + partCounts.II + partCounts.III + partCounts.IV;

  const exceedingParts = useMemo(
    () =>
      PART_META.filter((m) => partCounts[m.key] > availableByPart[m.key]).map((m) => ({
        part: m.key,
        requested: partCounts[m.key],
        available: availableByPart[m.key],
      })),
    [partCounts, availableByPart]
  );

  const estimatedTotalPoints = useMemo(() => {
    if (draftItems.length > 0) {
      return (
        Math.round(draftItems.reduce((sum, item) => sum + (Number(item.points) || 0), 0) * 100) /
        100
      );
    }
    const raw =
      partCounts.I * partPoints.I +
      partCounts.II * partPoints.II +
      partCounts.III * partPoints.III +
      partCounts.IV * partPoints.IV;
    return Math.round(raw * 100) / 100;
  }, [draftItems, partCounts, partPoints]);

  function applyPartPointsToDraft(part: BankPart, pts: number) {
    if (!Number.isFinite(pts) || pts <= 0) return;
    setDraftItems((prev) =>
      prev.map((item) => (item.part === part ? { ...item, points: pts } : item))
    );
  }

  function updateItemPoints(globalIndex: number, rawVal: string) {
    const pts = Number(rawVal);
    if (!Number.isFinite(pts) || pts < 0) return;
    setDraftItems((prev) =>
      prev.map((item, idx) => (idx === globalIndex ? { ...item, points: pts } : item))
    );
  }

  async function handleDraw() {
    setDrawError("");
    setUnsolvableHint(null);
    setSwapNotice(null);

    if (!subject) {
      setDrawError("Vui lòng chọn môn học trước khi rút câu hỏi.");
      return;
    }
    if (selectedFolderIds.length === 0) {
      setDrawError("Vui lòng chọn ít nhất 1 thư mục kho đề.");
      return;
    }
    if (totalRequested <= 0) {
      setDrawError("Vui lòng nhập số lượng câu hỏi (ít nhất 1 câu) ở một trong các phần I–IV.");
      return;
    }
    if (totalRequested > 200) {
      setDrawError("Mỗi đề thi hỗ trợ tối đa 200 câu hỏi.");
      return;
    }
    if (exceedingParts.length > 0) {
      const first = exceedingParts[0];
      setDrawError(
        `Phần ${first.part} yêu cầu ${first.requested} câu nhưng các thư mục đã chọn chỉ có tối đa ${first.available} câu.`
      );
      return;
    }

    const reqId = ++drawSwapReqRef.current;
    drawSwapAbortRef.current?.abort();
    const controller = new AbortController();
    drawSwapAbortRef.current = controller;

    setDrawing(true);
    setSwappingUnitKey(null);
    try {
      const res = await fetch("/api/question-bank/draw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "draw",
          subject_name: subject,
          folder_ids: selectedFolderIds,
          parts: PART_META.map((m) => ({
            part: m.key,
            count: partCounts[m.key],
            ...(partFolderFilters[m.key].length > 0
              ? { folder_ids: partFolderFilters[m.key] }
              : {}),
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (reqId !== drawSwapReqRef.current) return;

      if (!res.ok) {
        if (data.code === "UNSOLVABLE_CONTEXT_COMBINATION") {
          setUnsolvableHint({
            part: data.part,
            requested: Number(data.requested || 0),
            nearest: Array.isArray(data.nearest_achievable) ? data.nearest_achievable : [],
          });
        }
        setDrawError(data.error || "Không thể rút câu hỏi từ kho đề.");
        return;
      }

      const rawItems: DraftQuestionItem[] = Array.isArray(data.items) ? data.items : [];
      // Apply configured per-Part points (REQ-19)
      const withPoints = rawItems.map((item) => ({
        ...item,
        points: partPoints[item.part] > 0 ? partPoints[item.part] : item.points || 1,
      }));
      setDraftItems(withPoints);

      if (!title.trim()) {
        setTitle(`Đề kiểm tra ${subject} (${withPoints.length} câu)`);
      }
    } catch (err) {
      if (
        reqId !== drawSwapReqRef.current ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setDrawError("Không thể kết nối máy chủ để rút câu hỏi.");
    } finally {
      if (reqId === drawSwapReqRef.current) {
        setDrawing(false);
        drawSwapAbortRef.current = null;
      }
    }
  }

  async function handleSwapUnit(block: PreviewUnitBlock) {
    if (!subject || selectedFolderIds.length === 0) return;
    if (drawing || swappingUnitKey !== null) return;

    const reqId = ++drawSwapReqRef.current;
    drawSwapAbortRef.current?.abort();
    const controller = new AbortController();
    drawSwapAbortRef.current = controller;

    setSwapNotice(null);
    setSwappingUnitKey(block.unitKey);

    try {
      const excludeIds = draftItems.map((item) => item.bank_question_id);
      const partFilter = partFolderFilters[block.part];

      const res = await fetch("/api/question-bank/draw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "swap",
          subject_name: subject,
          folder_ids: selectedFolderIds,
          swap_part: block.part,
          swap_unit_size: block.items.length,
          exclude_question_ids: excludeIds,
          ...(partFilter.length > 0 ? { swap_folder_ids: partFilter } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (reqId !== drawSwapReqRef.current) return;

      if (!res.ok) {
        setSwapNotice({
          type: "warning",
          message: data.error || "Không thể đổi câu hỏi lúc này.",
        });
        return;
      }

      if (!data.swapped) {
        setSwapNotice({
          type: "warning",
          message:
            data.message ||
            "Kho đề đã chọn đã hết câu hỏi / nhóm đoạn văn chưa dùng để thay thế. Giữ nguyên câu hiện tại.",
        });
        return;
      }

      const replacements: DraftQuestionItem[] = (Array.isArray(data.items) ? data.items : []).map(
        (item: DraftQuestionItem) => ({
          ...item,
          points: partPoints[item.part] > 0 ? partPoints[item.part] : item.points || 1,
        })
      );

      setDraftItems((prev) => {
        const next = [...prev];
        next.splice(block.startIndex, block.items.length, ...replacements);
        return next;
      });
      setSwapNotice({
        type: "success",
        message:
          block.items.length > 1
            ? `Đã đổi thành công nhóm ${block.items.length} câu hỏi Phần ${block.part}.`
            : `Đã đổi thành công 1 câu hỏi Phần ${block.part}.`,
      });
    } catch (err) {
      if (
        reqId !== drawSwapReqRef.current ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setSwapNotice({
        type: "warning",
        message: "Lỗi kết nối khi đổi câu hỏi. Vui lòng thử lại.",
      });
    } finally {
      if (reqId === drawSwapReqRef.current) {
        setSwappingUnitKey(null);
        drawSwapAbortRef.current = null;
      }
    }
  }

  // Group draftItems by Part, then by atomic unit_key for preview rendering
  const groupedPreview = useMemo(() => {
    const byPart: Record<BankPart, PreviewUnitBlock[]> = {
      I: [],
      II: [],
      III: [],
      IV: [],
    };

    let idx = 0;
    while (idx < draftItems.length) {
      const first = draftItems[idx];
      const part = first.part;
      const unitKey = first.unit_key || `q:${first.bank_question_id}`;
      const startIndex = idx;
      const unitItems: Array<{
        item: DraftQuestionItem;
        globalIndex: number;
        stem: string;
      }> = [];

      let contextText = "";
      let contextAssets: Record<string, AssetItem> = {};

      while (
        idx < draftItems.length &&
        draftItems[idx].part === part &&
        (draftItems[idx].unit_key || `q:${draftItems[idx].bank_question_id}`) === unitKey
      ) {
        const cur = draftItems[idx];
        const split = splitQuestionContext(cur.content);
        if (!contextText && split.context) {
          contextText = split.context;
          contextAssets = cur.assets || {};
        }
        unitItems.push({
          item: cur,
          globalIndex: idx,
          stem: split.stem,
        });
        idx++;
      }

      byPart[part].push({
        unitKey,
        part,
        contextGroupKey: first.context_group_key,
        contextText,
        contextAssets,
        startIndex,
        items: unitItems,
      });
    }

    return byPart;
  }, [draftItems]);

  async function handleSaveExam(e: React.FormEvent) {
    e.preventDefault();
    setSaveError("");

    if (!subject) {
      setSaveError("Vui lòng chọn môn học.");
      return;
    }
    if (!title.trim()) {
      setSaveError("Vui lòng nhập tên đề thi.");
      return;
    }
    if (draftItems.length === 0) {
      setSaveError("Vui lòng rút câu hỏi trước khi lưu đề thi.");
      return;
    }
    const invalidPointIdx = draftItems.findIndex(
      (item) => !Number.isFinite(item.points) || item.points <= 0
    );
    if (invalidPointIdx !== -1) {
      setSaveError(`Câu số ${invalidPointIdx + 1} cần có điểm lớn hơn 0.`);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/question-bank/generate-exam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_name: subject,
          source_folder_ids: selectedFolderIds,
          title: title.trim(),
          description: description.trim(),
          classroom_ids: classroomIds,
          scope,
          target_grade: targetGrade,
          duration_minutes: durationMinutes,
          is_published: isPublished,
          show_answers: showAnswers,
          shuffle_questions: shuffleQuestions && shuffleParts.length > 0,
          shuffle_parts: shuffleQuestions ? shuffleParts : [],
          max_attempts: maxAttempts,
          start_time: startTime,
          due_date: dueDate,
          items: draftItems.map((item) => ({
            bank_question_id: item.bank_question_id,
            points: item.points,
          })),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || "Không thể lưu đề thi từ kho đề.");
        return;
      }

      router.push(`/admin/exams/${data.exam.id}`);
    } catch {
      setSaveError("Không thể kết nối máy chủ. Bản nháp vẫn được giữ nguyên, vui lòng thử lưu lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell title="Tạo đề thi từ Kho đề">
      <div className="space-y-6 max-w-6xl">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/exams"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách đề thi</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSwitchDocx}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:border-blue-300 hover:text-blue-700 transition cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Tải file Word (.docx)</span>
            </button>
            <button
              type="button"
              onClick={onSwitchManual}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:border-blue-300 hover:text-blue-700 transition cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Soạn thủ công</span>
            </button>
          </div>
        </div>

        {/* Step 1: Subject & Folder Picker */}
        <section className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-600" />
                <span>1. Chọn Môn học &amp; Thư mục Kho đề</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mỗi đề thi chỉ rút câu hỏi trong cùng 1 môn học. Đổi môn sẽ đặt lại thư mục và bản nháp hiện tại.
              </p>
            </div>
            <div className="w-full sm:w-64">
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">-- Chọn môn học --</option>
                {DEFAULT_THPT_SUBJECTS.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {folderError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{folderError}</span>
            </div>
          )}

          {subject && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Thư mục môn <strong className="text-blue-700">{subject}</strong> (
                  {selectedFolderIds.length}/{folders.length} thư mục đã chọn)
                </span>
                {folders.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleAllFolders}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    {selectedFolderIds.length === folders.length
                      ? "Bỏ chọn tất cả"
                      : "Chọn tất cả thư mục"}
                  </button>
                )}
              </div>

              {loadingFolders ? (
                <div className="py-8 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tải thư mục kho đề...</span>
                </div>
              ) : folders.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 text-center space-y-2">
                  <FolderOpen className="w-8 h-8 text-slate-300 mx-auto" />
                  <div className="text-sm font-semibold text-slate-700">
                    Bạn chưa có thư mục kho đề nào cho môn {subject}
                  </div>
                  <p className="text-xs text-slate-500">
                    Hãy tạo thư mục và nhập câu hỏi trong Kho đề trước khi tạo đề tự động.
                  </p>
                  <Link
                    href="/admin/question-bank"
                    className="inline-flex items-center gap-1.5 mt-1 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Đi tới Kho đề</span>
                  </Link>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {folders.map((folder) => {
                    const checked = selectedFolderSet.has(folder.id);
                    const empty = Number(folder.total_questions || 0) === 0;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => toggleFolder(folder.id)}
                        className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
                          checked
                            ? "border-blue-500 bg-blue-50/70 ring-1 ring-blue-500"
                            : "border-slate-200 bg-white hover:border-blue-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-sm text-slate-800 line-clamp-2">
                            {folder.name}
                          </div>
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                              checked
                                ? "bg-blue-600 border-blue-600 text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5 text-[11px]">
                          <span
                            className={`font-bold px-2 py-0.5 rounded-md ${
                              empty
                                ? "bg-slate-100 text-slate-400"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {folder.total_questions} câu
                          </span>
                          {folder.part1_count > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100/80 text-blue-700 font-medium">
                              PI: {folder.part1_count}
                            </span>
                          )}
                          {folder.part2_count > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-700 font-medium">
                              PII: {folder.part2_count}
                            </span>
                          )}
                          {folder.part3_count > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-100/80 text-teal-700 font-medium">
                              PIII: {folder.part3_count}
                            </span>
                          )}
                          {folder.part4_count > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100/80 text-amber-700 font-medium">
                              PIV: {folder.part4_count}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Step 2: Configure Parts I-IV */}
        {selectedFolderIds.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <span>2. Cấu hình số câu, phạm vi thư mục &amp; thang điểm theo Phần</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Các nhóm câu hỏi dùng chung đoạn văn (<code>[[CTX]]</code>) sẽ luôn được rút nguyên khối và không trùng lặp.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold">
                <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700">
                  Tổng yêu cầu: <strong className="text-blue-700">{totalRequested}</strong> câu
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700">
                  Tổng điểm dự kiến: <strong>{estimatedTotalPoints}</strong>
                </span>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {PART_META.map((meta) => {
                const avail = availableByPart[meta.key];
                const req = partCounts[meta.key];
                const exceeds = req > avail;
                const narrowed = partFolderFilters[meta.key];

                return (
                  <div
                    key={meta.key}
                    className={`rounded-xl border p-4 space-y-3 ${
                      exceeds
                        ? "border-red-300 bg-red-50/40"
                        : "border-slate-200 bg-slate-50/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-800">{meta.label}</span>
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                          avail > 0
                            ? "bg-blue-50 text-blue-700"
                            : "bg-slate-200/70 text-slate-500"
                        }`}
                      >
                        Khả dụng: {avail} câu
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Số câu cần rút
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={req}
                          onChange={(e) => {
                            const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                            setPartCounts((prev) => ({ ...prev, [meta.key]: val }));
                            setDrawError("");
                            setUnsolvableHint(null);
                          }}
                          className={`w-full px-3 py-2 rounded-lg border bg-white text-sm font-semibold outline-none focus:ring-2 ${
                            exceeds
                              ? "border-red-400 text-red-700 focus:ring-red-400"
                              : "border-slate-200 text-slate-800 focus:ring-blue-500"
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Điểm / câu
                        </label>
                        <input
                          type="number"
                          min={0.05}
                          max={100}
                          step={0.05}
                          value={partPoints[meta.key]}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val >= 0) {
                              setPartPoints((prev) => ({ ...prev, [meta.key]: val }));
                              if (draftItems.length > 0 && val > 0) {
                                applyPartPointsToDraft(meta.key, val);
                              }
                            }
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>

                    {exceeds && (
                      <div className="text-xs font-medium text-red-600 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Vượt quá số câu hiện có! Tối đa có thể rút: <strong>{avail}</strong> câu.
                        </span>
                      </div>
                    )}

                    {/* Optional per-Part folder narrowing when > 1 folder selected (REQ-15) */}
                    {selectedFolders.length > 1 && (
                      <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            Lọc thư mục riêng cho {meta.shortLabel}{" "}
                            {narrowed.length === 0 ? "(Tất cả thư mục đã chọn)" : `(${narrowed.length} thư mục)`}
                          </span>
                          {narrowed.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPartFolderFilters((prev) => ({ ...prev, [meta.key]: [] }))
                              }
                              className="text-blue-600 font-semibold hover:underline cursor-pointer"
                            >
                              Dùng tất cả
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedFolders.map((f) => {
                            const active = narrowed.includes(f.id);
                            const fCount = Number(f[meta.countField] || 0);
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => togglePartFolder(meta.key, f.id)}
                                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                                  active
                                    ? "bg-blue-600 border-blue-600 text-white"
                                    : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                                }`}
                              >
                                {f.name} ({fCount})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {drawError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{drawError}</span>
                </div>
                {unsolvableHint && unsolvableHint.nearest.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <span className="text-xs font-semibold text-red-800">
                      Áp dụng nhanh số câu khả dụng cho Phần {unsolvableHint.part}:
                    </span>
                    {unsolvableHint.nearest.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setPartCounts((prev) => ({ ...prev, [unsolvableHint.part]: n }));
                          setDrawError("");
                          setUnsolvableHint(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white border border-red-300 text-red-700 text-xs font-bold hover:bg-red-100 transition cursor-pointer"
                      >
                        Đặt {n} câu
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                type="button"
                disabled={
                  drawing ||
                  swappingUnitKey !== null ||
                  totalRequested <= 0 ||
                  exceedingParts.length > 0
                }
                onClick={handleDraw}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
              >
                {drawing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang rút câu hỏi...</span>
                  </>
                ) : draftItems.length > 0 ? (
                  <>
                    <Shuffle className="w-4 h-4" />
                    <span>Rút lại toàn bộ đề ({totalRequested} câu)</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Rút câu hỏi tạo đề ({totalRequested} câu)</span>
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {/* Step 3: Draft Preview with Swap & Per-Question Points */}
        {draftItems.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-800">
                  3. Xem trước bản nháp ({draftItems.length} câu · Tổng {estimatedTotalPoints} điểm)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kiểm tra câu hỏi, chỉnh điểm từng câu, đổi từng câu / cả nhóm đoạn văn chung hoặc rút lại đề mới.
                </p>
              </div>
              <button
                type="button"
                disabled={drawing || swappingUnitKey !== null}
                onClick={handleDraw}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-100 disabled:opacity-50 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${drawing ? "animate-spin" : ""}`} />
                <span>Rút lại bộ câu hỏi mới</span>
              </button>
            </div>

            {swapNotice && (
              <div
                className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                  swapNotice.type === "warning"
                    ? "bg-amber-50 border-amber-200 text-amber-800"
                    : "bg-emerald-50 border-emerald-200 text-emerald-800"
                }`}
              >
                {swapNotice.type === "warning" ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{swapNotice.message}</span>
              </div>
            )}

            <div className="space-y-6">
              {PART_META.map((meta) => {
                const blocks = groupedPreview[meta.key];
                if (blocks.length === 0) return null;
                const partCount = blocks.reduce((sum, b) => sum + b.items.length, 0);

                return (
                  <div key={meta.key} className="space-y-3">
                    <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200/70">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                        {meta.label}
                      </span>
                      <span className="text-xs font-semibold text-blue-700">
                        {partCount} câu hỏi
                      </span>
                    </div>

                    <div className="space-y-3">
                      {blocks.map((block) => {
                        const isContextGroup = block.items.length > 1 || Boolean(block.contextText);
                        const isSwapping = swappingUnitKey === block.unitKey;

                        return (
                          <div
                            key={`${block.unitKey}-${block.startIndex}`}
                            className={`rounded-xl border overflow-hidden ${
                              isContextGroup
                                ? "border-blue-200 bg-blue-50/20"
                                : "border-slate-200 bg-white"
                            }`}
                          >
                            {isContextGroup && (
                              <div className="px-4 py-3 bg-blue-50/70 border-b border-blue-200/80 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-blue-800">
                                    Nhóm ngữ cảnh chung ({block.items.length} câu liên kết)
                                  </span>
                                  <button
                                    type="button"
                                    disabled={drawing || isSwapping || swappingUnitKey !== null}
                                    onClick={() => handleSwapUnit(block)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-50 disabled:opacity-50 transition cursor-pointer"
                                  >
                                    <RefreshCw
                                      className={`w-3.5 h-3.5 ${isSwapping ? "animate-spin" : ""}`}
                                    />
                                    <span>
                                      {isSwapping
                                        ? "Đang đổi..."
                                        : `Đổi cả nhóm (${block.items.length} câu)`}
                                    </span>
                                  </button>
                                </div>
                                {block.contextText && (
                                  <div className="text-sm text-slate-800 leading-relaxed bg-white/80 p-3 rounded-lg border border-blue-100">
                                    <AzotaRichText
                                      text={block.contextText}
                                      assets={block.contextAssets}
                                    />
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="divide-y divide-slate-100">
                              {block.items.map(({ item, globalIndex, stem }) => (
                                <div key={item.bank_question_id} className="p-4 bg-white space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700 font-bold text-xs border border-blue-200">
                                        Câu {globalIndex + 1}
                                      </span>
                                      {item.folder_name && (
                                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                                          {item.folder_name}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                                        <span>Điểm:</span>
                                        <input
                                          type="number"
                                          min={0.05}
                                          max={100}
                                          step={0.05}
                                          value={item.points}
                                          onChange={(e) =>
                                            updateItemPoints(globalIndex, e.target.value)
                                          }
                                          className="w-18 px-2 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                                        />
                                      </label>

                                      {!isContextGroup && (
                                        <button
                                          type="button"
                                          disabled={drawing || isSwapping || swappingUnitKey !== null}
                                          onClick={() => handleSwapUnit(block)}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-xs font-semibold disabled:opacity-50 transition cursor-pointer"
                                        >
                                          <RefreshCw
                                            className={`w-3.5 h-3.5 ${
                                              isSwapping ? "animate-spin" : ""
                                            }`}
                                          />
                                          <span>{isSwapping ? "Đang đổi..." : "Đổi câu"}</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="text-sm text-slate-800 leading-relaxed">
                                    <AzotaRichText text={stem} assets={item.assets} />
                                  </div>

                                  {item.question_type === "multiple_choice" && (
                                    <div className="grid sm:grid-cols-2 gap-2">
                                      {(["A", "B", "C", "D"] as const).map((opt) => {
                                        const val = item[
                                          `option_${opt.toLowerCase()}` as
                                            | "option_a"
                                            | "option_b"
                                            | "option_c"
                                            | "option_d"
                                        ];
                                        if (!val) return null;
                                        const isCorrect =
                                          item.correct_option.trim().toUpperCase() === opt;
                                        return (
                                          <div
                                            key={opt}
                                            className={`px-3 py-2 rounded-lg border text-xs flex items-start gap-2 ${
                                              isCorrect
                                                ? "border-emerald-400 bg-emerald-50/70 text-emerald-950 font-medium"
                                                : "border-slate-200 text-slate-700"
                                            }`}
                                          >
                                            <span
                                              className={`w-5 h-5 rounded text-[11px] font-bold flex items-center justify-center shrink-0 ${
                                                isCorrect
                                                  ? "bg-emerald-600 text-white"
                                                  : "bg-slate-100 text-slate-600"
                                              }`}
                                            >
                                              {opt}
                                            </span>
                                            <span className="flex-1">
                                              <AzotaRichText text={val} assets={item.assets} />
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {item.question_type === "true_false" && (
                                    <div className="space-y-1.5">
                                      {(["A", "B", "C", "D"] as const).map((opt, subIdx) => {
                                        const val = item[
                                          `option_${opt.toLowerCase()}` as
                                            | "option_a"
                                            | "option_b"
                                            | "option_c"
                                            | "option_d"
                                        ];
                                        if (!val) return null;
                                        const tfParts = (item.correct_option || "").split(",");
                                        const ans = (tfParts[subIdx] || "").trim();
                                        return (
                                          <div
                                            key={opt}
                                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/50 text-xs flex items-start justify-between gap-2"
                                          >
                                            <div className="flex items-start gap-2 flex-1">
                                              <span className="font-bold text-slate-600">
                                                {opt.toLowerCase()})
                                              </span>
                                              <span className="text-slate-700">
                                                <AzotaRichText text={val} assets={item.assets} />
                                              </span>
                                            </div>
                                            {ans && (
                                              <span
                                                className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${
                                                  ans === "Đ" || ans.toUpperCase() === "TRUE"
                                                    ? "bg-emerald-100 text-emerald-700"
                                                    : "bg-rose-100 text-rose-700"
                                                }`}
                                              >
                                                {ans}
                                              </span>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {item.question_type === "short_answer" && (
                                    <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
                                      <span className="font-semibold">Đáp án:</span>
                                      <span className="font-bold">
                                        {item.correct_option || "(Chưa thiết lập)"}
                                      </span>
                                    </div>
                                  )}

                                  {item.explanation && (
                                    <details className="text-xs text-slate-600">
                                      <summary className="cursor-pointer font-semibold text-blue-700 hover:underline">
                                        Xem lời giải chi tiết
                                      </summary>
                                      <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200/80 leading-relaxed">
                                        <AzotaRichText
                                          text={item.explanation}
                                          assets={item.assets}
                                        />
                                      </div>
                                    </details>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Step 4: Exam Metadata & Save Snapshot (REQ-22) */}
        {draftItems.length > 0 && (
          <form
            onSubmit={handleSaveExam}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-bold text-slate-800">
                4. Thông tin đề thi &amp; Lưu bản sao độc lập
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Khi lưu, toàn bộ câu hỏi và hình ảnh sẽ được sao chép độc lập vào đề thi mới. Việc chỉnh sửa hoặc xóa Kho đề sau này sẽ không ảnh hưởng đến đề thi này.
              </p>
            </div>

            {saveError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{saveError}</span>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Tên đề thi *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`VD: Kiểm tra giữa kỳ 1 - ${subject}`}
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
              subjectName={subject}
              lockSubject
              onChangeScope={setScope}
              onChangeTargetGrade={setTargetGrade}
              onChangeClassroomIds={setClassroomIds}
              onChangeSubjectName={() => {
                // Subject is locked to the selected Question Bank subject (INV-1)
              }}
            />

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Thời gian làm bài (phút)
                </label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 45))}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Số lần nộp (0 = không giới hạn)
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
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Thời gian bắt đầu
                </label>
                <input
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Hạn kết thúc
                </label>
                <input
                  type="datetime-local"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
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

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Hiển thị kết quả cho học sinh
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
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
                      <div className="text-xs font-bold">Bật kết quả</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        HS thấy điểm, đáp án &amp; HDG ngay khi nộp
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
                        Hiện điểm ngay; mở đáp án &amp; HDG khi hết hạn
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
                      <div className="text-xs font-bold">Bật điểm</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        HS chỉ thấy điểm khi nộp, ẩn đáp án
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
                        Ẩn điểm &amp; đáp án đến khi GV mở
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={shuffleQuestions}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setShuffleQuestions(checked);
                      if (checked && shuffleParts.length === 0) {
                        setShuffleParts(["I", "II", "III"]);
                      }
                    }}
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                  <span>Trộn câu hỏi &amp; đáp án theo phần khi học sinh làm bài</span>
                </label>
                {shuffleQuestions && (
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    {(
                      [
                        { key: "I", label: "Phần I (Trắc nghiệm)" },
                        { key: "II", label: "Phần II (Đúng/Sai)" },
                        { key: "III", label: "Phần III (Trả lời ngắn)" },
                      ] as const
                    ).map((part) => {
                      const active = shuffleParts.includes(part.key);
                      return (
                        <button
                          key={part.key}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? shuffleParts.filter((k) => k !== part.key)
                              : [...shuffleParts, part.key];
                            if (next.length === 0) {
                              setShuffleQuestions(false);
                              setShuffleParts(["I", "II", "III"]);
                            } else {
                              setShuffleParts(next);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                            active
                              ? "bg-blue-600 border-blue-600 text-white"
                              : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                          }`}
                        >
                          {part.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Hướng dẫn / Mô tả (tùy chọn)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ghi chú cho học sinh trước khi vào thi..."
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang lưu đề thi...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Lưu &amp; Xuất bản đề thi ({draftItems.length} câu)</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </AdminShell>
  );
}

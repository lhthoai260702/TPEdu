"use client";

import { useCallback, useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";

const ExamStatisticsPanel = dynamic(() => import("@/components/ExamStatisticsPanel"), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center text-sm text-slate-400">Đang tải thống kê đề thi...</div>
  ),
});
import { formatDateTime, formatDuration, normalizeExamResultMode, type ExamResultMode } from "@/lib/utils";
import { parseShuffleParts, type ShufflePartKey } from "@/lib/exam-shuffle";
import { getUrlSearchParams, pushUrlParams } from "@/lib/url-history";
import {
  ArrowLeft,
  Award,
  Check,
  ExternalLink,
  CheckCircle2,
  XCircle,
  X,
  Eye,
  EyeOff,
  Users,
  Clock,
  FileText,
  Trophy,
  BarChart3,
  ClipboardCheck,
  ChevronDown,
  Shuffle,
  Repeat,
  Save,
  RotateCcw,
  Pencil,
  Download,
} from "lucide-react";

interface ExamDetail {
  id: number;
  title: string;
  description: string;
  duration_minutes: number;
  share_code: string;
  is_published?: number;
  show_answers: number;
  shuffle_questions?: number;
  shuffle_parts_json?: string;
  max_attempts?: number;
  start_time?: string;
  due_date?: string;
  classroom_id: number | null;
  classroom_ids?: number[];
  classrooms?: ClassroomOption[];
  assets_json?: string;
  classroom_name: string | null;
  scope?: "class" | "grade" | "school";
  target_grade?: string;
}

interface ClassroomOption {
  id: number;
  name: string;
  grade?: string;
  class_type?: "regular" | "review";
}

interface Question {
  id: number;
  order_index: number;
  part: string;
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
}

interface Submission {
  id: number;
  student_user_id?: number | null;
  student_name: string;
  student_class: string;
  answers_json?: string;
  correct_count: number;
  total_questions: number;
  score: number;
  duration_seconds: number;
  submitted_at: string;
}

interface RankedSubmission extends Submission {
  attempt_number: number;
  total_attempts: number;
}

interface AssignedStudent {
  id: number;
  user_id: number | null;
  student_code: string;
  full_name: string;
  classroom_id: number;
  classroom_name: string;
}

export default function AdminExamDetailPage() {
  const params = useParams();
  const id = String(params.id);

  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([]);
  const [schoolClassrooms, setSchoolClassrooms] = useState<ClassroomOption[]>([]);
  const [canCreateSchoolExam, setCanCreateSchoolExam] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [assignedStudents, setAssignedStudents] = useState<AssignedStudent[]>([]);
  const [tab, setTabState] = useState<"submissions" | "statistics" | "questions">("submissions");

  const setTab = useCallback((next: "submissions" | "statistics" | "questions") => {
    setTabState(next);
    pushUrlParams({ tab: next === "submissions" ? null : next });
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      const tabParam = getUrlSearchParams().get("tab");
      if (tabParam === "submissions" || tabParam === "statistics" || tabParam === "questions") {
        setTabState(tabParam);
      } else {
        setTabState("submissions");
      }
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);
  const [attemptTab, setAttemptTab] = useState<number | "best">(1);
  const [showMoreAttemptsDropdown, setShowMoreAttemptsDropdown] = useState(false);
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>("ALL");
  const [showClassDropdown, setShowClassDropdown] = useState(false);
  const [showAttemptsDropdown, setShowAttemptsDropdown] = useState(false);
  const [customAttempts, setCustomAttempts] = useState("");
  const [savingAttempts, setSavingAttempts] = useState(false);
  const [showStartDropdown, setShowStartDropdown] = useState(false);
  const [startTimeDraft, setStartTimeDraft] = useState("");
  const [savingStartTime, setSavingStartTime] = useState(false);
  const [showDueDropdown, setShowDueDropdown] = useState(false);
  const [dueDateDraft, setDueDateDraft] = useState("");
  const [savingDueDate, setSavingDueDate] = useState(false);
  const [togglingPublish, setTogglingPublish] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [togglingShuffle, setTogglingShuffle] = useState(false);
  const [showShuffleDropdown, setShowShuffleDropdown] = useState(false);
  const [detailSub, setDetailSub] = useState<RankedSubmission | null>(null);
  const [detailFilter, setDetailFilter] = useState<"all" | "correct" | "wrong">("all");
  const [answerDrafts, setAnswerDrafts] = useState<Record<number, string>>({});
  const [savingQuestionId, setSavingQuestionId] = useState<number | null>(null);
  const [savedQuestionNotice, setSavedQuestionNotice] = useState<{
    qId: number;
    text: string;
  } | null>(null);
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<{
    content: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: string;
    explanation: string;
    points: string;
  } | null>(null);
  const [editError, setEditError] = useState("");

  const assets = useMemo<Record<string, AssetItem>>(() => {
    if (!exam?.assets_json) return {};
    try {
      return JSON.parse(exam.assets_json);
    } catch {
      return {};
    }
  }, [exam?.assets_json]);

  useEffect(() => {
    Promise.all([
      fetch(`/api/exams/${id}`).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/classrooms").then((r) => (r.ok ? r.json() : null)),
    ]).then(([d, c]) => {
      if (d) {
        setExam(d.exam);
        setQuestions(d.questions || []);
        setSubmissions(d.submissions || []);
        setAssignedStudents(d.assigned_students || []);
        setCanCreateSchoolExam(Boolean(d.can_create_school_exam));
        setSchoolClassrooms(d.school_classrooms || []);
      }
      if (c) {
        setClassrooms(c.classrooms || []);
      }
    });
  }, [id]);

  async function setExamClassrooms(nextIds: number[]) {
    if (!exam) return;
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ classroom_ids: nextIds }),
    });
    if (res.ok) {
      const data = await res.json();
      setExam(data.exam);
      if (Array.isArray(data.assigned_students)) {
        setAssignedStudents(data.assigned_students);
      }
    }
  }

  async function toggleExamClassroom(cid: number) {
    if (!exam) return;
    const current = exam.classroom_ids || (exam.classroom_id ? [exam.classroom_id] : []);
    const nextIds = current.includes(cid)
      ? current.filter((x) => x !== cid)
      : [...current, cid];
    await setExamClassrooms(nextIds);
  }

  async function toggleExamClassroomGroup(ids: number[]) {
    if (!exam || ids.length === 0) return;
    const current = exam.classroom_ids || (exam.classroom_id ? [exam.classroom_id] : []);
    const allSelected = ids.every((id) => current.includes(id));
    const nextIds = allSelected
      ? current.filter((id) => !ids.includes(id))
      : [...new Set([...current, ...ids])];
    await setExamClassrooms(nextIds);
  }

  async function handleExportScoreboard() {
    if (!exam || exportingExcel) return;
    setExportingExcel(true);
    try {
      const params = new URLSearchParams({
        attempt: String(attemptTab),
        class: selectedClassFilter,
      });
      const res = await fetch(`/api/exams/${exam.id}/export?${params.toString()}`);
      if (!res.ok) return;
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const nameMatch = disposition.match(/filename="([^"]+)"/);
      const filename = nameMatch?.[1] || `bang-diem-de-${exam.id}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportingExcel(false);
    }
  }

  async function togglePublish() {
    if (!exam || togglingPublish) return;
    setTogglingPublish(true);
    const nextVal = exam.is_published === 0 ? 1 : 0;
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_published: nextVal }),
    });
    if (res.ok) {
      setExam((prev) => (prev ? { ...prev, is_published: nextVal } : prev));
    }
    setTogglingPublish(false);
  }

  async function updateStartTime(nextVal: string) {
    if (!exam || savingStartTime) return;
    setSavingStartTime(true);
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ start_time: nextVal }),
    });
    if (res.ok) {
      const data = await res.json();
      setExam(data.exam);
      setShowStartDropdown(false);
    }
    setSavingStartTime(false);
  }

  async function updateResultMode(nextVal: ExamResultMode) {
    if (!exam || toggling || normalizeExamResultMode(exam.show_answers) === nextVal) return;
    setToggling(true);
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ show_answers: nextVal }),
    });
    if (res.ok) {
      setExam((prev) => (prev ? { ...prev, show_answers: nextVal } : prev));
    }
    setToggling(false);
  }

  const availableShuffleParts = useMemo<
    Array<{ key: ShufflePartKey; label: string; count: number }>
  >(() => {
    const counts: Record<ShufflePartKey, number> = { I: 0, II: 0, III: 0 };
    for (const q of questions) {
      if (q.question_type === "essay") continue;
      const p = (q.part || "I").trim().toUpperCase();
      if (p === "I" || p === "II" || p === "III") {
        counts[p] += 1;
      }
    }
    const list: Array<{ key: ShufflePartKey; label: string; count: number }> = [];
    if (counts.I > 0) list.push({ key: "I", label: "Phần I · Trắc nghiệm", count: counts.I });
    if (counts.II > 0) list.push({ key: "II", label: "Phần II · Đúng/Sai", count: counts.II });
    if (counts.III > 0)
      list.push({ key: "III", label: "Phần III · Trả lời ngắn", count: counts.III });
    return list;
  }, [questions]);

  const activeShuffleParts = useMemo<ShufflePartKey[]>(() => {
    if (!exam?.shuffle_questions) return [];
    const parsed = parseShuffleParts(exam.shuffle_parts_json);
    if (parsed === null) {
      return availableShuffleParts.map((p) => p.key);
    }
    return parsed;
  }, [exam?.shuffle_questions, exam?.shuffle_parts_json, availableShuffleParts]);

  async function updateShuffleConfig(nextEnabled: boolean, nextParts: ShufflePartKey[]) {
    if (!exam || togglingShuffle) return;
    setTogglingShuffle(true);
    const effectiveEnabled = nextEnabled && nextParts.length > 0;
    const payloadParts = effectiveEnabled ? nextParts : [];
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shuffle_questions: effectiveEnabled,
        shuffle_parts: payloadParts,
      }),
    });
    if (res.ok) {
      setExam((prev) =>
        prev
          ? {
              ...prev,
              shuffle_questions: effectiveEnabled ? 1 : 0,
              shuffle_parts_json: effectiveEnabled ? JSON.stringify(payloadParts) : "",
            }
          : prev
      );
    }
    setTogglingShuffle(false);
  }

  async function updateMaxAttempts(nextVal: number) {
    if (!exam || savingAttempts) return;
    const safeVal = Math.max(0, Math.floor(nextVal));
    setSavingAttempts(true);
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ max_attempts: safeVal }),
    });
    if (res.ok) {
      setExam((prev) => (prev ? { ...prev, max_attempts: safeVal } : prev));
      setShowAttemptsDropdown(false);
      setCustomAttempts("");
    }
    setSavingAttempts(false);
  }

  async function updateDueDate(nextDueDate: string) {
    if (!exam || savingDueDate) return;
    setSavingDueDate(true);
    const res = await fetch(`/api/exams/${exam.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ due_date: nextDueDate }),
    });
    if (res.ok) {
      setExam((prev) => (prev ? { ...prev, due_date: nextDueDate } : prev));
      setShowDueDropdown(false);
    }
    setSavingDueDate(false);
  }

  function setQuestionDraft(qId: number, originalVal: string, nextVal: string) {
    if (savedQuestionNotice?.qId === qId) setSavedQuestionNotice(null);
    setAnswerDrafts((prev) => {
      const next = { ...prev };
      if (nextVal.trim() === originalVal.trim()) {
        delete next[qId];
      } else {
        next[qId] = nextVal;
      }
      return next;
    });
  }

  function cancelQuestionDraft(qId: number) {
    setAnswerDrafts((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
  }

  function toggleTfDraft(q: Question, subIdx: number) {
    const currentVal = answerDrafts[q.id] ?? q.correct_option;
    const parts = (currentVal || "Đ,Đ,Đ,Đ").split(",").map((s) => s.trim().toUpperCase() || "Đ");
    while (parts.length < 4) parts.push("Đ");
    parts[subIdx] = parts[subIdx] === "Đ" ? "S" : "Đ";
    setQuestionDraft(q.id, q.correct_option, parts.join(","));
  }

  async function handleSaveSingleQuestion(q: Question) {
    if (!exam || savingQuestionId !== null) return;
    const draft = (answerDrafts[q.id] ?? "").trim();
    if (!draft) return;

    setSavingQuestionId(q.id);
    try {
      const res = await fetch(`/api/exams/${exam.id}/answers`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updates: [{ question_id: q.id, correct_option: draft }],
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.questions)) setQuestions(data.questions);
        if (Array.isArray(data.submissions)) setSubmissions(data.submissions);
        cancelQuestionDraft(q.id);
        setSavedQuestionNotice({
          qId: q.id,
          text:
            data.regradedSubmissionCount > 0
              ? `Đã cập nhật đáp án và chấm lại ${data.regradedSubmissionCount} bài nộp.`
              : "Đã cập nhật đáp án mới.",
        });
      }
    } finally {
      setSavingQuestionId(null);
    }
  }

  function startEditingQuestion(q: Question) {
    cancelQuestionDraft(q.id);
    setEditError("");
    setEditingQuestionId(q.id);
    setEditDraft({
      content: q.content || "",
      option_a: q.option_a || "",
      option_b: q.option_b || "",
      option_c: q.option_c || "",
      option_d: q.option_d || "",
      correct_option: q.correct_option || "",
      explanation: q.explanation || "",
      points: String(q.points ?? 0.25),
    });
  }

  function cancelEditingQuestion() {
    setEditingQuestionId(null);
    setEditDraft(null);
    setEditError("");
  }

  function toggleEditDraftTf(subIdx: number) {
    setEditDraft((prev) => {
      if (!prev) return prev;
      const parts = (prev.correct_option || "Đ,Đ,Đ,Đ")
        .split(",")
        .map((s) => s.trim().toUpperCase() || "Đ");
      while (parts.length < 4) parts.push("Đ");
      parts[subIdx] = parts[subIdx] === "Đ" ? "S" : "Đ";
      return { ...prev, correct_option: parts.join(",") };
    });
  }

  async function handleSaveEditedQuestion(q: Question) {
    if (!exam || !editDraft || savingQuestionId !== null) return;
    const trimmedContent = editDraft.content.trim();
    if (!trimmedContent) {
      setEditError("Nội dung câu hỏi không được để trống.");
      return;
    }
    const parsedPoints = Number(editDraft.points);
    if (!Number.isFinite(parsedPoints) || parsedPoints <= 0) {
      setEditError("Điểm câu hỏi phải lớn hơn 0.");
      return;
    }

    setEditError("");
    setSavingQuestionId(q.id);
    try {
      const res = await fetch(`/api/exams/${exam.id}/questions/${q.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: trimmedContent,
          option_a: editDraft.option_a.trim(),
          option_b: editDraft.option_b.trim(),
          option_c: editDraft.option_c.trim(),
          option_d: editDraft.option_d.trim(),
          correct_option: editDraft.correct_option.trim(),
          explanation: editDraft.explanation.trim(),
          points: parsedPoints,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || "Không thể lưu câu hỏi. Vui lòng thử lại.");
        return;
      }
      if (Array.isArray(data.questions)) setQuestions(data.questions);
      if (Array.isArray(data.submissions)) setSubmissions(data.submissions);
      cancelEditingQuestion();
      setSavedQuestionNotice({
        qId: q.id,
        text:
          data.regradedSubmissionCount > 0
            ? `Đã lưu câu hỏi và chấm lại ${data.regradedSubmissionCount} bài nộp.`
            : "Đã lưu thay đổi câu hỏi.",
      });
    } catch {
      setEditError("Lỗi kết nối khi lưu câu hỏi.");
    } finally {
      setSavingQuestionId(null);
    }
  }

  const avgScore =
    submissions.length > 0
      ? (submissions.reduce((s, r) => s + r.score, 0) / submissions.length).toFixed(2)
      : "—";
  const maxScore =
    submissions.length > 0
      ? Math.max(...submissions.map((s) => s.score)).toFixed(2)
      : "—";

  // Assign attempt_number (1, 2, ...) per student chronologically, and compute best score per student
  const attemptData = useMemo(() => {
    const byStudent = new Map<string, Submission[]>();
    const chrono = [...submissions].sort((a, b) => a.id - b.id);
    for (const sub of chrono) {
      const sKey = sub.student_user_id
        ? `u:${sub.student_user_id}`
        : `n:${(sub.student_name || "").trim().toLowerCase()}`;
      if (!byStudent.has(sKey)) byStudent.set(sKey, []);
      byStudent.get(sKey)!.push(sub);
    }

    const byAttempt = new Map<number, RankedSubmission[]>();
    const bestPerStudent: RankedSubmission[] = [];
    let maxRecordedAttempt = 0;

    for (const list of byStudent.values()) {
      const totalAttempts = list.length;
      if (totalAttempts > maxRecordedAttempt) {
        maxRecordedAttempt = totalAttempts;
      }

      let best: RankedSubmission | null = null;
      list.forEach((sub, idx) => {
        const attemptNumber = idx + 1;
        const ranked: RankedSubmission = {
          ...sub,
          attempt_number: attemptNumber,
          total_attempts: totalAttempts,
        };
        if (!byAttempt.has(attemptNumber)) byAttempt.set(attemptNumber, []);
        byAttempt.get(attemptNumber)!.push(ranked);

        if (
          !best ||
          ranked.score > best.score ||
          (ranked.score === best.score && ranked.duration_seconds < best.duration_seconds)
        ) {
          best = ranked;
        }
      });

      if (best) {
        bestPerStudent.push(best);
      }
    }

    for (const [k, arr] of byAttempt.entries()) {
      arr.sort((a, b) => b.score - a.score || a.duration_seconds - b.duration_seconds || b.id - a.id);
      byAttempt.set(k, arr);
    }
    bestPerStudent.sort(
      (a, b) => b.score - a.score || a.duration_seconds - b.duration_seconds || b.id - a.id
    );

    const configuredMax = exam?.max_attempts ?? 1;
    const tabCount = Math.max(
      maxRecordedAttempt,
      configuredMax > 0 ? Math.min(configuredMax, 10) : 1,
      1
    );
    const attemptNumbers = Array.from({ length: tabCount }, (_, i) => i + 1);

    return {
      byAttempt,
      bestPerStudent,
      attemptNumbers,
      uniqueStudentCount: byStudent.size,
    };
  }, [submissions, exam?.max_attempts]);

  const activeSubmissions = useMemo<RankedSubmission[]>(() => {
    if (attemptTab === "best") {
      return attemptData.bestPerStudent;
    }
    return attemptData.byAttempt.get(attemptTab) || [];
  }, [attemptData, attemptTab]);

  // All class names present in any submission or assigned classroom (for stable class filter chips)
  const allClassNames = useMemo(() => {
    const set = new Set<string>();
    for (const sub of submissions) {
      set.add((sub.student_class || "").trim() || "Chưa phân lớp");
    }
    for (const st of assignedStudents) {
      if (st.classroom_name.trim()) {
        set.add(st.classroom_name.trim());
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, "vi"));
  }, [submissions, assignedStudents]);

  // Show unsubmitted assigned students on "Lần 1" and "Điểm cao nhất" tabs
  const showUnsubmitted = attemptTab === 1 || attemptTab === "best";

  const unsubmittedByClass = useMemo(() => {
    const submittedUserIds = new Set<number>();
    const submittedNameClassKeys = new Set<string>();
    for (const sub of submissions) {
      if (sub.student_user_id) {
        submittedUserIds.add(sub.student_user_id);
      }
      const nameNorm = (sub.student_name || "").trim().toLowerCase();
      const classNorm = (sub.student_class || "").trim().toLowerCase();
      if (nameNorm) {
        submittedNameClassKeys.add(`${classNorm}::${nameNorm}`);
      }
    }

    const map = new Map<string, AssignedStudent[]>();
    for (const st of assignedStudents) {
      const hasSubmittedById = st.user_id !== null && submittedUserIds.has(st.user_id);
      const classNorm = st.classroom_name.trim().toLowerCase();
      const nameNorm = st.full_name.trim().toLowerCase();
      const hasSubmittedByName = submittedNameClassKeys.has(`${classNorm}::${nameNorm}`);
      if (hasSubmittedById || hasSubmittedByName) continue;

      const classKey = st.classroom_name.trim() || "Chưa phân lớp";
      if (!map.has(classKey)) map.set(classKey, []);
      map.get(classKey)!.push(st);
    }

    for (const [k, arr] of map.entries()) {
      arr.sort((a, b) => a.full_name.localeCompare(b.full_name, "vi"));
      map.set(k, arr);
    }

    return map;
  }, [submissions, assignedStudents]);

  // Group active-tab submissions (+ unsubmitted students on Lần 1 / Điểm cao nhất) by classroom name
  const groupedByClass = useMemo(() => {
    const groups = new Map<
      string,
      { submissions: RankedSubmission[]; unsubmitted: AssignedStudent[] }
    >();
    for (const sub of activeSubmissions) {
      const key = (sub.student_class || "").trim() || "Chưa phân lớp";
      if (!groups.has(key)) groups.set(key, { submissions: [], unsubmitted: [] });
      groups.get(key)!.submissions.push(sub);
    }
    if (showUnsubmitted) {
      for (const [cls, missingList] of unsubmittedByClass.entries()) {
        if (!groups.has(cls)) groups.set(cls, { submissions: [], unsubmitted: [] });
        groups.get(cls)!.unsubmitted = missingList;
      }
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi"));
  }, [activeSubmissions, showUnsubmitted, unsubmittedByClass]);

  const visibleGroups =
    selectedClassFilter === "ALL"
      ? groupedByClass
      : groupedByClass.filter(([cls]) => cls === selectedClassFilter);

  // Per-question graded breakdown for the currently inspected student submission
  const detailBreakdown = useMemo(() => {
    if (!detailSub) return [];
    let answersMap: Record<string, string> = {};
    try {
      const parsed = JSON.parse(detailSub.answers_json || "{}");
      if (parsed && typeof parsed === "object") answersMap = parsed as Record<string, string>;
    } catch {
      answersMap = {};
    }

    const normShort = (v: string) => v.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");

    return questions.map((q) => {
      const qType = q.question_type || "multiple_choice";
      const selectedRaw = String(answersMap[String(q.id)] || "").trim();
      const isBlank =
        !selectedRaw || (qType === "true_false" && selectedRaw.replace(/,/g, "").trim() === "");

      let isCorrect = false;
      let earnedPoints = 0;

      if (!isBlank) {
        if (qType === "multiple_choice") {
          isCorrect = selectedRaw.toUpperCase() === q.correct_option.trim().toUpperCase();
          if (isCorrect) earnedPoints = q.points;
        } else if (qType === "true_false") {
          const expected = q.correct_option.split(",").map((s) => s.trim().toUpperCase());
          const student = selectedRaw.split(",").map((s) => s.trim().toUpperCase());
          let matched = 0;
          for (let i = 0; i < 4; i++) {
            if (student[i] && expected[i] && student[i] === expected[i]) matched += 1;
          }
          const ratioMap: Record<number, number> = { 0: 0, 1: 0.1, 2: 0.25, 3: 0.5, 4: 1.0 };
          earnedPoints = Math.round(q.points * (ratioMap[matched] ?? 0) * 100) / 100;
          if (matched === 4) isCorrect = true;
        } else if (qType === "short_answer") {
          isCorrect = normShort(selectedRaw) === normShort(q.correct_option);
          if (isCorrect) earnedPoints = q.points;
        }
      }

      return {
        question: q,
        qType,
        selectedRaw,
        isBlank,
        isCorrect,
        earnedPoints,
      };
    });
  }, [detailSub, questions]);

  const selectedClassIds = exam?.classroom_ids || (exam?.classroom_id ? [exam.classroom_id] : []);
  const selectedClassNames =
    exam?.classrooms && exam.classrooms.length > 0
      ? exam.classrooms.map((c) => c.name).join(", ")
      : exam?.classroom_name || "Giao tự do (Tất cả)";

  return (
    <AdminShell title="Chi tiết đề thi">
      <div className="space-y-6">
        {/* Top Breadcrumb Bar */}
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/admin/exams"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-blue-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách đề thi</span>
          </Link>

          {exam && (
            <div className="flex items-center gap-2">
              <Link
                href={`/exam/${exam.share_code}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition shadow-xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Xem trang thi</span>
              </Link>
            </div>
          )}
        </div>

        {/* Hero Exam Info & Quick Settings Card */}
        {exam && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 md:p-6">
            <div className="flex flex-col gap-5">
              {/* Top: Title & Metadata */}
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <FileText className="w-3.5 h-3.5" />
                    {questions.length} câu hỏi
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="w-3.5 h-3.5" />
                    {exam.duration_minutes} phút
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 leading-snug">{exam.title}</h2>
                {exam.description && (
                  <p className="text-xs text-slate-500 max-w-3xl">{exam.description}</p>
                )}
              </div>

              {/* Bottom: Clean Quick Settings Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-4 border-t border-slate-100">
                {/* Multi-Classroom Select Popover */}
                <div className="relative min-w-0">
                  <button
                    type="button"
                    onClick={() => setShowClassDropdown((v) => !v)}
                    className="w-full h-full bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl px-3.5 py-2 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                      <Users className="w-3 h-3" />
                      <span>
                        Lớp thi{" "}
                        {selectedClassIds.length > 0 ? `(${selectedClassIds.length})` : ""}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-800 truncate max-w-[180px]">
                        {selectedClassNames}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </button>

                  {showClassDropdown && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowClassDropdown(false)}
                      />
                      <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-30 space-y-1 max-h-80 overflow-y-auto">
                        <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 uppercase flex items-center justify-between">
                          <span>Chọn các lớp thi</span>
                          {canCreateSchoolExam && (
                            <span className="text-[10px] text-indigo-600 normal-case font-semibold">
                              Cấp Khối/Trường
                            </span>
                          )}
                        </div>
                        {(() => {
                          const mergedMap = new Map<number, ClassroomOption>();
                          for (const c of classrooms) mergedMap.set(c.id, c);
                          if (canCreateSchoolExam) {
                            for (const c of schoolClassrooms) {
                              if (!mergedMap.has(c.id)) mergedMap.set(c.id, c);
                            }
                          }
                          const allSelectable = [...mergedMap.values()];
                          if (allSelectable.length === 0) {
                            return (
                              <div className="px-2.5 py-2 text-xs text-slate-400">
                                Chưa có lớp học nào.
                              </div>
                            );
                          }
                          if (!canCreateSchoolExam) {
                            return allSelectable.map((c) => {
                              const checked = selectedClassIds.includes(c.id);
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => toggleExamClassroom(c.id)}
                                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                                    checked
                                      ? "bg-blue-50 text-blue-800 font-semibold"
                                      : "text-slate-700 hover:bg-slate-50"
                                  }`}
                                >
                                  <span className="truncate">{c.name}</span>
                                  <span
                                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                      checked
                                        ? "bg-blue-600 border-blue-600 text-white"
                                        : "border-slate-300 bg-white"
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3" />}
                                  </span>
                                </button>
                              );
                            });
                          }

                          const byGrade = new Map<string, ClassroomOption[]>();
                          for (const c of allSelectable) {
                            const g = (c.grade || "Khác").trim() || "Khác";
                            if (!byGrade.has(g)) byGrade.set(g, []);
                            byGrade.get(g)!.push(c);
                          }
                          const sortedGroups = [...byGrade.entries()].sort((a, b) =>
                            a[0].localeCompare(b[0], "vi")
                          );
                          return sortedGroups.map(([gradeName, list]) => {
                            const groupIds = list.map((c) => c.id);
                            const allInGroup = groupIds.every((gid) =>
                              selectedClassIds.includes(gid)
                            );
                            return (
                              <div key={gradeName} className="pt-1 first:pt-0">
                                <div className="px-2.5 py-1 flex items-center justify-between">
                                  <span className="text-[10px] font-bold uppercase text-slate-400">
                                    {gradeName}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => toggleExamClassroomGroup(groupIds)}
                                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                                  >
                                    {allInGroup ? "Bỏ khối" : "Chọn khối"}
                                  </button>
                                </div>
                                {list
                                  .slice()
                                  .sort((a, b) => a.name.localeCompare(b.name, "vi"))
                                  .map((c) => {
                                    const checked = selectedClassIds.includes(c.id);
                                    return (
                                      <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => toggleExamClassroom(c.id)}
                                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                                          checked
                                            ? "bg-blue-50 text-blue-800 font-semibold"
                                            : "text-slate-700 hover:bg-slate-50"
                                        }`}
                                      >
                                        <span className="truncate">{c.name}</span>
                                        <span
                                          className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                            checked
                                              ? "bg-blue-600 border-blue-600 text-white"
                                              : "border-slate-300 bg-white"
                                          }`}
                                        >
                                          {checked && <Check className="w-3 h-3" />}
                                        </span>
                                      </button>
                                    );
                                  })}
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </>
                  )}
                </div>

                {/* Publish / Hide Exam Toggle Switch */}
                <button
                  type="button"
                  onClick={togglePublish}
                  disabled={togglingPublish}
                  className="w-full min-w-0 bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl px-3.5 py-2 flex items-center justify-between gap-3 text-left transition cursor-pointer disabled:opacity-60"
                >
                  <div>
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                      {exam.is_published !== 0 ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <EyeOff className="w-3 h-3 text-slate-500" />
                      )}
                      <span>Trạng thái đề</span>
                    </div>
                    <div
                      className={`text-sm font-semibold ${
                        exam.is_published !== 0 ? "text-emerald-700" : "text-slate-600"
                      }`}
                    >
                      {exam.is_published !== 0 ? "Đang bật" : "Đang tắt"}
                    </div>
                  </div>
                  <span
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      exam.is_published !== 0
                        ? "bg-emerald-500 justify-end"
                        : "bg-slate-300 justify-start"
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                  </span>
                </button>

                {/* Publish Results Mode Selector */}
                <div className="w-full min-w-0 bg-slate-50/80 border border-slate-200/80 rounded-xl px-3.5 py-2 flex flex-col justify-center">
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                    {normalizeExamResultMode(exam.show_answers) === 1 ? (
                      <Eye className="w-3 h-3 text-emerald-600" />
                    ) : normalizeExamResultMode(exam.show_answers) === 3 ? (
                      <Clock className="w-3 h-3 text-indigo-600" />
                    ) : normalizeExamResultMode(exam.show_answers) === 2 ? (
                      <Award className="w-3 h-3 text-blue-600" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-amber-600" />
                    )}
                    <span>Kết quả HS</span>
                  </div>
                  <select
                    value={normalizeExamResultMode(exam.show_answers)}
                    disabled={toggling}
                    onChange={(e) =>
                      updateResultMode(normalizeExamResultMode(Number(e.target.value)))
                    }
                    className={`w-full bg-transparent text-sm font-semibold focus:outline-none cursor-pointer disabled:opacity-60 ${
                      normalizeExamResultMode(exam.show_answers) === 1
                        ? "text-emerald-700"
                        : normalizeExamResultMode(exam.show_answers) === 3
                        ? "text-indigo-700"
                        : normalizeExamResultMode(exam.show_answers) === 2
                        ? "text-blue-700"
                        : "text-amber-700"
                    }`}
                  >
                    <option value={1}>Bật kết quả (điểm, đáp án &amp; HDG)</option>
                    <option value={3}>Mở đáp án &amp; HDG sau hạn nộp</option>
                    <option value={2}>Bật điểm (ẩn đáp án &amp; HDG)</option>
                    <option value={0}>Tắt kết quả (ẩn hết)</option>
                  </select>
                </div>

                {/* Shuffle Questions Toggle Switch */}
                <div className="relative min-w-0">
                  <button
                    type="button"
                    onClick={() => setShowShuffleDropdown((v) => !v)}
                    disabled={togglingShuffle}
                    title="Chọn các phần muốn trộn câu hỏi và đáp án"
                    className="w-full h-full min-w-0 bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl px-3.5 py-2 flex items-center justify-between gap-3 text-left transition cursor-pointer disabled:opacity-60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                        <Shuffle
                          className={`w-3 h-3 ${
                            exam.shuffle_questions ? "text-indigo-600" : "text-slate-400"
                          }`}
                        />
                        <span>Trộn đề</span>
                      </div>
                      <div
                        className={`text-sm font-semibold truncate ${
                          exam.shuffle_questions ? "text-indigo-700" : "text-slate-600"
                        }`}
                      >
                        {exam.shuffle_questions
                          ? activeShuffleParts.length > 0 &&
                            activeShuffleParts.length < availableShuffleParts.length
                            ? `Phần ${activeShuffleParts.join(", ")}`
                            : "Đang bật trộn"
                          : "Không trộn"}
                      </div>
                    </div>
                    <span
                      className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        exam.shuffle_questions
                          ? "bg-indigo-600 justify-end"
                          : "bg-slate-300 justify-start"
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                    </span>
                  </button>

                  {showShuffleDropdown && (
                    <div className="absolute left-0 sm:right-0 sm:left-auto top-full mt-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl p-3.5 z-30 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <span className="text-xs font-bold text-slate-800">
                          Chọn phần muốn trộn
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowShuffleDropdown(false)}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {availableShuffleParts.length === 0 ? (
                        <div className="text-xs text-slate-500 py-1">
                          Đề thi hiện không có phần nào hỗ trợ trộn.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {availableShuffleParts.map((part) => {
                            const checked = activeShuffleParts.includes(part.key);
                            return (
                              <button
                                key={part.key}
                                type="button"
                                disabled={togglingShuffle}
                                onClick={() => {
                                  const next = checked
                                    ? activeShuffleParts.filter((k) => k !== part.key)
                                    : [...activeShuffleParts, part.key];
                                  updateShuffleConfig(next.length > 0, next);
                                }}
                                className={`w-full px-3 py-2 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-60 ${
                                  checked
                                    ? "border-indigo-500 bg-indigo-50 text-indigo-900"
                                    : "border-slate-200 hover:border-indigo-300 text-slate-700"
                                }`}
                              >
                                <span className="flex items-center gap-2">
                                  <span
                                    className={`w-4 h-4 rounded flex items-center justify-center border ${
                                      checked
                                        ? "bg-indigo-600 border-indigo-600 text-white"
                                        : "border-slate-300 bg-white"
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3" />}
                                  </span>
                                  <span>{part.label}</span>
                                </span>
                                <span className="text-[11px] text-slate-400 font-medium">
                                  {part.count} câu
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          disabled={togglingShuffle || availableShuffleParts.length === 0}
                          onClick={() =>
                            updateShuffleConfig(
                              true,
                              availableShuffleParts.map((p) => p.key)
                            )
                          }
                          className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer disabled:opacity-50"
                        >
                          Trộn tất cả
                        </button>
                        <button
                          type="button"
                          disabled={togglingShuffle || !exam.shuffle_questions}
                          onClick={() => updateShuffleConfig(false, [])}
                          className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer disabled:opacity-40"
                        >
                          Tắt trộn đề
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Max Attempts Selector Popover */}
                <div className="relative min-w-0">
                  <button
                    type="button"
                    disabled={savingAttempts}
                    onClick={() => setShowAttemptsDropdown((v) => !v)}
                    className="w-full h-full bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl px-3.5 py-2 text-left transition cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                      <Repeat className="w-3 h-3 text-blue-600" />
                      <span>Số lần nộp</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-800">
                        {(exam.max_attempts ?? 1) === 0
                          ? "Không giới hạn"
                          : `${exam.max_attempts ?? 1} lần`}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </button>

                  {showAttemptsDropdown && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowAttemptsDropdown(false)}
                      />
                      <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-30 space-y-1">
                        <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 uppercase">
                          Số lần nộp tối đa
                        </div>
                        {[
                          { label: "1 lần (mặc định)", val: 1 },
                          { label: "2 lần", val: 2 },
                          { label: "3 lần", val: 3 },
                          { label: "5 lần", val: 5 },
                          { label: "Không giới hạn", val: 0 },
                        ].map((opt) => {
                          const active = (exam.max_attempts ?? 1) === opt.val;
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => updateMaxAttempts(opt.val)}
                              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                                active
                                  ? "bg-blue-50 text-blue-800 font-semibold"
                                  : "text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <span>{opt.label}</span>
                              {active && <Check className="w-3.5 h-3.5 text-blue-600" />}
                            </button>
                          );
                        })}
                        <div className="pt-1.5 mt-1 border-t border-slate-100 flex items-center gap-1.5 px-1">
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={customAttempts}
                            onChange={(e) => setCustomAttempts(e.target.value)}
                            placeholder="Nhập số khác..."
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <button
                            type="button"
                            disabled={customAttempts.trim() === "" || savingAttempts}
                            onClick={() => updateMaxAttempts(Number(customAttempts))}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer shrink-0"
                          >
                            Lưu
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Start Time Selector Popover */}
                <div className="relative min-w-0">
                  <button
                    type="button"
                    disabled={savingStartTime}
                    onClick={() => {
                      setStartTimeDraft(exam.start_time || "");
                      setShowStartDropdown((v) => !v);
                    }}
                    className="w-full h-full bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl px-3.5 py-2 text-left transition cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                      <Clock className="w-3 h-3 text-emerald-600" />
                      <span>Thời gian mở</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-semibold truncate ${
                          exam.start_time ? "text-emerald-700" : "text-slate-600"
                        }`}
                      >
                        {exam.start_time ? formatDateTime(exam.start_time) : "Mở ngay"}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </button>

                  {showStartDropdown && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowStartDropdown(false)}
                      />
                      <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-30 space-y-2.5">
                        <div className="text-[11px] font-semibold text-slate-400 uppercase">
                          Hẹn giờ mở đề thi
                        </div>
                        <input
                          type="datetime-local"
                          value={startTimeDraft}
                          onChange={(e) => setStartTimeDraft(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={savingStartTime}
                            onClick={() => updateStartTime("")}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-medium cursor-pointer"
                          >
                            Mở ngay
                          </button>
                          <button
                            type="button"
                            disabled={savingStartTime}
                            onClick={() => updateStartTime(startTimeDraft)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                          >
                            Lưu giờ mở
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Due Date Selector Popover */}
                <div className="relative min-w-0">
                  <button
                    type="button"
                    disabled={savingDueDate}
                    onClick={() => {
                      setDueDateDraft(exam.due_date || "");
                      setShowDueDropdown((v) => !v);
                    }}
                    className="w-full h-full bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl px-3.5 py-2 text-left transition cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                      <Clock className="w-3 h-3 text-rose-600" />
                      <span>Hạn thực hiện</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-semibold truncate ${
                          exam.due_date ? "text-rose-700" : "text-slate-600"
                        }`}
                      >
                        {exam.due_date ? formatDateTime(exam.due_date) : "Không giới hạn"}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </button>

                  {showDueDropdown && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowDueDropdown(false)}
                      />
                      <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-30 space-y-2.5">
                        <div className="text-[11px] font-semibold text-slate-400 uppercase">
                          Đặt hạn chót nộp bài
                        </div>
                        <input
                          type="datetime-local"
                          value={dueDateDraft}
                          onChange={(e) => setDueDateDraft(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={savingDueDate}
                            onClick={() => updateDueDate("")}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-medium cursor-pointer"
                          >
                            Bỏ giới hạn
                          </button>
                          <button
                            type="button"
                            disabled={savingDueDate}
                            onClick={() => updateDueDate(dueDateDraft)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                          >
                            Lưu hạn
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Summary Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Số lượt nộp bài</div>
              <div className="text-xl font-bold text-slate-800">{submissions.length}</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Điểm trung bình</div>
              <div className="text-xl font-bold text-indigo-700">{avgScore}</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Điểm cao nhất</div>
              <div className="text-xl font-bold text-emerald-600">{maxScore}</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Cấu trúc đề</div>
              <div className="text-xl font-bold text-slate-800">
                {questions.length} câu · {exam?.duration_minutes ?? 0}p
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-slate-200/80 w-fit">
          <button
            onClick={() => setTab("submissions")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              tab === "submissions"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            Bảng điểm học sinh ({submissions.length})
          </button>
          <button
            onClick={() => setTab("statistics")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              tab === "statistics"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Thống kê &amp; Điểm</span>
          </button>
          <button
            onClick={() => setTab("questions")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              tab === "questions"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            Nội dung đề &amp; Đáp án ({questions.length})
          </button>
        </div>

        {tab === "submissions" ? (
          <div className="space-y-4">
            {/* Attempt Tabs Bar (Lần 1, Lần 2, Lần 3, [Lần khác ▾], Điểm cao nhất) */}
            {(() => {
              const inlineAttempts =
                attemptData.attemptNumbers.length <= 4
                  ? attemptData.attemptNumbers
                  : attemptData.attemptNumbers.slice(0, 3);
              const overflowAttempts =
                attemptData.attemptNumbers.length <= 4
                  ? []
                  : attemptData.attemptNumbers.slice(3);
              const activeOverflowAttempt =
                typeof attemptTab === "number" && overflowAttempts.includes(attemptTab)
                  ? attemptTab
                  : null;

              return (
                <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {inlineAttempts.map((num) => {
                      const count = attemptData.byAttempt.get(num)?.length ?? 0;
                      const active = attemptTab === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => {
                            setAttemptTab(num);
                            setShowMoreAttemptsDropdown(false);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                            active
                              ? "bg-blue-600 text-white shadow-xs"
                              : "bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/70"
                          }`}
                        >
                          <span>Lần {num}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                              active ? "bg-white/20 text-white" : "bg-slate-200/80 text-slate-600"
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}

                    {overflowAttempts.length > 0 && (
                      <div className="relative">
                        {showMoreAttemptsDropdown && (
                          <div
                            className="fixed inset-0 z-10"
                            onClick={() => setShowMoreAttemptsDropdown(false)}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setShowMoreAttemptsDropdown((prev) => !prev)}
                          className={`relative z-20 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                            activeOverflowAttempt !== null
                              ? "bg-blue-600 text-white shadow-xs"
                              : "bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/70"
                          }`}
                        >
                          {activeOverflowAttempt !== null ? (
                            <>
                              <span>Lần {activeOverflowAttempt}</span>
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-white/20 text-white">
                                {attemptData.byAttempt.get(activeOverflowAttempt)?.length ?? 0}
                              </span>
                            </>
                          ) : (
                            <span>
                              Lần khác ({overflowAttempts[0]}–{overflowAttempts[overflowAttempts.length - 1]})
                            </span>
                          )}
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${
                              showMoreAttemptsDropdown ? "rotate-180" : ""
                            }`}
                          />
                        </button>

                        {showMoreAttemptsDropdown && (
                          <div className="absolute left-0 mt-1.5 z-30 w-44 max-h-64 overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-lg py-1">
                            {overflowAttempts.map((num) => {
                              const count = attemptData.byAttempt.get(num)?.length ?? 0;
                              const active = attemptTab === num;
                              return (
                                <button
                                  key={num}
                                  type="button"
                                  onClick={() => {
                                    setAttemptTab(num);
                                    setShowMoreAttemptsDropdown(false);
                                  }}
                                  className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                                    active
                                      ? "bg-blue-50 text-blue-700"
                                      : "text-slate-700 hover:bg-slate-50"
                                  }`}
                                >
                                  <span>Lần {num}</span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                      active
                                        ? "bg-blue-100 text-blue-700"
                                        : "bg-slate-100 text-slate-500"
                                    }`}
                                  >
                                    {count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setAttemptTab("best");
                        setShowMoreAttemptsDropdown(false);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                        attemptTab === "best"
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                      }`}
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Điểm cao nhất</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                          attemptTab === "best"
                            ? "bg-white/20 text-white"
                            : "bg-emerald-200/70 text-emerald-800"
                        }`}
                      >
                        {attemptData.uniqueStudentCount}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {allClassNames.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedClassFilter("ALL")}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                            selectedClassFilter === "ALL"
                              ? "bg-slate-800 border-slate-800 text-white"
                              : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                          }`}
                        >
                          Tất cả lớp ({activeSubmissions.length})
                        </button>
                        {allClassNames.map((className) => {
                          const cnt =
                            groupedByClass.find(([cls]) => cls === className)?.[1].submissions
                              .length ?? 0;
                          return (
                            <button
                              key={className}
                              type="button"
                              onClick={() => setSelectedClassFilter(className)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                selectedClassFilter === className
                                  ? "bg-blue-600 border-blue-600 text-white"
                                  : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                              }`}
                            >
                              {className} ({cnt})
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleExportScoreboard}
                      disabled={exportingExcel}
                      title="Xuất bảng điểm Excel (.xlsx) theo bộ lọc hiện tại"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{exportingExcel ? "Đang xuất..." : "Xuất bảng điểm"}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {visibleGroups.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-sm text-slate-400">
                {submissions.length === 0
                  ? "Chưa có học sinh nào nộp bài cho đề thi này."
                  : attemptTab === "best"
                  ? "Không có dữ liệu điểm cao nhất cho lớp đã chọn."
                  : `Chưa có học sinh nào nộp bài ở Lần ${attemptTab}.`}
              </div>
            ) : (
              visibleGroups.map(([className, group]) => {
                const classSubs = group.submissions;
                const classUnsubmitted = group.unsubmitted;
                const classAvg =
                  classSubs.length > 0
                    ? (
                        classSubs.reduce((sum, s) => sum + s.score, 0) / classSubs.length
                      ).toFixed(2)
                    : "—";
                const isBestTab = attemptTab === "best";
                return (
                  <div
                    key={className}
                    className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs"
                  >
                    <div className="px-5 py-3 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-blue-600" />
                        <span className="font-bold text-sm text-slate-800">{className}</span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-md font-semibold ${
                            isBestTab
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-blue-50 text-blue-700"
                          }`}
                        >
                          {isBestTab
                            ? `${classSubs.length} học sinh · Điểm cao nhất`
                            : `Lần ${attemptTab} · ${classSubs.length} bài nộp`}
                        </span>
                        {classUnsubmitted.length > 0 && (
                          <span className="text-xs px-2 py-0.5 rounded-md font-semibold bg-red-50 text-red-600">
                            Chưa làm: {classUnsubmitted.length}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {isBestTab ? "Điểm TB cao nhất lớp: " : `Điểm TB lớp (Lần ${attemptTab}): `}
                        <strong className="text-indigo-700">
                          {classAvg === "—" ? "—" : `${classAvg} / 10`}
                        </strong>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-white text-slate-400 text-[11px] uppercase border-b border-slate-100">
                          <tr>
                            <th className="px-5 py-3">STT</th>
                            <th className="px-5 py-3">Học sinh</th>
                            <th className="px-5 py-3">Đúng trọn vẹn</th>
                            <th className="px-5 py-3">
                              {isBestTab ? "Điểm cao nhất" : "Điểm số"}
                            </th>
                            {isBestTab && <th className="px-5 py-3">Đạt ở lần</th>}
                            <th className="px-5 py-3">Thời gian làm</th>
                            <th className="px-5 py-3">Nộp lúc</th>
                            <th className="px-5 py-3 text-right">Chi tiết</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {classSubs.map((sub, idx) => (
                            <tr key={sub.id} className="hover:bg-slate-50/70 transition">
                              <td className="px-5 py-3 text-slate-400">{idx + 1}</td>
                              <td className="px-5 py-3 font-semibold text-slate-800">
                                {sub.student_name}
                              </td>
                              <td className="px-5 py-3 text-slate-700">
                                {sub.correct_count}/{sub.total_questions}
                              </td>
                              <td className="px-5 py-3">
                                <span
                                  className={`inline-block font-bold px-2.5 py-0.5 rounded-lg text-xs ${
                                    sub.score >= 8
                                      ? "bg-emerald-50 text-emerald-700"
                                      : sub.score >= 5
                                      ? "bg-blue-50 text-blue-700"
                                      : "bg-red-50 text-red-700"
                                  }`}
                                >
                                  {sub.score} / 10
                                </span>
                              </td>
                              {isBestTab && (
                                <td className="px-5 py-3">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/70 text-xs font-semibold">
                                    Lần {sub.attempt_number}/{sub.total_attempts}
                                  </span>
                                </td>
                              )}
                              <td className="px-5 py-3 text-slate-600">
                                {formatDuration(sub.duration_seconds)}
                              </td>
                              <td className="px-5 py-3 text-slate-500 text-xs">
                                {formatDateTime(sub.submitted_at)}
                              </td>
                              <td className="px-5 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDetailSub(sub);
                                    setDetailFilter("all");
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Xem chi tiết</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                          {classUnsubmitted.map((st, idx) => (
                            <tr
                              key={`unsubmitted-${st.id}`}
                              className="hover:bg-red-50/30 transition"
                            >
                              <td className="px-5 py-3 text-slate-400">
                                {classSubs.length + idx + 1}
                              </td>
                              <td className="px-5 py-3 font-semibold text-red-600">
                                {st.full_name}
                              </td>
                              <td className="px-5 py-3 text-slate-400">—</td>
                              <td className="px-5 py-3 text-slate-400">—</td>
                              {isBestTab && <td className="px-5 py-3 text-slate-400">—</td>}
                              <td className="px-5 py-3 text-slate-400">—</td>
                              <td className="px-5 py-3 text-slate-400">—</td>
                              <td className="px-5 py-3 text-right text-slate-400">—</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : tab === "statistics" ? (
          exam ? (
            <ExamStatisticsPanel
              examId={exam.id}
              classrooms={
                exam.classrooms && exam.classrooms.length > 0
                  ? exam.classrooms
                  : exam.classroom_id && exam.classroom_name
                  ? [{ id: exam.classroom_id, name: exam.classroom_name }]
                  : []
              }
            />
          ) : null
        ) : (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 px-5 py-3 text-xs text-slate-600">
              Nhấn trực tiếp vào đáp án (<strong>A/B/C/D</strong>, <strong>Đúng/Sai</strong> hoặc ô{" "}
              <strong>Trả lời ngắn</strong>) để đổi nhanh đáp án đúng, hoặc nhấn{" "}
              <strong>Chỉnh sửa</strong> để sửa nội dung câu hỏi, các phương án, điểm số và hướng dẫn giải.
            </div>

            <div className="space-y-3">
            {questions.map((q) => {
              const qType = q.question_type || "multiple_choice";
              const effectiveCorrect = answerDrafts[q.id] ?? q.correct_option;
              const isModified = answerDrafts[q.id] !== undefined;
              const isEditingThis = editingQuestionId === q.id && editDraft !== null;
              const isSavingThis = savingQuestionId === q.id;
              const savedNotice =
                savedQuestionNotice?.qId === q.id ? savedQuestionNotice.text : null;
              return (
                <div
                  key={q.id}
                  className={`bg-white rounded-2xl border p-5 space-y-3 shadow-2xs transition ${
                    isEditingThis
                      ? "border-blue-300 ring-1 ring-blue-200"
                      : isModified
                      ? "border-amber-300 ring-1 ring-amber-200"
                      : "border-slate-200/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700">
                        Câu {q.order_index} · Phần {q.part || "I"} ({q.points}đ)
                      </span>
                      {isEditingThis && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-100 text-blue-800">
                          Đang chỉnh sửa
                        </span>
                      )}
                      {!isEditingThis && isModified && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                          Đã sửa (gốc: {q.correct_option})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">
                        {qType === "true_false"
                          ? "Trắc nghiệm Đúng/Sai"
                          : qType === "short_answer"
                          ? "Trả lời ngắn"
                          : qType === "essay"
                          ? "Tự luận"
                          : "Trắc nghiệm"}
                      </span>
                      {!isEditingThis && (
                        <button
                          type="button"
                          onClick={() => startEditingQuestion(q)}
                          disabled={savingQuestionId !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 text-slate-600 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Chỉnh sửa</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditingThis && editDraft ? (
                    <div className="space-y-4 pt-1">
                      <div className="grid sm:grid-cols-[1fr_130px] gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-slate-700 block">
                            Nội dung câu hỏi
                          </label>
                          <textarea
                            rows={3}
                            value={editDraft.content}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, content: e.target.value })
                            }
                            placeholder="Nhập nội dung câu hỏi..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-slate-700 block">
                            Điểm số
                          </label>
                          <input
                            type="number"
                            step="0.05"
                            min="0.05"
                            value={editDraft.points}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, points: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      {qType === "multiple_choice" && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-slate-700">
                            Các phương án (nhấn vào chữ cái A/B/C/D để chọn đáp án đúng)
                          </div>
                          <div className="grid sm:grid-cols-2 gap-2.5">
                            {(["A", "B", "C", "D"] as const).map((opt) => {
                              const key = `option_${opt.toLowerCase()}` as
                                | "option_a"
                                | "option_b"
                                | "option_c"
                                | "option_d";
                              const isRight =
                                editDraft.correct_option.trim().toUpperCase() === opt;
                              return (
                                <div
                                  key={opt}
                                  className={`flex items-center gap-2 p-1.5 rounded-xl border transition ${
                                    isRight
                                      ? "border-emerald-300 bg-emerald-50/60"
                                      : "border-slate-200 bg-slate-50/40"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditDraft({ ...editDraft, correct_option: opt })
                                    }
                                    title={`Chọn ${opt} là đáp án đúng`}
                                    className={`w-8 h-8 rounded-lg font-bold text-xs shrink-0 flex items-center justify-center transition cursor-pointer ${
                                      isRight
                                        ? "bg-emerald-600 text-white shadow-xs"
                                        : "bg-white border border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-700"
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                  <input
                                    type="text"
                                    value={editDraft[key]}
                                    onChange={(e) =>
                                      setEditDraft({ ...editDraft, [key]: e.target.value })
                                    }
                                    placeholder={`Nội dung phương án ${opt}...`}
                                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200/80 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {qType === "true_false" && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-slate-700">
                            Các mệnh đề (nhấn Đúng / Sai để đổi đáp án)
                          </div>
                          <div className="space-y-2">
                            {(["A", "B", "C", "D"] as const).map((opt, idx) => {
                              const key = `option_${opt.toLowerCase()}` as
                                | "option_a"
                                | "option_b"
                                | "option_c"
                                | "option_d";
                              const tfVal = (editDraft.correct_option.split(",")[idx] || "Đ")
                                .trim()
                                .toUpperCase();
                              return (
                                <div
                                  key={opt}
                                  className="flex items-center gap-2 p-1.5 rounded-xl border border-slate-200 bg-slate-50/40"
                                >
                                  <button
                                    type="button"
                                    onClick={() => toggleEditDraftTf(idx)}
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold shrink-0 transition cursor-pointer ${
                                      tfVal === "Đ"
                                        ? "bg-emerald-100 hover:bg-emerald-200 text-emerald-800"
                                        : "bg-rose-100 hover:bg-rose-200 text-rose-800"
                                    }`}
                                  >
                                    {tfVal === "Đ" ? "Đúng" : "Sai"}
                                  </button>
                                  <span className="font-bold text-xs text-blue-700 shrink-0">
                                    {["a)", "b)", "c)", "d)"][idx]}
                                  </span>
                                  <input
                                    type="text"
                                    value={editDraft[key]}
                                    onChange={(e) =>
                                      setEditDraft({ ...editDraft, [key]: e.target.value })
                                    }
                                    placeholder={`Nội dung ý ${["a", "b", "c", "d"][idx]}...`}
                                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200/80 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {qType === "short_answer" && (
                        <div className="space-y-1 max-w-sm">
                          <label className="text-xs font-semibold text-slate-700 block">
                            Đáp án đúng
                          </label>
                          <input
                            type="text"
                            value={editDraft.correct_option}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, correct_option: e.target.value })
                            }
                            placeholder="Nhập đáp án trả lời ngắn..."
                            className="w-full px-3 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-emerald-900 text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      )}

                      {qType === "essay" && (
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-amber-800 block">
                            Gợi ý đáp án / Hướng dẫn chấm tự luận
                          </label>
                          <input
                            type="text"
                            value={editDraft.correct_option}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, correct_option: e.target.value })
                            }
                            placeholder="Nhập gợi ý đáp án (tùy chọn)..."
                            className="w-full px-3 py-1.5 rounded-lg bg-amber-50/70 border border-amber-200 text-amber-950 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      )}

                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700 block">
                          Hướng dẫn giải (tùy chọn)
                        </label>
                        <textarea
                          rows={2}
                          value={editDraft.explanation}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, explanation: e.target.value })
                          }
                          placeholder="Nhập hướng dẫn giải (nếu có)..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-xs text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                        />
                      </div>

                      {(editDraft.content.includes("[!") ||
                        editDraft.content.includes("[img:") ||
                        editDraft.option_a.includes("[!") ||
                        editDraft.option_b.includes("[!") ||
                        editDraft.option_c.includes("[!") ||
                        editDraft.option_d.includes("[!")) && (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Xem trước hiển thị
                          </div>
                          <div className="text-sm font-semibold text-slate-800">
                            <AzotaRichText text={editDraft.content} assets={assets} />
                          </div>
                          {(qType === "multiple_choice" || qType === "true_false") && (
                            <div className="grid sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                              {(["A", "B", "C", "D"] as const).map((opt, idx) => {
                                const key = `option_${opt.toLowerCase()}` as
                                  | "option_a"
                                  | "option_b"
                                  | "option_c"
                                  | "option_d";
                                if (!editDraft[key].trim()) return null;
                                return (
                                  <div key={opt} className="flex items-start gap-1.5">
                                    <span className="font-bold">
                                      {qType === "true_false"
                                        ? ["a)", "b)", "c)", "d)"][idx]
                                        : `${opt}.`}
                                    </span>
                                    <AzotaRichText text={editDraft[key]} assets={assets} />
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {editError && (
                        <div className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                          {editError}
                        </div>
                      )}

                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">
                          {submissions.length > 0 &&
                          (editDraft.correct_option.trim() !== q.correct_option ||
                            Number(editDraft.points) !== q.points)
                            ? `Thay đổi đáp án/điểm sẽ tự động chấm lại ${submissions.length} bài nộp.`
                            : "Giữ nguyên các thẻ định dạng [!b:$...$], [!sub:$...$], [img:$...$] nếu có."}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isSavingThis}
                            onClick={cancelEditingQuestion}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Hủy</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSavingThis || !editDraft.content.trim()}
                            onClick={() => handleSaveEditedQuestion(q)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{isSavingThis ? "Đang lưu..." : "Lưu câu hỏi"}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="font-semibold text-slate-800 text-sm leading-relaxed">
                        <AzotaRichText text={q.content} assets={assets} />
                      </div>

                      {qType === "multiple_choice" && (
                        <div className="grid sm:grid-cols-2 gap-2 text-sm">
                          {(["A", "B", "C", "D"] as const).map((opt) => {
                            const text = q[`option_${opt.toLowerCase()}` as keyof Question] as string;
                            if (!text) return null;
                            const isRight = effectiveCorrect.trim().toUpperCase() === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setQuestionDraft(q.id, q.correct_option, opt)}
                                title="Nhấn để chọn làm đáp án đúng"
                                className={`text-left px-3 py-2 rounded-xl border flex items-start gap-2 transition cursor-pointer ${
                                  isRight
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 font-medium"
                                    : "border-slate-200/80 bg-slate-50/70 hover:border-blue-300 hover:bg-blue-50/40 text-slate-700"
                                }`}
                              >
                                <span className="font-bold">{opt}.</span>
                                <span className="flex-1">
                                  <AzotaRichText text={text} assets={assets} />
                                </span>
                                {isRight && (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {qType === "true_false" && (
                        <div className="space-y-1.5 text-sm">
                          {(["A", "B", "C", "D"] as const).map((opt, idx) => {
                            const text = q[`option_${opt.toLowerCase()}` as keyof Question] as string;
                            if (!text) return null;
                            const tfVal = (effectiveCorrect.split(",")[idx] || "Đ")
                              .trim()
                              .toUpperCase();
                            return (
                              <div
                                key={opt}
                                className="px-3 py-2 rounded-xl border border-slate-100 bg-slate-50/70 flex items-start gap-2"
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleTfDraft(q, idx)}
                                  title="Nhấn để đổi Đúng / Sai"
                                  className={`px-2 py-0.5 rounded text-xs font-bold shrink-0 transition cursor-pointer ${
                                    tfVal === "Đ"
                                      ? "bg-emerald-100 hover:bg-emerald-200 text-emerald-800"
                                      : "bg-rose-100 hover:bg-rose-200 text-rose-800"
                                  }`}
                                >
                                  {tfVal === "Đ" ? "Đúng" : "Sai"}
                                </button>
                                <span className="font-bold text-blue-700">
                                  {["a)", "b)", "c)", "d)"][idx]}
                                </span>
                                <span className="flex-1">
                                  <AzotaRichText text={text} assets={assets} />
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {qType === "short_answer" && (
                        <div className="flex items-center gap-2 max-w-xs">
                          <span className="text-xs font-semibold text-slate-600 shrink-0">
                            Đáp án đúng:
                          </span>
                          <input
                            type="text"
                            value={effectiveCorrect}
                            onChange={(e) => setQuestionDraft(q.id, q.correct_option, e.target.value)}
                            className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-emerald-900 text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      )}

                      {qType === "essay" && (
                        <div className="space-y-1.5 max-w-xl">
                          <span className="text-xs font-semibold text-amber-800 block">
                            Gợi ý đáp án / Hướng dẫn chấm tự luận:
                          </span>
                          <input
                            type="text"
                            value={effectiveCorrect}
                            onChange={(e) => setQuestionDraft(q.id, q.correct_option, e.target.value)}
                            placeholder="Nhập gợi ý đáp án (tùy chọn)..."
                            className="w-full px-3 py-1.5 rounded-lg bg-amber-50/70 border border-amber-200 text-amber-950 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      )}

                      {q.explanation && (
                        <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
                          <span className="font-bold text-amber-700">Hướng dẫn giải: </span>
                          <AzotaRichText text={q.explanation} assets={assets} />
                        </div>
                      )}

                      {isModified && (
                        <div className="pt-3 border-t border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs text-amber-900">
                            Đổi đáp án từ <strong>{q.correct_option || "—"}</strong> thành{" "}
                            <strong className="text-emerald-700">{effectiveCorrect}</strong>
                            {submissions.length > 0
                              ? ` (sẽ chấm lại ${submissions.length} bài nộp)`
                              : ""}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isSavingThis}
                              onClick={() => cancelQuestionDraft(q.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Hủy</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSavingThis || !effectiveCorrect.trim()}
                              onClick={() => handleSaveSingleQuestion(q)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>{isSavingThis ? "Đang lưu..." : "Xác nhận & Chấm lại"}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {savedNotice && !isModified && (
                        <div className="pt-2 border-t border-emerald-100 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{savedNotice}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
            </div>
          </div>
        )}
      </div>

      {/* Student Submission Detail Modal */}
      {detailSub && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setDetailSub(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-slate-900 text-base">
                    Bài làm của {detailSub.student_name}
                  </h3>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                    Lần {detailSub.attempt_number}/{detailSub.total_attempts}
                  </span>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-md ${
                      detailSub.score >= 8
                        ? "bg-emerald-50 text-emerald-700"
                        : detailSub.score >= 5
                        ? "bg-blue-50 text-blue-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {detailSub.score} / 10 điểm
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-3">
                  {detailSub.student_class && <span>Lớp: {detailSub.student_class}</span>}
                  <span>
                    Đúng trọn vẹn: <strong>{detailSub.correct_count}/{detailSub.total_questions}</strong>
                  </span>
                  <span>Thời gian: {formatDuration(detailSub.duration_seconds)}</span>
                  <span>Nộp lúc: {formatDateTime(detailSub.submitted_at)}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailSub(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filter & Quick Question Palette */}
            {(() => {
              const correctItems = detailBreakdown.filter((b) => b.isCorrect);
              const wrongItems = detailBreakdown.filter((b) => !b.isCorrect);
              const visibleItems =
                detailFilter === "correct"
                  ? correctItems
                  : detailFilter === "wrong"
                  ? wrongItems
                  : detailBreakdown;

              return (
                <>
                  <div className="px-6 py-3.5 bg-slate-50/80 border-b border-slate-100 space-y-3 shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailFilter("all")}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                          detailFilter === "all"
                            ? "bg-slate-800 text-white"
                            : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        Tất cả ({detailBreakdown.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailFilter("correct")}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                          detailFilter === "correct"
                            ? "bg-emerald-600 text-white"
                            : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Đúng ({correctItems.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailFilter("wrong")}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                          detailFilter === "wrong"
                            ? "bg-rose-600 text-white"
                            : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Sai / Bỏ trống ({wrongItems.length})</span>
                      </button>
                    </div>

                    {/* Quick Jump Grid */}
                    <div className="flex flex-wrap gap-1.5">
                      {detailBreakdown.map((item) => (
                        <button
                          key={item.question.id}
                          type="button"
                          onClick={() => {
                            setDetailFilter("all");
                            setTimeout(() => {
                              document
                                .getElementById(`sub-detail-q-${item.question.id}`)
                                ?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }, 30);
                          }}
                          className={`w-7 h-7 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            item.isCorrect
                              ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                              : item.earnedPoints > 0
                              ? "bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100"
                              : "bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100"
                          }`}
                          title={`Câu ${item.question.order_index}: ${
                            item.isCorrect ? "Đúng" : item.isBlank ? "Bỏ trống" : "Sai"
                          }`}
                        >
                          {item.question.order_index}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Questions List */}
                  <div className="flex-1 overflow-y-auto p-6 space-y-3">
                    {visibleItems.length === 0 ? (
                      <div className="py-10 text-center text-sm text-slate-400">
                        Không có câu hỏi nào trong mục lọc này.
                      </div>
                    ) : (
                      visibleItems.map((item) => {
                        const q = item.question;
                        return (
                          <div
                            key={q.id}
                            id={`sub-detail-q-${q.id}`}
                            className={`p-4 rounded-xl border space-y-2.5 ${
                              item.isCorrect
                                ? "border-emerald-200 bg-emerald-50/30"
                                : item.earnedPoints > 0
                                ? "border-amber-200 bg-amber-50/30"
                                : "border-rose-200 bg-rose-50/30"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-blue-700">
                                  Câu {q.order_index} · Phần {q.part || "I"}
                                </span>
                                <span className="text-xs text-slate-500">
                                  (+{item.earnedPoints}/{q.points}đ)
                                </span>
                              </div>
                              {item.isCorrect ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0">
                                  <CheckCircle2 className="w-4 h-4" /> Đúng
                                </span>
                              ) : item.isBlank ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 shrink-0">
                                  <XCircle className="w-4 h-4" /> Bỏ trống
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 shrink-0">
                                  <XCircle className="w-4 h-4" /> Sai
                                </span>
                              )}
                            </div>

                            <div className="text-sm font-medium text-slate-800 leading-relaxed">
                              <AzotaRichText text={q.content} assets={assets} />
                            </div>

                            {item.qType === "multiple_choice" && (
                              <div className="grid sm:grid-cols-2 gap-2 text-xs">
                                {(["A", "B", "C", "D"] as const).map((opt) => {
                                  const text = q[
                                    `option_${opt.toLowerCase()}` as keyof Question
                                  ] as string;
                                  if (!text) return null;
                                  const isRight = q.correct_option.trim().toUpperCase() === opt;
                                  const isChosen = item.selectedRaw.toUpperCase() === opt;
                                  return (
                                    <div
                                      key={opt}
                                      className={`px-3 py-2 rounded-lg border flex items-start gap-2 ${
                                        isRight
                                          ? "border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold"
                                          : isChosen
                                          ? "border-rose-300 bg-rose-50 text-rose-900 font-semibold"
                                          : "border-slate-200/70 bg-white text-slate-600"
                                      }`}
                                    >
                                      <span className="font-bold">{opt}.</span>
                                      <span className="flex-1">
                                        <AzotaRichText text={text} assets={assets} />
                                      </span>
                                      {isChosen && (
                                        <span
                                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 ${
                                            isRight
                                              ? "bg-emerald-600 text-white"
                                              : "bg-rose-600 text-white"
                                          }`}
                                        >
                                          HS chọn
                                        </span>
                                      )}
                                      {isRight && !isChosen && (
                                        <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-emerald-600 text-white shrink-0">
                                          Đáp án
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {item.qType === "true_false" && (
                              <div className="space-y-1.5 text-xs">
                                {(["A", "B", "C", "D"] as const).map((opt, subIdx) => {
                                  const text = q[
                                    `option_${opt.toLowerCase()}` as keyof Question
                                  ] as string;
                                  if (!text) return null;
                                  const exp = (q.correct_option.split(",")[subIdx] || "")
                                    .trim()
                                    .toUpperCase();
                                  const stu = (item.selectedRaw.split(",")[subIdx] || "")
                                    .trim()
                                    .toUpperCase();
                                  const subRight = Boolean(stu && exp && stu === exp);
                                  return (
                                    <div
                                      key={opt}
                                      className={`px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                                        subRight
                                          ? "border-emerald-200 bg-white"
                                          : "border-rose-200 bg-white"
                                      }`}
                                    >
                                      <div className="flex items-start gap-1.5 flex-1 min-w-0">
                                        <strong className="text-blue-700">
                                          {["a)", "b)", "c)", "d)"][subIdx]}
                                        </strong>
                                        <span className="text-slate-700">
                                          <AzotaRichText text={text} assets={assets} />
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0">
                                        <span
                                          className={`px-2 py-0.5 rounded font-bold ${
                                            subRight
                                              ? "bg-emerald-100 text-emerald-800"
                                              : "bg-rose-100 text-rose-700"
                                          }`}
                                        >
                                          HS: {stu || "Trống"}
                                        </span>
                                        <span className="px-2 py-0.5 rounded font-bold bg-slate-100 text-slate-700">
                                          ĐA: {exp}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {item.qType === "short_answer" && (
                              <div className="flex flex-wrap items-center gap-3 text-xs">
                                <span>
                                  HS trả lời:{" "}
                                  <strong
                                    className={
                                      item.isCorrect ? "text-emerald-700" : "text-rose-600"
                                    }
                                  >
                                    {item.selectedRaw || "Bỏ trống"}
                                  </strong>
                                </span>
                                <span>
                                  Đáp án đúng:{" "}
                                  <strong className="text-emerald-700">
                                    {q.correct_option}
                                  </strong>
                                </span>
                              </div>
                            )}

                            {item.qType === "essay" && (
                              <div className="space-y-1.5 text-xs">
                                <div className="font-semibold text-slate-600">
                                  Bài làm tự luận của học sinh:
                                </div>
                                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 whitespace-pre-wrap">
                                  {item.selectedRaw || "(Học sinh bỏ trống)"}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </AdminShell>
  );
}

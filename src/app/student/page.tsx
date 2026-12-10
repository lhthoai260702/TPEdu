"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/lib/utils";
import { getUrlSearchParams, pushUrlParams } from "@/lib/url-history";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import { useDialog } from "@/components/DialogProvider";
import {
  GraduationCap,
  LogOut,
  Users,
  FileText,
  ClipboardList,
  Clock,
  CheckCircle2,
  XCircle,
  ArrowRight,
  EyeOff,
  Eye,
  X,
  Lock,
  RotateCcw,
  Trophy,
  BookOpen,
  Calendar,
  Search,
  Award,
  Flame,
  LayoutGrid,
  History,
  MessageSquareText,
  ChevronRight,
  SlidersHorizontal,
  UserCircle2,
} from "lucide-react";

interface UserInfo {
  id: number;
  name: string;
  email: string;
  role: "superadmin" | "admin" | "teacher" | "student";
}

interface ClassroomItem {
  id: number;
  name: string;
  grade: string;
  academic_year?: string;
  teacher_name: string;
}

interface ExamItem {
  id: number;
  title: string;
  duration_minutes: number;
  share_code: string;
  classroom_name: string;
  question_count: number;
  completed: boolean;
  submission_id: number | null;
  show_score?: boolean;
  show_answers: boolean;
  score: number | null;
  max_attempts: number;
  start_time?: string;
  is_not_started?: boolean;
  due_date?: string;
  is_expired?: boolean;
  attempts_used: number;
  remaining_attempts: number | null;
  is_locked: boolean;
}

interface AssignmentItem {
  id: number;
  title: string;
  due_date: string;
  share_code: string;
  max_score: number;
  classroom_name: string;
  completed: boolean;
  submission_status: "submitted" | "graded" | null;
  score: number | null;
}

interface QuizGameItem {
  id: number;
  title: string;
  code: string;
  status: "waiting" | "active" | "finished";
  control_mode?: "auto" | "teacher";
  duration_minutes: number;
  remaining_ms: number;
  classroom_name: string;
  question_count: number;
  answered_count: number | null;
  correct_count: number | null;
  speed_score: number | null;
  grade_score: number | null;
  finished_at: number | null;
}

interface ExamHistoryItem {
  id: number;
  exam_title: string;
  show_score?: boolean;
  show_answers: boolean;
  score: number | null;
  correct_count: number | null;
  total_questions: number;
  submitted_at: string;
}

interface AssignmentHistoryItem {
  id: number;
  assignment_title: string;
  status: "submitted" | "graded";
  score: number | null;
  max_score: number;
  feedback: string;
  submitted_at: string;
}

interface OverviewData {
  classrooms: ClassroomItem[];
  exams: ExamItem[];
  assignments: AssignmentItem[];
  quizGames?: QuizGameItem[];
  examHistory: ExamHistoryItem[];
  assignmentHistory: AssignmentHistoryItem[];
}

interface ReviewData {
  submission: {
    exam_title: string;
    score: number;
    correct_count: number;
    total_questions: number;
    assets_json?: string;
  };
  breakdown: Array<{
    question_id: number;
    order_index: number;
    part: string;
    content: string;
    selected: string | null;
    correct_option: string;
    explanation: string;
    is_correct: boolean;
    earned_points: number;
    max_points: number;
  }>;
}

type MainTab = "overview" | "exams" | "assignments" | "history";
type ExamFilter = "all" | "todo" | "done" | "closed";
type AssignmentFilter = "all" | "todo" | "submitted" | "graded";
type ReviewFilter = "all" | "correct" | "wrong";

const CLASSROOM_THEMES = [
  {
    bg: "from-blue-500 to-indigo-600",
    soft: "bg-blue-50 text-blue-700 border-blue-200/80",
    ring: "ring-blue-500/20",
  },
  {
    bg: "from-violet-500 to-purple-600",
    soft: "bg-violet-50 text-violet-700 border-violet-200/80",
    ring: "ring-violet-500/20",
  },
  {
    bg: "from-emerald-500 to-teal-600",
    soft: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    ring: "ring-emerald-500/20",
  },
  {
    bg: "from-amber-500 to-orange-600",
    soft: "bg-amber-50 text-amber-700 border-amber-200/80",
    ring: "ring-amber-500/20",
  },
  {
    bg: "from-sky-500 to-cyan-600",
    soft: "bg-sky-50 text-sky-700 border-sky-200/80",
    ring: "ring-sky-500/20",
  },
  {
    bg: "from-rose-500 to-pink-600",
    soft: "bg-rose-50 text-rose-700 border-rose-200/80",
    ring: "ring-rose-500/20",
  },
];

function getInitials(fullName?: string): string {
  if (!fullName) return "HS";
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getScoreBadgeClass(score: number): string {
  if (score >= 8) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (score >= 6.5) return "bg-blue-50 text-blue-700 border-blue-200";
  if (score >= 5) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
}

export default function StudentPortalPage() {
  const dialog = useDialog();
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTabState] = useState<MainTab>("overview");
  const [selectedClass, setSelectedClassState] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [examFilter, setExamFilter] = useState<ExamFilter>("all");
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>("all");

  const [reviewData, setReviewData] = useState<ReviewData | null>(null);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [loadingReviewId, setLoadingReviewId] = useState<number | null>(null);

  const setActiveTab = useCallback((next: MainTab) => {
    setActiveTabState(next);
    pushUrlParams({ tab: next === "overview" ? null : next });
  }, []);

  const setSelectedClass = useCallback((next: string) => {
    setSelectedClassState(next);
    pushUrlParams({ class: next === "all" ? null : next });
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/student/overview");
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (!d.user) {
          router.replace("/login");
        } else {
          setUser(d.user);
          loadOverview();
        }
      })
      .catch(() => {
        router.replace("/login");
      });
  }, [router, loadOverview]);

  const openReview = useCallback(
    async (subId: number, options?: { pushHistory?: boolean }) => {
      setLoadingReviewId(subId);
      try {
        const res = await fetch(`/api/student/exam-submissions/${subId}`);
        if (res.ok) {
          setReviewFilter("all");
          setReviewData(await res.json());
          if (options?.pushHistory !== false) {
            pushUrlParams({ review: String(subId) });
          }
        } else if (options?.pushHistory !== false) {
          const err = await res.json();
          await dialog.alert({
            title: "Chưa thể xem kết quả",
            message: err.error || "Không thể xem chi tiết kết quả.",
            variant: "info",
          });
        }
      } finally {
        setLoadingReviewId(null);
      }
    },
    [dialog]
  );

  function closeReview() {
    setReviewData(null);
    pushUrlParams({ review: null });
  }

  useEffect(() => {
    const syncFromUrl = () => {
      const params = getUrlSearchParams();
      const tabParam = params.get("tab");
      if (
        tabParam === "overview" ||
        tabParam === "exams" ||
        tabParam === "assignments" ||
        tabParam === "history"
      ) {
        setActiveTabState(tabParam);
      } else {
        setActiveTabState("overview");
      }

      const classParam = params.get("class");
      setSelectedClassState(classParam || "all");

      const reviewParam = params.get("review");
      const reviewId = reviewParam ? Number(reviewParam) : NaN;
      if (!reviewParam || !Number.isInteger(reviewId) || reviewId <= 0) {
        setReviewData(null);
      } else {
        openReview(reviewId, { pushHistory: false });
      }
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [openReview]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  // Computed metrics
  const stats = useMemo(() => {
    const exams = data?.exams ?? [];
    const assignments = data?.assignments ?? [];
    const examHistory = data?.examHistory ?? [];

    const pendingExams = exams.filter(
      (e) => !e.completed && !e.is_expired && !e.is_locked
    );
    const pendingAssignments = assignments.filter((a) => !a.completed);
    const completedExams = exams.filter((e) => e.completed).length;
    const completedAssignments = assignments.filter((a) => a.completed).length;

    const scoredExams = examHistory.filter(
      (h) => (h.show_score ?? h.show_answers) && typeof h.score === "number"
    );
    const avgScore =
      scoredExams.length > 0
        ? (
            scoredExams.reduce((acc, cur) => acc + (cur.score ?? 0), 0) /
            scoredExams.length
          ).toFixed(1)
        : null;

    return {
      pendingExams,
      pendingAssignments,
      totalPending: pendingExams.length + pendingAssignments.length,
      totalCompleted: completedExams + completedAssignments,
      totalTasks: exams.length + assignments.length,
      avgScore,
      scoredCount: scoredExams.length,
    };
  }, [data]);

  const activeQuizGames = useMemo(
    () => (data?.quizGames ?? []).filter((g) => g.status === "active" || g.status === "waiting"),
    [data]
  );

  const finishedQuizGames = useMemo(
    () => (data?.quizGames ?? []).filter((g) => g.status === "finished"),
    [data]
  );

  // Filtered exams
  const filteredExams = useMemo(() => {
    const list = data?.exams ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((e) => {
      if (selectedClass !== "all" && e.classroom_name !== selectedClass) return false;
      if (q && !e.title.toLowerCase().includes(q) && !e.classroom_name.toLowerCase().includes(q)) {
        return false;
      }
      if (examFilter === "todo") return !e.completed && !e.is_expired && !e.is_locked;
      if (examFilter === "done") return e.completed;
      if (examFilter === "closed") return Boolean(e.is_expired || e.is_locked);
      return true;
    });
  }, [data, selectedClass, searchQuery, examFilter]);

  // Filtered assignments
  const filteredAssignments = useMemo(() => {
    const list = data?.assignments ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((a) => {
      if (selectedClass !== "all" && a.classroom_name !== selectedClass) return false;
      if (q && !a.title.toLowerCase().includes(q) && !a.classroom_name.toLowerCase().includes(q)) {
        return false;
      }
      if (assignmentFilter === "todo") return !a.completed;
      if (assignmentFilter === "submitted") return a.completed && a.submission_status !== "graded";
      if (assignmentFilter === "graded") return a.submission_status === "graded";
      return true;
    });
  }, [data, selectedClass, searchQuery, assignmentFilter]);

  const classTaskCounts = useMemo(() => {
    const map = new Map<string, { exams: number; assignments: number; pending: number }>();
    for (const e of data?.exams ?? []) {
      const cur = map.get(e.classroom_name) ?? { exams: 0, assignments: 0, pending: 0 };
      cur.exams += 1;
      if (!e.completed && !e.is_expired && !e.is_locked) cur.pending += 1;
      map.set(e.classroom_name, cur);
    }
    for (const a of data?.assignments ?? []) {
      const cur = map.get(a.classroom_name) ?? { exams: 0, assignments: 0, pending: 0 };
      cur.assignments += 1;
      if (!a.completed) cur.pending += 1;
      map.set(a.classroom_name, cur);
    }
    return map;
  }, [data]);

  const navTabs: Array<{
    id: MainTab;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }> = [
    { id: "overview", label: "Tổng quan", icon: LayoutGrid },
    {
      id: "exams",
      label: "Đề thi",
      icon: FileText,
      badge: stats.pendingExams.length || undefined,
    },
    {
      id: "assignments",
      label: "Bài tập",
      icon: ClipboardList,
      badge: stats.pendingAssignments.length || undefined,
    },
    { id: "history", label: "Lịch sử & Điểm", icon: History },
  ];

  function renderExamCard(exam: ExamItem) {
    const isTodo = !exam.completed && !exam.is_expired && !exam.is_locked;
    return (
      <div
        key={exam.id}
        className={`group relative bg-white rounded-2xl border p-4 sm:p-5 transition-all duration-200 hover:shadow-md ${
          isTodo
            ? "border-slate-200/90 hover:border-indigo-300"
            : "border-slate-200/70 hover:border-slate-300"
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                exam.is_expired
                  ? "bg-rose-50 text-rose-600 border-rose-100"
                  : exam.completed
                  ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                  : "bg-indigo-50 text-indigo-600 border-indigo-100"
              }`}
            >
              <FileText className="w-5 h-5" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                  {exam.classroom_name}
                </span>
                {exam.is_not_started ? (
              <span className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-amber-50 text-amber-700 border border-amber-200/80 text-xs font-semibold px-3.5 py-2.5 sm:py-2 rounded-xl">
                <Clock className="w-3.5 h-3.5" />
                <span>Chưa đến giờ mở</span>
              </span>
            ) : exam.is_expired ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200/70">
                    <Clock className="w-3 h-3" />
                    Quá hạn
                  </span>
                ) : exam.is_locked ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                    <Lock className="w-3 h-3" />
                    Hết lượt
                  </span>
                ) : exam.completed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                    <CheckCircle2 className="w-3 h-3" />
                    {exam.max_attempts > 0
                      ? `Đã nộp ${exam.attempts_used}/${exam.max_attempts}`
                      : `Đã nộp ${exam.attempts_used} lần`}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                    Chưa làm
                  </span>
                )}
              </div>

              <h3 className="font-bold text-slate-900 text-sm sm:text-[15px] mt-1.5 leading-snug break-words group-hover:text-indigo-700 transition-colors">
                {exam.title}
              </h3>

              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-500 mt-2">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  {exam.duration_minutes} phút
                </span>
                <span className="inline-flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                  {exam.question_count} câu
                </span>
                <span className="text-slate-400">
                  {exam.max_attempts > 0
                    ? `Tối đa ${exam.max_attempts} lượt`
                    : "Không giới hạn lượt"}
                </span>
                {exam.start_time && exam.is_not_started && (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <Clock className="w-3.5 h-3.5" />
                    Mở lúc: {formatDateTime(exam.start_time)}
                  </span>
                )}
                {exam.due_date && (
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      exam.is_expired ? "text-rose-600" : "text-amber-700"
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Hạn: {formatDateTime(exam.due_date)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
            {exam.completed && exam.show_answers && exam.submission_id ? (
              <button
                onClick={() => openReview(exam.submission_id!)}
                disabled={loadingReviewId === exam.submission_id}
                className={`inline-flex items-center justify-center gap-1.5 border text-xs font-bold px-3.5 py-2.5 sm:py-2 rounded-xl transition cursor-pointer shrink-0 ${
                  typeof exam.score === "number"
                    ? getScoreBadgeClass(exam.score)
                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                } hover:brightness-95`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{exam.score !== null ? `${exam.score}đ` : "Xem bài"}</span>
              </button>
            ) : exam.completed && exam.show_score && exam.score !== null ? (
              <span
                title="Giáo viên chỉ công bố điểm số, ẩn đáp án"
                className={`inline-flex items-center justify-center gap-1.5 border text-xs font-bold px-3.5 py-2.5 sm:py-2 rounded-xl shrink-0 ${getScoreBadgeClass(
                  exam.score
                )}`}
              >
                <span>{exam.score}đ</span>
              </span>
            ) : null}

            {exam.is_not_started ? (
              <span className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-amber-50 text-amber-700 border border-amber-200/80 text-xs font-semibold px-3.5 py-2.5 sm:py-2 rounded-xl">
                <Clock className="w-3.5 h-3.5" />
                <span>Chưa đến giờ mở</span>
              </span>
            ) : exam.is_expired ? (
              <span className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-rose-50 text-rose-600 border border-rose-200/80 text-xs font-semibold px-3.5 py-2.5 sm:py-2 rounded-xl">
                <Clock className="w-3.5 h-3.5" />
                <span>Đã quá hạn</span>
              </span>
            ) : exam.is_locked ? (
              <span className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-slate-100 text-slate-500 text-xs font-semibold px-3.5 py-2.5 sm:py-2 rounded-xl">
                <Lock className="w-3.5 h-3.5" />
                <span>
                  Đã khóa ({exam.attempts_used}/{exam.max_attempts})
                </span>
              </span>
            ) : (
              <Link
                href={`/exam/${exam.share_code}`}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 text-xs font-bold px-4 py-2.5 sm:py-2 rounded-xl transition shadow-sm ${
                  exam.completed
                    ? "bg-slate-900 hover:bg-slate-800 text-white"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-600/20"
                }`}
              >
                {exam.completed ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Làm lại</span>
                  </>
                ) : (
                  <>
                    <span>Làm bài</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  function renderAssignmentCard(a: AssignmentItem) {
    return (
      <div
        key={a.id}
        className={`group bg-white rounded-2xl border p-4 sm:p-5 transition-all duration-200 hover:shadow-md ${
          !a.completed
            ? "border-slate-200/90 hover:border-blue-300"
            : "border-slate-200/70 hover:border-slate-300"
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                a.submission_status === "graded"
                  ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                  : a.completed
                  ? "bg-amber-50 text-amber-600 border-amber-100"
                  : "bg-sky-50 text-sky-600 border-sky-100"
              }`}
            >
              <ClipboardList className="w-5 h-5" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                  {a.classroom_name}
                </span>
                {a.submission_status === "graded" ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                    <CheckCircle2 className="w-3 h-3" />
                    Đã chấm điểm
                  </span>
                ) : a.completed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/70">
                    <Clock className="w-3 h-3" />
                    Đang chờ chấm
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200/70">
                    Cần nộp bài
                  </span>
                )}
              </div>

              <h3 className="font-bold text-slate-900 text-sm sm:text-[15px] mt-1.5 leading-snug break-words group-hover:text-blue-700 transition-colors">
                {a.title}
              </h3>

              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-500 mt-2">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Hạn nộp: {formatDateTime(a.due_date)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-slate-400" />
                  Thang điểm {a.max_score}
                </span>
              </div>
            </div>
          </div>

          <div className="shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
            {a.completed ? (
              a.submission_status === "graded" ? (
                <div className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold px-4 py-2.5 sm:py-2 rounded-xl">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {a.score}/{a.max_score} điểm
                  </span>
                </div>
              ) : (
                <div className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-slate-100 text-slate-600 text-xs font-semibold px-4 py-2.5 sm:py-2 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Đã nộp bài</span>
                </div>
              )
            ) : (
              <Link
                href={`/assignment/${a.share_code}`}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 sm:py-2 rounded-xl transition shadow-sm shadow-blue-600/20"
              >
                <span>Nộp bài ngay</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-800 pb-12">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center shadow-md shadow-blue-600/20 shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 text-base tracking-tight leading-none">
                TPEdu
              </div>
              <div className="text-[11px] font-medium text-slate-500 mt-0.5 truncate">
                Cổng Học sinh
              </div>
            </div>
          </button>

          {/* Desktop Nav Pills */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl border border-slate-200/60">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? "bg-white text-blue-700 shadow-sm"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge ? (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                        isActive
                          ? "bg-blue-100 text-blue-700"
                          : "bg-indigo-600 text-white"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* User Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {user?.role === "teacher" && (
              <Link
                href="/admin/dashboard-welcome"
                className="text-xs font-semibold px-3 py-2 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/70 transition"
              >
                <span className="sm:hidden">GV</span>
                <span className="hidden sm:inline">Trang Giáo viên</span>
              </Link>
            )}

            <Link
              href="/profile"
              className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-xl hover:bg-slate-100 border border-transparent hover:border-slate-200/80 transition"
              title="Thông tin tài khoản"
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-xs font-bold flex items-center justify-center shadow-sm">
                {getInitials(user?.name)}
              </div>
              <div className="hidden lg:block text-left max-w-[140px]">
                <div className="text-xs font-bold text-slate-800 truncate leading-tight">
                  {user?.name || "Học sinh"}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {user?.email}
                </div>
              </div>
            </Link>

            <button
              onClick={handleLogout}
              className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200/70 hover:border-rose-200 transition cursor-pointer"
              title="Đăng xuất"
              aria-label="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Tab Bar */}
        <div className="md:hidden border-t border-slate-100 px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  isActive
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.badge ? (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      isActive ? "bg-white/25 text-white" : "bg-indigo-600 text-white"
                    }`}
                  >
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 pt-5 sm:pt-7 space-y-6">
        {/* Stats Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab("exams");
              setExamFilter("todo");
            }}
            className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-indigo-300 hover:shadow-md transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Cần hoàn thành</span>
              <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Flame className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold text-slate-900">
                {loading ? "–" : stats.totalPending}
              </span>
              <span className="text-xs text-slate-400">nhiệm vụ</span>
            </div>
          </button>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Lớp học của tôi</span>
              <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold text-slate-900">
                {loading ? "–" : data?.classrooms.length ?? 0}
              </span>
              <span className="text-xs text-slate-400">lớp đang học</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-emerald-300 hover:shadow-md transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Đã hoàn thành</span>
              <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold text-slate-900">
                {loading ? "–" : stats.totalCompleted}
              </span>
              <span className="text-xs text-slate-400">
                / {loading ? "–" : stats.totalTasks} bài
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className="text-left bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-amber-300 hover:shadow-md transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Điểm TB trắc nghiệm</span>
              <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Award className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold text-slate-900">
                {loading ? "–" : stats.avgScore ?? "—"}
              </span>
              <span className="text-xs text-slate-400">
                {stats.avgScore ? `/ 10 (${stats.scoredCount} bài)` : "chưa có điểm"}
              </span>
            </div>
          </button>
        </section>

        {/* Active Quiz Games Spotlight */}
        {activeQuizGames.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                <span>Đấu trường đang diễn ra</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live
                </span>
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {activeQuizGames.map((g) => {
                const done = Boolean(g.finished_at);
                return (
                  <div
                    key={g.id}
                    className="relative overflow-hidden rounded-2xl p-4 sm:p-5 bg-gradient-to-r from-indigo-950 via-violet-950 to-slate-900 text-white border border-amber-400/40 shadow-lg flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                            g.status === "waiting"
                              ? "bg-cyan-500/20 text-cyan-200 border-cyan-400/40"
                              : "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                              g.status === "waiting" ? "bg-cyan-300" : "bg-emerald-400"
                            }`}
                          />
                          {g.status === "waiting" ? "Phòng chờ đang mở" : "Đang diễn ra"}
                        </span>
                        <span className="text-xs font-semibold text-indigo-200">
                          {g.classroom_name}
                        </span>
                      </div>
                      <div className="font-extrabold text-base mt-1.5 truncate">{g.title}</div>
                      <div className="text-xs text-indigo-200/80 mt-1">
                        {g.question_count} câu ·{" "}
                        {g.control_mode === "teacher" || g.duration_minutes <= 0
                          ? "GV chuyển câu · Vô hạn thời gian"
                          : `${g.duration_minutes} phút`}
                        {g.speed_score !== null && g.speed_score !== undefined
                          ? ` · Xếp hạng: ${Math.round(g.speed_score)}đ (${g.correct_count ?? 0}/${g.question_count})`
                          : ""}
                      </div>
                    </div>

                    <Link
                      href={`/quiz-game/${g.code}`}
                      className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold shrink-0 transition ${
                        !done
                          ? "bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-md shadow-amber-400/20"
                          : "bg-white/15 hover:bg-white/25 text-white"
                      }`}
                    >
                      <span>
                        {g.status === "waiting"
                          ? "Vào phòng chờ"
                          : !done
                            ? "Vào thi đấu"
                            : "Xem BXH"}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Loading Skeleton */}
        {loading ? (
          <div className="space-y-4 animate-pulse">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200/80" />
              ))}
            </div>
            <div className="grid lg:grid-cols-2 gap-5">
              <div className="h-64 rounded-2xl bg-white border border-slate-200/80" />
              <div className="h-64 rounded-2xl bg-white border border-slate-200/80" />
            </div>
          </div>
        ) : (
          <>
            {/* OVERVIEW TAB */}
            {activeTab === "overview" && (
              <div className="space-y-7">
                {/* Classrooms */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                      <Users className="w-4 h-4 text-blue-600" />
                      <span>Lớp học của tôi ({data?.classrooms.length ?? 0})</span>
                    </h2>
                    {selectedClass !== "all" && (
                      <button
                        type="button"
                        onClick={() => setSelectedClass("all")}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        Bỏ lọc lớp ({selectedClass})
                      </button>
                    )}
                  </div>

                  {data?.classrooms.length ? (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {data.classrooms.map((cl, idx) => {
                        const theme = CLASSROOM_THEMES[idx % CLASSROOM_THEMES.length];
                        const counts = classTaskCounts.get(cl.name) ?? {
                          exams: 0,
                          assignments: 0,
                          pending: 0,
                        };
                        const isSelected = selectedClass === cl.name;
                        return (
                          <button
                            key={cl.id}
                            type="button"
                            onClick={() =>
                              setSelectedClass(isSelected ? "all" : cl.name)
                            }
                            className={`text-left bg-white rounded-2xl border p-4 transition-all cursor-pointer flex items-center gap-3.5 ${
                              isSelected
                                ? `border-blue-500 ring-4 ${theme.ring} shadow-md`
                                : "border-slate-200/80 hover:border-blue-300 hover:shadow-md"
                            }`}
                          >
                            <div
                              className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${theme.bg} text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm`}
                            >
                              {cl.name.slice(0, 4)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="font-bold text-slate-900 truncate">
                                  {cl.name}
                                </div>
                                {(cl.grade || cl.academic_year) && (
                                  <span
                                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${theme.soft}`}
                                  >
                                    {cl.grade || cl.academic_year}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 truncate flex items-center gap-1">
                                <UserCircle2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">GV: {cl.teacher_name}</span>
                              </div>
                              <div className="flex items-center gap-2.5 mt-2 text-[11px] font-medium text-slate-500">
                                <span>{counts.exams} đề thi</span>
                                <span>·</span>
                                <span>{counts.assignments} bài tập</span>
                                {counts.pending > 0 && (
                                  <span className="ml-auto text-indigo-600 font-bold">
                                    {counts.pending} chưa làm
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                        <Users className="w-6 h-6" />
                      </div>
                      <div className="font-bold text-slate-700 text-sm">
                        Bạn chưa tham gia lớp học nào
                      </div>
                      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                        Vui lòng liên hệ giáo viên để được thêm vào lớp học.
                      </p>
                    </div>
                  )}
                </section>

                {/* Two-column Tasks Overview */}
                <div className="grid lg:grid-cols-2 gap-6">
                  {/* Exams Column */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                        <FileText className="w-4 h-4 text-indigo-600" />
                        <span>
                          Đề thi{" "}
                          {selectedClass !== "all" ? `(${selectedClass})` : ""}
                        </span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                          {filteredExams.length}
                        </span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab("exams")}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                      >
                        <span>Xem tất cả</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {filteredExams.length ? (
                      <div className="space-y-3">
                        {filteredExams.slice(0, 5).map((exam) => renderExamCard(exam))}
                      </div>
                    ) : (
                      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center">
                        <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <div className="text-sm font-semibold text-slate-600">
                          Chưa có đề thi nào
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Khi giáo viên giao đề thi mới, đề sẽ xuất hiện ngay tại đây.
                        </p>
                      </div>
                    )}
                  </section>

                  {/* Assignments Column */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-blue-600" />
                        <span>
                          Bài tập{" "}
                          {selectedClass !== "all" ? `(${selectedClass})` : ""}
                        </span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                          {filteredAssignments.length}
                        </span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab("assignments")}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        <span>Xem tất cả</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {filteredAssignments.length ? (
                      <div className="space-y-3">
                        {filteredAssignments
                          .slice(0, 5)
                          .map((a) => renderAssignmentCard(a))}
                      </div>
                    ) : (
                      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center">
                        <ClipboardList className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <div className="text-sm font-semibold text-slate-600">
                          Chưa có bài tập nào
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Các bài tập giáo viên giao sẽ hiển thị tại đây.
                        </p>
                      </div>
                    )}
                  </section>
                </div>

                {/* Finished Quiz Games */}
                {finishedQuizGames.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-amber-500" />
                      <span>Đấu trường gần đây ({finishedQuizGames.length})</span>
                    </h2>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {finishedQuizGames.map((g) => (
                        <div
                          key={g.id}
                          className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center justify-between gap-3 hover:border-slate-300 transition"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-500">
                                Đã kết thúc
                              </span>
                              <span className="text-xs font-medium text-slate-500 truncate">
                                {g.classroom_name}
                              </span>
                            </div>
                            <div className="font-bold text-sm text-slate-800 mt-1 truncate">
                              {g.title}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {g.question_count} câu
                              {g.speed_score !== null && g.speed_score !== undefined
                                ? ` · ${Math.round(g.speed_score)}đ (${g.correct_count ?? 0}/${g.question_count})`
                                : ""}
                            </div>
                          </div>
                          <Link
                            href={`/quiz-game/${g.code}`}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold shrink-0 transition"
                          >
                            <span>BXH</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Recent Results Preview */}
                {((data?.examHistory.length ?? 0) > 0 ||
                  (data?.assignmentHistory.length ?? 0) > 0) && (
                  <section className="bg-white rounded-2xl border border-slate-200/80 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                        <History className="w-4 h-4 text-emerald-600" />
                        <span>Kết quả gần đây</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab("history")}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        <span>Xem toàn bộ lịch sử</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid md:grid-cols-2 gap-3">
                      {(data?.examHistory ?? []).slice(0, 4).map((h) => (
                        <div
                          key={h.id}
                          className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/60 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-800 truncate">
                              {h.exam_title}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {h.show_score ?? h.show_answers
                                ? `Đúng ${h.correct_count}/${h.total_questions} câu · `
                                : "Đã nộp · "}
                              {formatDateTime(h.submitted_at)}
                            </div>
                          </div>
                          {h.show_answers ? (
                            <button
                              onClick={() => openReview(h.id)}
                              className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border cursor-pointer transition hover:brightness-95 ${
                                typeof h.score === "number"
                                  ? getScoreBadgeClass(h.score)
                                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
                              }`}
                            >
                              <span>{h.score}/10</span>
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          ) : h.show_score ? (
                            <span
                              title="Giáo viên chỉ công bố điểm số, ẩn đáp án"
                              className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border ${
                                typeof h.score === "number"
                                  ? getScoreBadgeClass(h.score)
                                  : "bg-blue-50 text-blue-700 border-blue-200"
                              }`}
                            >
                              <span>{h.score}/10</span>
                            </span>
                          ) : (
                            <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200/70">
                              <EyeOff className="w-3 h-3" />
                              Ẩn điểm
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* EXAMS TAB */}
            {activeTab === "exams" && (
              <section className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Tìm theo tên đề thi hoặc lớp..."
                        className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 outline-none transition"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto">
                      {(
                        [
                          { id: "all", label: "Tất cả" },
                          { id: "todo", label: "Chưa làm" },
                          { id: "done", label: "Đã nộp" },
                          { id: "closed", label: "Quá hạn / Khóa" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setExamFilter(f.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                            examFilter === f.id
                              ? "bg-indigo-600 text-white shadow-sm"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(data?.classrooms.length ?? 0) > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 mr-1" />
                      <button
                        type="button"
                        onClick={() => setSelectedClass("all")}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          selectedClass === "all"
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        Tất cả lớp
                      </button>
                      {data?.classrooms.map((cl) => (
                        <button
                          key={cl.id}
                          type="button"
                          onClick={() => setSelectedClass(cl.name)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            selectedClass === cl.name
                              ? "bg-blue-600 text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {cl.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {filteredExams.length ? (
                  <div className="space-y-3">
                    {filteredExams.map((exam) => renderExamCard(exam))}
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center">
                    <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <div className="font-bold text-slate-700 text-sm">
                      Không tìm thấy đề thi phù hợp
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm nhé.
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* ASSIGNMENTS TAB */}
            {activeTab === "assignments" && (
              <section className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Tìm theo tên bài tập hoặc lớp..."
                        className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 outline-none transition"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto">
                      {(
                        [
                          { id: "all", label: "Tất cả" },
                          { id: "todo", label: "Chưa nộp" },
                          { id: "submitted", label: "Chờ chấm" },
                          { id: "graded", label: "Đã chấm" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setAssignmentFilter(f.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                            assignmentFilter === f.id
                              ? "bg-blue-600 text-white shadow-sm"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(data?.classrooms.length ?? 0) > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 mr-1" />
                      <button
                        type="button"
                        onClick={() => setSelectedClass("all")}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          selectedClass === "all"
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        Tất cả lớp
                      </button>
                      {data?.classrooms.map((cl) => (
                        <button
                          key={cl.id}
                          type="button"
                          onClick={() => setSelectedClass(cl.name)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            selectedClass === cl.name
                              ? "bg-blue-600 text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {cl.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {filteredAssignments.length ? (
                  <div className="space-y-3">
                    {filteredAssignments.map((a) => renderAssignmentCard(a))}
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center">
                    <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <div className="font-bold text-slate-700 text-sm">
                      Không tìm thấy bài tập phù hợp
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm nhé.
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* HISTORY TAB */}
            {activeTab === "history" && (
              <div className="grid lg:grid-cols-2 gap-6">
                {/* Exam History */}
                <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                      <FileText className="w-4 h-4 text-indigo-600" />
                      <span>Lịch sử điểm thi trắc nghiệm</span>
                    </div>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {data?.examHistory.length ?? 0} lượt
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data?.examHistory.length ? (
                      data.examHistory.map((h) => (
                        <div
                          key={h.id}
                          className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 transition"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-800 break-words">
                              {h.exam_title}
                            </div>
                            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                {h.show_score ?? h.show_answers
                                  ? `Đúng ${h.correct_count}/${h.total_questions} câu`
                                  : "Đã nộp bài"}
                              </span>
                              <span>·</span>
                              <span>{formatDateTime(h.submitted_at)}</span>
                            </div>
                          </div>

                          {h.show_answers ? (
                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                              <span
                                className={`font-extrabold text-xs px-3 py-1.5 rounded-xl border ${
                                  typeof h.score === "number"
                                    ? getScoreBadgeClass(h.score)
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                {h.score} / 10
                              </span>
                              <button
                                onClick={() => openReview(h.id)}
                                disabled={loadingReviewId === h.id}
                                className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/60 transition cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Xem đáp án</span>
                              </button>
                            </div>
                          ) : h.show_score ? (
                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                              <span
                                className={`font-extrabold text-xs px-3 py-1.5 rounded-xl border ${
                                  typeof h.score === "number"
                                    ? getScoreBadgeClass(h.score)
                                    : "bg-blue-50 text-blue-700 border-blue-200"
                                }`}
                              >
                                {h.score} / 10
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 border border-slate-200/70">
                                <EyeOff className="w-3.5 h-3.5" />
                                <span>Ẩn đáp án</span>
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70 shrink-0 self-start sm:self-auto">
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Đang ẩn kết quả</span>
                            </span>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="p-10 text-center">
                        <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <div className="text-sm font-semibold text-slate-600">
                          Chưa có lịch sử thi
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Bạn chưa hoàn thành đề thi trắc nghiệm nào.
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Assignment History */}
                <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
                  <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                    <div className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-blue-600" />
                      <span>Lịch sử nộp &amp; chấm bài tập</span>
                    </div>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {data?.assignmentHistory.length ?? 0} bài
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data?.assignmentHistory.length ? (
                      data.assignmentHistory.map((h) => (
                        <div key={h.id} className="px-5 py-4 space-y-2 hover:bg-slate-50/60 transition">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-slate-800 break-words">
                                {h.assignment_title}
                              </div>
                              <div className="text-xs text-slate-400 mt-0.5">
                                Nộp lúc: {formatDateTime(h.submitted_at)}
                              </div>
                            </div>
                            {h.status === "graded" ? (
                              <span className="inline-flex items-center gap-1 text-xs font-extrabold px-3 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {h.score}/{h.max_score}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70 shrink-0">
                                <Clock className="w-3.5 h-3.5" />
                                Đang chờ chấm
                              </span>
                            )}
                          </div>
                          {h.feedback && (
                            <div className="flex items-start gap-2 text-xs text-slate-700 bg-blue-50/60 border border-blue-100 p-3 rounded-xl break-words">
                              <MessageSquareText className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                              <div>
                                <span className="font-bold text-blue-900">Nhận xét của GV: </span>
                                {h.feedback}
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="p-10 text-center">
                        <ClipboardList className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <div className="text-sm font-semibold text-slate-600">
                          Chưa có lịch sử nộp bài
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Bạn chưa nộp bài tập tự luận nào.
                        </p>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}
          </>
        )}
      </main>

      {/* Review Exam Submission Modal */}
      {reviewData &&
        (() => {
          let reviewAssets: Record<string, AssetItem> = {};
          try {
            if (reviewData.submission.assets_json) {
              reviewAssets = JSON.parse(reviewData.submission.assets_json);
            }
          } catch {
            reviewAssets = {};
          }

          const totalCount = reviewData.breakdown.length;
          const correctCount = reviewData.breakdown.filter((i) => i.is_correct).length;
          const wrongCount = totalCount - correctCount;
          const visibleBreakdown = reviewData.breakdown.filter((item) => {
            if (reviewFilter === "correct") return item.is_correct;
            if (reviewFilter === "wrong") return !item.is_correct;
            return true;
          });

          return (
            <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-w-3xl w-full max-h-[92vh] sm:max-h-[88vh] flex flex-col overflow-hidden">
                {/* Modal Header */}
                <div className="px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/70 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex items-center gap-3.5">
                      <div
                        className={`w-12 h-12 rounded-2xl border flex flex-col items-center justify-center shrink-0 ${getScoreBadgeClass(
                          reviewData.submission.score
                        )}`}
                      >
                        <span className="text-base font-extrabold leading-none">
                          {reviewData.submission.score}
                        </span>
                        <span className="text-[10px] font-semibold opacity-75">/10</span>
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-slate-900 text-sm sm:text-base truncate">
                          {reviewData.submission.exam_title}
                        </h3>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Đúng trọn vẹn{" "}
                          <strong className="text-emerald-700">
                            {reviewData.submission.correct_count}/
                            {reviewData.submission.total_questions}
                          </strong>{" "}
                          câu
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={closeReview}
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition cursor-pointer shrink-0"
                      aria-label="Đóng"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Filter pills */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setReviewFilter("all")}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        reviewFilter === "all"
                          ? "bg-slate-900 text-white"
                          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      Tất cả ({totalCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewFilter("correct")}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        reviewFilter === "correct"
                          ? "bg-emerald-600 text-white"
                          : "bg-white text-emerald-700 border border-emerald-200 hover:bg-emerald-50"
                      }`}
                    >
                      Làm đúng ({correctCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewFilter("wrong")}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        reviewFilter === "wrong"
                          ? "bg-rose-600 text-white"
                          : "bg-white text-rose-700 border border-rose-200 hover:bg-rose-50"
                      }`}
                    >
                      Cần xem lại ({wrongCount})
                    </button>
                  </div>
                </div>

                {/* Modal Body */}
                <div className="p-4 sm:p-6 overflow-y-auto space-y-3.5">
                  {visibleBreakdown.length ? (
                    visibleBreakdown.map((item) => (
                      <div
                        key={item.question_id}
                        className={`p-4 rounded-2xl border ${
                          item.is_correct
                            ? "border-emerald-200/80 bg-emerald-50/30"
                            : item.earned_points > 0
                            ? "border-amber-200/80 bg-amber-50/30"
                            : "border-rose-200/80 bg-rose-50/30"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="text-sm font-semibold text-slate-800 min-w-0 break-words leading-relaxed">
                            <span className="inline-flex items-center text-xs font-extrabold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md mr-2 align-middle">
                              Câu {item.order_index} · Phần {item.part}
                            </span>
                            <AzotaRichText text={item.content} assets={reviewAssets} />
                          </div>
                          {item.is_correct ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                          )}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-slate-600">
                            Bạn chọn:{" "}
                            <strong
                              className={
                                item.is_correct ? "text-emerald-700" : "text-rose-600"
                              }
                            >
                              {item.selected || "Bỏ trống"}
                            </strong>
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200/80 text-slate-600">
                            Đáp án đúng:{" "}
                            <strong className="text-emerald-700">
                              {item.correct_option}
                            </strong>
                          </span>
                          <span className="ml-auto font-bold text-slate-500">
                            +{item.earned_points}/{item.max_points}đ
                          </span>
                        </div>

                        {item.explanation && (
                          <div className="mt-3 p-3 rounded-xl bg-white/90 border border-amber-200/70 text-xs text-slate-700 break-words">
                            <div className="font-bold text-amber-700 mb-1">
                              Hướng dẫn giải:
                            </div>
                            <AzotaRichText text={item.explanation} assets={reviewAssets} />
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="py-10 text-center text-sm text-slate-400">
                      Không có câu hỏi nào trong mục này.
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}

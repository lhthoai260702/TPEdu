"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useDialog } from "@/components/DialogProvider";
import ClassroomStatisticsPanel from "@/components/ClassroomStatisticsPanel";
import SuperAdminExamDetailView from "@/components/SuperAdminExamDetailView";
import { formatDateTime, normalizeExamResultMode } from "@/lib/utils";
import { getUrlSearchParams, pushUrlParams } from "@/lib/url-history";
import {
  ArrowLeft,
  BarChart3,
  ExternalLink,
  Search,
  Users,
  FileText,
  ClipboardList,
  Trash2,
  Pencil,
  Eye,
  X,
  Clock,
  CheckCircle2,
  Loader2,
  BookOpen,
} from "lucide-react";

export interface SuperAdminClassroom {
  id: number;
  teacher_id: number;
  teacher_name: string;
  teacher_email: string;
  name: string;
  grade: string;
  academic_year: string;
  join_code: string;
  created_at: string;
  student_count: number;
  exam_count: number;
  assignment_count: number;
}

export interface SuperAdminExam {
  id: number;
  teacher_id: number;
  teacher_name: string;
  teacher_email: string;
  classroom_id: number | null;
  classroom_names: string[];
  title: string;
  duration_minutes: number;
  share_code: string;
  is_published: number;
  show_answers: number;
  max_attempts: number;
  due_date: string;
  created_at: string;
  question_count: number;
  submission_count: number;
}

export interface SuperAdminAssignment {
  id: number;
  teacher_id: number;
  teacher_name: string;
  teacher_email: string;
  classroom_id: number | null;
  classroom_name: string | null;
  title: string;
  due_date: string;
  share_code: string;
  max_score: number;
  created_at: string;
  submission_count: number;
  graded_count: number;
}

interface ClassroomStudentRow {
  id: number;
  student_code: string;
  full_name: string;
  email: string;
  phone: string;
  created_at: string;
  account_username: string | null;
}

interface AssignmentSubmissionRow {
  id: number;
  student_name: string;
  student_class: string;
  content: string;
  attachment_name: string;
  attachment_url: string;
  status: string;
  score: number | null;
  feedback: string;
  submitted_at: string;
  graded_at: string | null;
}

export default function SuperAdminResourcesPanel({
  activeTab,
  classrooms,
  exams,
  assignments,
  loading,
  onRefresh,
  onToast,
}: {
  activeTab: "classrooms" | "exams" | "assignments";
  classrooms: SuperAdminClassroom[];
  exams: SuperAdminExam[];
  assignments: SuperAdminAssignment[];
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onToast: (msg: string) => void;
}) {
  const dialog = useDialog();
  const [search, setSearch] = useState("");
  const [teacherFilter, setTeacherFilter] = useState<string>("all");
  const [busyKey, setBusyKey] = useState<string>("");

  // Inline drill-down states
  const [selectedExamId, setSelectedExamIdState] = useState<number | null>(null);
  const [selectedClassStats, setSelectedClassStatsState] = useState<SuperAdminClassroom | null>(null);

  const setSelectedExamId = useCallback((next: number | null) => {
    setSelectedExamIdState(next);
    pushUrlParams({ examId: next === null ? null : String(next) });
  }, []);

  const setSelectedClassStats = useCallback((next: SuperAdminClassroom | null) => {
    setSelectedClassStatsState(next);
    pushUrlParams({ statsClassId: next === null ? null : String(next.id) });
  }, []);

  // Assignment submissions modal
  const [viewingAssignment, setViewingAssignment] = useState<SuperAdminAssignment | null>(null);
  const [assignmentSubs, setAssignmentSubs] = useState<AssignmentSubmissionRow[]>([]);
  const [loadingAssignSubs, setLoadingAssignSubs] = useState(false);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = getUrlSearchParams();
      if (activeTab === "exams") {
        const examIdRaw = params.get("examId");
        const examIdNum = examIdRaw ? Number(examIdRaw) : NaN;
        setSelectedExamIdState(
          examIdRaw && Number.isInteger(examIdNum) && examIdNum > 0 ? examIdNum : null
        );
      } else {
        setSelectedExamIdState(null);
      }

      if (activeTab === "classrooms") {
        const statsClassRaw = params.get("statsClassId");
        const statsClassNum = statsClassRaw ? Number(statsClassRaw) : NaN;
        if (statsClassRaw && Number.isInteger(statsClassNum) && statsClassNum > 0) {
          const found = classrooms.find((c) => c.id === statsClassNum) || null;
          setSelectedClassStatsState(found);
        } else {
          setSelectedClassStatsState(null);
        }
      } else {
        setSelectedClassStatsState(null);
      }
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [activeTab, classrooms]);

  // Classroom students modal
  const [viewingClass, setViewingClass] = useState<SuperAdminClassroom | null>(null);
  const [classStudents, setClassStudents] = useState<ClassroomStudentRow[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Edit classroom modal
  const [editingClass, setEditingClass] = useState<SuperAdminClassroom | null>(null);
  const [classNameDraft, setClassNameDraft] = useState("");
  const [classGradeDraft, setClassGradeDraft] = useState("");
  const [classYearDraft, setClassYearDraft] = useState("");

  // Edit exam title modal
  const [editingExam, setEditingExam] = useState<SuperAdminExam | null>(null);
  const [examTitleDraft, setExamTitleDraft] = useState("");

  // Edit assignment modal
  const [editingAssignment, setEditingAssignment] = useState<SuperAdminAssignment | null>(null);
  const [assignmentTitleDraft, setAssignmentTitleDraft] = useState("");
  const [assignmentDueDraft, setAssignmentDueDraft] = useState("");
  const [assignmentMaxScoreDraft, setAssignmentMaxScoreDraft] = useState("10");

  const teacherOptions = useMemo(() => {
    const map = new Map<number, { id: number; name: string; email: string }>();
    const list =
      activeTab === "classrooms"
        ? classrooms
        : activeTab === "exams"
          ? exams
          : assignments;
    for (const item of list) {
      if (!map.has(item.teacher_id)) {
        map.set(item.teacher_id, {
          id: item.teacher_id,
          name: item.teacher_name,
          email: item.teacher_email,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }, [activeTab, classrooms, exams, assignments]);

  const filteredClassrooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classrooms.filter((c) => {
      if (teacherFilter !== "all" && String(c.teacher_id) !== teacherFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.join_code.toLowerCase().includes(q) ||
        c.teacher_name.toLowerCase().includes(q) ||
        c.teacher_email.toLowerCase().includes(q) ||
        (c.grade || "").toLowerCase().includes(q)
      );
    });
  }, [classrooms, search, teacherFilter]);

  const filteredExams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exams.filter((e) => {
      if (teacherFilter !== "all" && String(e.teacher_id) !== teacherFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.share_code.toLowerCase().includes(q) ||
        e.teacher_name.toLowerCase().includes(q) ||
        e.teacher_email.toLowerCase().includes(q) ||
        e.classroom_names.some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [exams, search, teacherFilter]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      if (teacherFilter !== "all" && String(a.teacher_id) !== teacherFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.share_code.toLowerCase().includes(q) ||
        a.teacher_name.toLowerCase().includes(q) ||
        a.teacher_email.toLowerCase().includes(q) ||
        (a.classroom_name || "").toLowerCase().includes(q)
      );
    });
  }, [assignments, search, teacherFilter]);

  async function openClassStudents(c: SuperAdminClassroom) {
    setViewingClass(c);
    setClassStudents([]);
    setLoadingStudents(true);
    try {
      const res = await fetch(`/api/admin/resources?type=classroom_students&id=${c.id}`);
      if (res.ok) {
        const data = await res.json();
        setClassStudents(data.students || []);
      }
    } finally {
      setLoadingStudents(false);
    }
  }

  async function handleRemoveStudent(st: ClassroomStudentRow) {
    if (!viewingClass) return;
    const ok = await dialog.confirm({
      title: "Xóa học sinh khỏi lớp",
      message: `Xóa "${st.full_name}" khỏi lớp "${viewingClass.name}"?`,
      confirmText: "Xóa khỏi lớp",
      variant: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/admin/resources?type=student&id=${st.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setClassStudents((prev) => prev.filter((x) => x.id !== st.id));
      onToast(`Đã xóa "${st.full_name}" khỏi lớp ${viewingClass.name}.`);
      await onRefresh();
    }
  }

  async function handleDeleteClassroom(c: SuperAdminClassroom) {
    const ok = await dialog.confirm({
      title: "Xóa lớp học",
      message: `Bạn có chắc muốn xóa lớp "${c.name}" (GV: ${c.teacher_name})? Danh sách học sinh trong lớp sẽ bị xóa.`,
      confirmText: "Xóa lớp",
      variant: "danger",
    });
    if (!ok) return;
    setBusyKey(`del-c-${c.id}`);
    try {
      const res = await fetch(`/api/admin/resources?type=classroom&id=${c.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onToast(`Đã xóa lớp "${c.name}".`);
        await onRefresh();
      }
    } finally {
      setBusyKey("");
    }
  }

  async function handleSaveClassroom(e: React.FormEvent) {
    e.preventDefault();
    if (!editingClass) return;
    setBusyKey(`edit-c-${editingClass.id}`);
    try {
      const res = await fetch("/api/admin/resources", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "classroom",
          id: editingClass.id,
          name: classNameDraft,
          grade: classGradeDraft,
          academic_year: classYearDraft,
        }),
      });
      if (res.ok) {
        setEditingClass(null);
        onToast("Đã cập nhật thông tin lớp học.");
        await onRefresh();
      }
    } finally {
      setBusyKey("");
    }
  }

  async function handleUpdateExam(
    exam: SuperAdminExam,
    patch: { title?: string; show_answers?: number; is_published?: number }
  ) {
    setBusyKey(`exam-${exam.id}`);
    try {
      const res = await fetch("/api/admin/resources", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "exam",
          id: exam.id,
          ...patch,
        }),
      });
      if (res.ok) {
        onToast("Đã cập nhật đề thi.");
        await onRefresh();
      }
    } finally {
      setBusyKey("");
    }
  }

  async function handleDeleteExam(e: SuperAdminExam) {
    const ok = await dialog.confirm({
      title: "Xóa đề thi",
      message: `Bạn có chắc muốn xóa đề thi "${e.title}" (GV: ${e.teacher_name})? Toàn bộ câu hỏi và ${e.submission_count} lượt nộp bài sẽ bị xóa vĩnh viễn.`,
      confirmText: "Xóa đề thi",
      variant: "danger",
    });
    if (!ok) return;
    setBusyKey(`del-e-${e.id}`);
    try {
      const res = await fetch(`/api/admin/resources?type=exam&id=${e.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onToast(`Đã xóa đề thi "${e.title}".`);
        await onRefresh();
      }
    } finally {
      setBusyKey("");
    }
  }

  async function handleSaveAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAssignment) return;
    setBusyKey(`edit-a-${editingAssignment.id}`);
    try {
      const res = await fetch("/api/admin/resources", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "assignment",
          id: editingAssignment.id,
          title: assignmentTitleDraft,
          due_date: assignmentDueDraft,
          max_score: Number(assignmentMaxScoreDraft) || 10,
        }),
      });
      if (res.ok) {
        setEditingAssignment(null);
        onToast("Đã cập nhật bài tập.");
        await onRefresh();
      }
    } finally {
      setBusyKey("");
    }
  }

  async function openAssignmentSubmissions(a: SuperAdminAssignment) {
    setViewingAssignment(a);
    setAssignmentSubs([]);
    setLoadingAssignSubs(true);
    try {
      const res = await fetch(`/api/admin/resources?type=assignment_submissions&id=${a.id}`);
      if (res.ok) {
        const data = await res.json();
        setAssignmentSubs(data.submissions || []);
      }
    } finally {
      setLoadingAssignSubs(false);
    }
  }

  async function handleDeleteAssignment(a: SuperAdminAssignment) {
    const ok = await dialog.confirm({
      title: "Xóa bài tập",
      message: `Bạn có chắc muốn xóa bài tập "${a.title}" (GV: ${a.teacher_name})? Toàn bộ ${a.submission_count} bài nộp sẽ bị xóa vĩnh viễn.`,
      confirmText: "Xóa bài tập",
      variant: "danger",
    });
    if (!ok) return;
    setBusyKey(`del-a-${a.id}`);
    try {
      const res = await fetch(`/api/admin/resources?type=assignment&id=${a.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onToast(`Đã xóa bài tập "${a.title}".`);
        await onRefresh();
      }
    } finally {
      setBusyKey("");
    }
  }

  if (activeTab === "exams" && selectedExamId !== null) {
    return (
      <SuperAdminExamDetailView
        examId={selectedExamId}
        onBack={() => setSelectedExamId(null)}
      />
    );
  }

  if (activeTab === "classrooms" && selectedClassStats) {
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedClassStats(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại</span>
            </button>
            <div className="min-w-0">
              <h2 className="font-bold text-slate-800 text-base truncate">
                Thống kê &amp; Tổng hợp điểm · {selectedClassStats.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                GV: <strong>{selectedClassStats.teacher_name}</strong> ({selectedClassStats.teacher_email}) · Mã lớp:{" "}
                <code className="font-bold text-blue-700">{selectedClassStats.join_code}</code>
              </p>
            </div>
          </div>
        </div>
        <ClassroomStatisticsPanel classroomId={selectedClassStats.id} />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
      {/* Filter & Search Header */}
      <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {activeTab === "classrooms" ? (
            <BookOpen className="w-5 h-5 text-blue-600" />
          ) : activeTab === "exams" ? (
            <FileText className="w-5 h-5 text-indigo-600" />
          ) : (
            <ClipboardList className="w-5 h-5 text-emerald-600" />
          )}
          <h2 className="font-bold text-slate-800 text-base">
            {activeTab === "classrooms"
              ? `Quản lý tất cả lớp học (${filteredClassrooms.length})`
              : activeTab === "exams"
                ? `Quản lý tất cả đề thi (${filteredExams.length})`
                : `Quản lý tất cả bài tập (${filteredAssignments.length})`}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === "classrooms"
                  ? "Tìm tên lớp, mã lớp, GV..."
                  : activeTab === "exams"
                    ? "Tìm tên đề, mã đề, GV..."
                    : "Tìm tiêu đề bài tập, mã, GV..."
              }
              className="pl-9 pr-3 py-1.5 w-56 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-medium bg-slate-50 text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="all">Tất cả giáo viên</option>
            {teacherOptions.map((t) => (
              <option key={t.id} value={String(t.id)}>
                {t.name} ({t.email})
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Đang tải dữ liệu toàn hệ thống...</span>
        </div>
      ) : activeTab === "classrooms" ? (
        /* CLASSROOMS TABLE */
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="px-5 py-3">Lớp học</th>
                <th className="px-5 py-3">Mã lớp</th>
                <th className="px-5 py-3">Giáo viên</th>
                <th className="px-5 py-3">Sĩ số</th>
                <th className="px-5 py-3">Đề thi / Bài tập</th>
                <th className="px-5 py-3">Ngày tạo</th>
                <th className="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClassrooms.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-slate-800">{c.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {c.grade ? `Khối ${c.grade}` : "Chưa ghi khối"} · {c.academic_year || "—"}
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    <code className="text-xs font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100">
                      {c.join_code}
                    </code>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-slate-700 text-xs">{c.teacher_name}</div>
                    <div className="text-[11px] text-slate-400">{c.teacher_email}</div>
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {c.student_count} HS
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    {c.exam_count} đề · {c.assignment_count} BT
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {formatDateTime(c.created_at)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedClassStats(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition cursor-pointer"
                        title="Xem thống kê & tổng hợp điểm lớp"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span>Thống kê</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openClassStudents(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition cursor-pointer"
                        title="Xem danh sách học sinh"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>HS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingClass(c);
                          setClassNameDraft(c.name);
                          setClassGradeDraft(c.grade || "");
                          setClassYearDraft(c.academic_year || "");
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                        title="Sửa thông tin lớp"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `del-c-${c.id}`}
                        onClick={() => handleDeleteClassroom(c)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer disabled:opacity-50"
                        title="Xóa lớp học"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredClassrooms.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    Không có lớp học nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : activeTab === "exams" ? (
        /* EXAMS TABLE */
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="px-5 py-3">Đề thi</th>
                <th className="px-5 py-3">Giáo viên</th>
                <th className="px-5 py-3">Lớp giao</th>
                <th className="px-5 py-3">Cấu trúc / Nộp</th>
                <th className="px-5 py-3">Kết quả HS</th>
                <th className="px-5 py-3">Trạng thái</th>
                <th className="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExams.map((e) => {
                const mode = normalizeExamResultMode(e.show_answers);
                return (
                  <tr key={e.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 max-w-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedExamId(e.id)}
                        className="font-semibold text-slate-800 hover:text-blue-600 truncate block max-w-full text-left transition cursor-pointer"
                        title={`Xem bảng điểm, thống kê & đáp án: ${e.title}`}
                      >
                        {e.title}
                      </button>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                        <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                          {e.share_code}
                        </code>
                        <span>{formatDateTime(e.created_at)}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-700 text-xs">{e.teacher_name}</div>
                      <div className="text-[11px] text-slate-400">{e.teacher_email}</div>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {e.classroom_names.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {e.classroom_names.map((cn) => (
                            <span
                              key={cn}
                              className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-medium text-[11px]"
                            >
                              {cn}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">Giao tự do</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                      <div>
                        {e.question_count} câu · {e.duration_minutes}p
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {e.submission_count} lượt nộp
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        value={mode}
                        disabled={busyKey === `exam-${e.id}`}
                        onChange={(ev) =>
                          handleUpdateExam(e, {
                            show_answers: normalizeExamResultMode(Number(ev.target.value)),
                          })
                        }
                        className={`text-xs font-semibold px-2.5 py-1 rounded-lg border outline-none cursor-pointer disabled:opacity-50 ${
                          mode === 1
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : mode === 3
                              ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                              : mode === 2
                                ? "bg-blue-50 border-blue-200 text-blue-700"
                                : "bg-amber-50 border-amber-200 text-amber-700"
                        }`}
                      >
                        <option value={1}>Bật kết quả</option>
                        <option value={3}>Mở sau hạn nộp</option>
                        <option value={2}>Bật điểm</option>
                        <option value={0}>Tắt kết quả</option>
                      </select>
                    </td>
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        disabled={busyKey === `exam-${e.id}`}
                        onClick={() =>
                          handleUpdateExam(e, { is_published: e.is_published ? 0 : 1 })
                        }
                        className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                          e.is_published
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                            : "bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200"
                        }`}
                      >
                        {e.is_published ? "Đang mở" : "Đang ẩn"}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedExamId(e.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition cursor-pointer"
                          title="Xem bảng điểm, thống kê & đáp án"
                        >
                          <BarChart3 className="w-3.5 h-3.5" />
                          <span>Chi tiết</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExam(e);
                            setExamTitleDraft(e.title);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                          title="Đổi tên đề thi"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `del-e-${e.id}`}
                          onClick={() => handleDeleteExam(e)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer disabled:opacity-50"
                          title="Xóa đề thi"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredExams.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    Không có đề thi nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* ASSIGNMENTS TABLE */
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="px-5 py-3">Bài tập</th>
                <th className="px-5 py-3">Giáo viên</th>
                <th className="px-5 py-3">Lớp giao</th>
                <th className="px-5 py-3">Bài nộp / Đã chấm</th>
                <th className="px-5 py-3">Thang điểm</th>
                <th className="px-5 py-3">Hạn nộp</th>
                <th className="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAssignments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 max-w-xs">
                    <div className="font-semibold text-slate-800 truncate" title={a.title}>
                      {a.title}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                      <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                        {a.share_code}
                      </code>
                      <span>{formatDateTime(a.created_at)}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-slate-700 text-xs">{a.teacher_name}</div>
                    <div className="text-[11px] text-slate-400">{a.teacher_email}</div>
                  </td>
                  <td className="px-5 py-3.5 text-xs">
                    {a.classroom_name ? (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium text-[11px]">
                        {a.classroom_name}
                      </span>
                    ) : (
                      <span className="text-slate-400">Giao tự do</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-700">
                    <span className="font-semibold">{a.submission_count}</span> nộp ·{" "}
                    <span className="text-emerald-700 font-semibold">{a.graded_count}</span> đã chấm
                  </td>
                  <td className="px-5 py-3.5 text-xs font-semibold text-slate-700">
                    {a.max_score} điểm
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {a.due_date ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {formatDateTime(a.due_date)}
                      </span>
                    ) : (
                      "Không giới hạn"
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openAssignmentSubmissions(a)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition cursor-pointer"
                        title="Xem danh sách bài nộp & điểm"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Bài nộp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAssignment(a);
                          setAssignmentTitleDraft(a.title);
                          setAssignmentDueDraft(a.due_date || "");
                          setAssignmentMaxScoreDraft(String(a.max_score || 10));
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer"
                        title="Sửa bài tập"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `del-a-${a.id}`}
                        onClick={() => handleDeleteAssignment(a)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer disabled:opacity-50"
                        title="Xóa bài tập"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredAssignments.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    Không có bài tập nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Assignment Submissions Modal */}
      {viewingAssignment && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setViewingAssignment(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base">
                  Bài nộp &amp; Điểm · {viewingAssignment.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  GV: {viewingAssignment.teacher_name} · Thang điểm: {viewingAssignment.max_score}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingAssignment(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {loadingAssignSubs ? (
                <div className="p-10 flex items-center justify-center gap-2 text-slate-400 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tải danh sách bài nộp...</span>
                </div>
              ) : assignmentSubs.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  Chưa có học sinh nào nộp bài tập này.
                </div>
              ) : (
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase sticky top-0">
                    <tr>
                      <th className="px-5 py-2.5">STT</th>
                      <th className="px-5 py-2.5">Học sinh</th>
                      <th className="px-5 py-2.5">Lớp</th>
                      <th className="px-5 py-2.5">Điểm</th>
                      <th className="px-5 py-2.5">Nhận xét / Đính kèm</th>
                      <th className="px-5 py-2.5">Nộp lúc</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assignmentSubs.map((s, idx) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-2.5 text-xs text-slate-400">{idx + 1}</td>
                        <td className="px-5 py-2.5 font-semibold text-slate-800">
                          {s.student_name}
                        </td>
                        <td className="px-5 py-2.5 text-xs text-slate-600">
                          {s.student_class || "—"}
                        </td>
                        <td className="px-5 py-2.5">
                          {s.status === "graded" && s.score !== null ? (
                            <span className="inline-block text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700">
                              {s.score} / {viewingAssignment.max_score}
                            </span>
                          ) : (
                            <span className="inline-block text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700">
                              Chưa chấm
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-xs text-slate-600 max-w-xs">
                          {s.feedback && <div className="truncate">{s.feedback}</div>}
                          {s.attachment_url && (
                            <a
                              href={s.attachment_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 hover:underline mt-0.5"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>{s.attachment_name || "Xem file nộp"}</span>
                            </a>
                          )}
                          {!s.feedback && !s.attachment_url && "—"}
                        </td>
                        <td className="px-5 py-2.5 text-xs text-slate-500">
                          {formatDateTime(s.submitted_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Classroom Students Modal */}
      {viewingClass && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setViewingClass(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base">
                  Danh sách học sinh · {viewingClass.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  GV: {viewingClass.teacher_name} · Mã lớp: {viewingClass.join_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingClass(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {loadingStudents ? (
                <div className="p-10 flex items-center justify-center gap-2 text-slate-400 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tải danh sách học sinh...</span>
                </div>
              ) : classStudents.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  Lớp này chưa có học sinh nào.
                </div>
              ) : (
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase sticky top-0">
                    <tr>
                      <th className="px-5 py-2.5">STT</th>
                      <th className="px-5 py-2.5">Họ và tên</th>
                      <th className="px-5 py-2.5">Tài khoản</th>
                      <th className="px-5 py-2.5 text-right">Xóa khỏi lớp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classStudents.map((st, idx) => (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-2.5 text-xs text-slate-400">{idx + 1}</td>
                        <td className="px-5 py-2.5 font-semibold text-slate-800">
                          {st.full_name}
                          {st.student_code && (
                            <span className="ml-2 text-[11px] font-normal text-slate-400">
                              ({st.student_code})
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-xs text-slate-600">
                          {st.account_username || st.email || "—"}
                        </td>
                        <td className="px-5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveStudent(st)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                            title="Xóa khỏi lớp"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Classroom Modal */}
      {editingClass && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setEditingClass(null)}
        >
          <form
            onSubmit={handleSaveClassroom}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-base">Sửa thông tin lớp học</h3>
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Tên lớp *
                </label>
                <input
                  type="text"
                  required
                  value={classNameDraft}
                  onChange={(e) => setClassNameDraft(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Khối</label>
                  <input
                    type="text"
                    value={classGradeDraft}
                    onChange={(e) => setClassGradeDraft(e.target.value)}
                    placeholder="VD: 12"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Năm học
                  </label>
                  <input
                    type="text"
                    value={classYearDraft}
                    onChange={(e) => setClassYearDraft(e.target.value)}
                    placeholder="2026-2027"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busyKey === `edit-c-${editingClass.id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Lưu thay đổi</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Exam Title Modal */}
      {editingExam && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setEditingExam(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await handleUpdateExam(editingExam, { title: examTitleDraft });
              setEditingExam(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-base">Đổi tên đề thi</h3>
              <button
                type="button"
                onClick={() => setEditingExam(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Tiêu đề đề thi *
              </label>
              <input
                type="text"
                required
                value={examTitleDraft}
                onChange={(e) => setExamTitleDraft(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingExam(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busyKey === `exam-${editingExam.id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Lưu tên đề</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Assignment Modal */}
      {editingAssignment && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setEditingAssignment(null)}
        >
          <form
            onSubmit={handleSaveAssignment}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-base">Sửa thông tin bài tập</h3>
              <button
                type="button"
                onClick={() => setEditingAssignment(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Tiêu đề bài tập *
                </label>
                <input
                  type="text"
                  required
                  value={assignmentTitleDraft}
                  onChange={(e) => setAssignmentTitleDraft(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Điểm tối đa
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step="0.5"
                    value={assignmentMaxScoreDraft}
                    onChange={(e) => setAssignmentMaxScoreDraft(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Hạn nộp (tùy chọn)
                  </label>
                  <input
                    type="datetime-local"
                    value={assignmentDueDraft}
                    onChange={(e) => setAssignmentDueDraft(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingAssignment(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busyKey === `edit-a-${editingAssignment.id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Lưu thay đổi</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

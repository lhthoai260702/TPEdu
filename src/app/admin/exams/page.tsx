"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/layout/AdminShell";
import { useDialog } from "@/components/layout/DialogProvider";
import { getCached, setCached } from "@/lib/shared/client-cache";
import { getUrlSearchParams, pushUrlParams } from "@/lib/shared/url-history";
import {
  FileText,
  BookOpen,
  Plus,
  Clock,
  Trash2,
  ExternalLink,
  BarChart3,
  FolderOpen,
  LayoutGrid,
  ArrowLeft,
  ArrowRight,
  Search,
  Shuffle,
  Repeat,
  Globe,
} from "lucide-react";

interface ExamItem {
  id: number;
  title: string;
  description: string;
  duration_minutes: number;
  share_code: string;
  is_published?: number;
  show_answers: number;
  shuffle_questions?: number;
  max_attempts?: number;
  start_time?: string;
  due_date?: string;
  classroom_name: string | null;
  classroom_ids?: number[];
  question_count: number;
  submission_count: number;
  avg_score: number | null;
}

interface ClassroomInfo {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
}

type SelectedFolder = number | "unassigned" | null;

export default function AdminExamsPage() {
  const dialog = useDialog();
  const cachedExams = getCached<{ exams: ExamItem[]; classrooms: ClassroomInfo[] }>("/api/exams");
  const [exams, setExams] = useState<ExamItem[]>(cachedExams?.exams || []);
  const [classrooms, setClassrooms] = useState<ClassroomInfo[]>(cachedExams?.classrooms || []);
  const [loading, setLoading] = useState(!cachedExams);
  const [viewMode, setViewModeState] = useState<"all" | "by_class">("all");
  const [selectedFolder, setSelectedFolderState] = useState<SelectedFolder>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const setViewMode = useCallback((next: "all" | "by_class") => {
    setViewModeState(next);
    pushUrlParams({
      view: next === "all" ? null : next,
      ...(next === "all" ? { folder: null } : {}),
    });
  }, []);

  const setSelectedFolder = useCallback((next: SelectedFolder) => {
    setSelectedFolderState(next);
    pushUrlParams({
      folder: next === null ? null : String(next),
      ...(next !== null ? { view: "by_class" } : {}),
    });
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = getUrlSearchParams();
      const viewParam = params.get("view");
      const folderParam = params.get("folder");

      if (folderParam === "unassigned") {
        setViewModeState("by_class");
        setSelectedFolderState("unassigned");
        return;
      }
      const folderNum = folderParam ? Number(folderParam) : NaN;
      if (folderParam && Number.isInteger(folderNum) && folderNum > 0) {
        setViewModeState("by_class");
        setSelectedFolderState(folderNum);
        return;
      }

      setSelectedFolderState(null);
      setViewModeState(viewParam === "by_class" ? "by_class" : "all");
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  async function loadExams(background = false) {
    if (!background) setLoading(true);
    const res = await fetch("/api/exams");
    if (res.ok) {
      const data = await res.json();
      setCached("/api/exams", data);
      setExams(data.exams || []);
      setClassrooms(data.classrooms || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadExams(Boolean(cachedExams));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDelete(id: number, title: string) {
    const ok = await dialog.confirm({
      title: "Xóa đề thi",
      message: `Bạn có chắc muốn xóa đề thi "${title}" và toàn bộ bài làm của học sinh?`,
      confirmText: "Xóa đề thi",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/exams/${id}`, { method: "DELETE" });
    loadExams();
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredAllExams = useMemo(() => {
    if (!normalizedQuery) return exams;
    return exams.filter(
      (e) =>
        e.title.toLowerCase().includes(normalizedQuery) ||
        e.share_code.toLowerCase().includes(normalizedQuery) ||
        (e.classroom_name || "").toLowerCase().includes(normalizedQuery)
    );
  }, [exams, normalizedQuery]);

  // Group exams by classroom ID + an "unassigned" bucket for Giao tự do
  const folderStats = useMemo(() => {
    const byClassId = new Map<number, ExamItem[]>();
    for (const cl of classrooms) {
      byClassId.set(cl.id, []);
    }
    const unassigned: ExamItem[] = [];

    for (const exam of exams) {
      const ids = exam.classroom_ids || [];
      if (ids.length === 0) {
        unassigned.push(exam);
      } else {
        for (const cid of ids) {
          if (!byClassId.has(cid)) {
            byClassId.set(cid, []);
          }
          byClassId.get(cid)!.push(exam);
        }
      }
    }

    const classFolders = classrooms.map((cl) => {
      const list = byClassId.get(cl.id) || [];
      const totalSubmissions = list.reduce((sum, e) => sum + (e.submission_count || 0), 0);
      return {
        ...cl,
        exams: list,
        examCount: list.length,
        totalSubmissions,
      };
    });

    return {
      classFolders,
      unassigned,
      unassignedSubmissions: unassigned.reduce((sum, e) => sum + (e.submission_count || 0), 0),
    };
  }, [classrooms, exams]);

  const activeFolderInfo = useMemo(() => {
    if (selectedFolder === null) return null;
    if (selectedFolder === "unassigned") {
      const list = folderStats.unassigned;
      const filtered = normalizedQuery
        ? list.filter(
            (e) =>
              e.title.toLowerCase().includes(normalizedQuery) ||
              e.share_code.toLowerCase().includes(normalizedQuery)
          )
        : list;
      return {
        name: "Giao tự do (Chưa gắn lớp)",
        subtitle: "Các đề thi chia sẻ qua link công khai, chưa gán vào lớp cụ thể",
        exams: filtered,
        totalCount: list.length,
      };
    }

    const folder = folderStats.classFolders.find((f) => f.id === selectedFolder);
    if (!folder) return null;
    const filtered = normalizedQuery
      ? folder.exams.filter(
          (e) =>
            e.title.toLowerCase().includes(normalizedQuery) ||
            e.share_code.toLowerCase().includes(normalizedQuery)
        )
      : folder.exams;

    return {
      name: folder.name,
      subtitle: [folder.grade, folder.academic_year].filter(Boolean).join(" · "),
      exams: filtered,
      totalCount: folder.examCount,
    };
  }, [folderStats, normalizedQuery, selectedFolder]);

  function renderExamCard(exam: ExamItem) {
    return (
      <div
        key={exam.id}
        className="bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between hover:shadow-md hover:border-blue-300 transition"
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700">
                {exam.classroom_name || "Giao tự do"}
              </span>
              <span
                className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                  exam.is_published === 0
                    ? "bg-slate-200 text-slate-600"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {exam.is_published === 0 ? "Đang tắt" : "Đang bật"}
              </span>
              <span
                className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                  exam.show_answers === 1
                    ? "bg-emerald-50 text-emerald-700"
                    : exam.show_answers === 3
                    ? "bg-blue-50 text-blue-700"
                    : exam.show_answers === 2
                    ? "bg-blue-50 text-blue-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {exam.show_answers === 1
                  ? "Hiện KQ & HDG"
                  : exam.show_answers === 3
                  ? "Mở HDG sau hạn"
                  : exam.show_answers === 2
                  ? "Chỉ hiện điểm"
                  : "Ẩn KQ"}
              </span>
              {Boolean(exam.shuffle_questions) && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-50 text-teal-700"
                  title="Trộn câu hỏi & đáp án theo phần"
                >
                  <Shuffle className="w-3 h-3" />
                  Trộn
                </span>
              )}
            </div>
            <button
              onClick={() => handleDelete(exam.id, exam.title)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer shrink-0"
              title="Xóa đề thi"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <Link
            href={`/admin/exams/${exam.id}`}
            className="block font-bold text-slate-800 hover:text-blue-700 text-base mt-2.5 leading-snug"
          >
            {exam.title}
          </Link>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-3">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> {exam.duration_minutes} phút
            </span>
            <span>{exam.question_count} câu hỏi</span>
            <span className="inline-flex items-center gap-1">
              <Repeat className="w-3 h-3" />
              {(exam.max_attempts ?? 1) === 0
                ? "Không giới hạn"
                : `${exam.max_attempts ?? 1} lần`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-4 py-2.5 px-3 rounded-xl bg-slate-50 text-xs">
            <div>
              <span className="text-slate-500">Lượt nộp: </span>
              <span className="font-bold text-slate-800">{exam.submission_count}</span>
            </div>
            <div>
              <span className="text-slate-500">Điểm TB: </span>
              <span className="font-bold text-blue-700">
                {exam.avg_score !== null ? `${exam.avg_score}/10` : "—"}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
          <Link
            href={`/exam/${exam.share_code}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-blue-50 transition"
            title="Xem thử đề thi"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Xem thử</span>
          </Link>
          <Link
            href={`/admin/exams/${exam.id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Kết quả</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <AdminShell title="Quản lý Đề thi">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800">Đề thi trắc nghiệm</h2>
            <p className="text-sm text-slate-500">
              Tạo đề trắc nghiệm, phân loại theo lớp và xem bảng điểm chấm tự động.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/exams/new?mode=bank"
              className="inline-flex items-center justify-center gap-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-sm font-semibold px-4 py-2.5 rounded-xl transition"
            >
              <BookOpen className="w-4 h-4" />
              <span>Tạo từ Kho đề</span>
            </Link>
            <Link
              href="/admin/exams/new"
              className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo đề thi mới</span>
            </Link>
          </div>
        </div>

        {/* View Mode Tabs + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex gap-1 bg-white p-1 rounded-xl border border-slate-200/80 w-fit">
            <button
              type="button"
              onClick={() => {
                setViewMode("all");
                setSelectedFolder(null);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
                viewMode === "all"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span>Tất cả đề thi ({exams.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("by_class")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
                viewMode === "by_class"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <FolderOpen className="w-4 h-4" />
              <span>Theo lớp học ({classrooms.length})</span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên đề thi hoặc lớp..."
              className="w-full pl-9 pr-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-48 bg-white rounded-2xl border border-slate-200 animate-pulse"
              />
            ))}
          </div>
        ) : viewMode === "all" ? (
          filteredAllExams.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <div className="font-semibold text-slate-700">
                {exams.length === 0
                  ? "Chưa có đề thi nào"
                  : "Không tìm thấy đề thi phù hợp"}
              </div>
              <p className="text-sm text-slate-500 mt-1 mb-4">
                {exams.length === 0
                  ? "Bắt đầu tạo đề thi trắc nghiệm đầu tiên ngay bây giờ."
                  : "Hãy thử từ khóa khác."}
              </p>
              {exams.length === 0 && (
                <Link
                  href="/admin/exams/new"
                  className="inline-block bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-xl"
                >
                  + Tạo đề thi
                </Link>
              )}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAllExams.map(renderExamCard)}
            </div>
          )
        ) : activeFolderInfo ? (
          /* Inside a selected class folder */
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedFolder(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Các lớp</span>
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-900 text-base truncate">
                      {activeFolderInfo.name}
                    </h3>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 shrink-0">
                      {activeFolderInfo.totalCount} đề thi
                    </span>
                  </div>
                  {activeFolderInfo.subtitle && (
                    <p className="text-xs text-slate-500 mt-0.5">{activeFolderInfo.subtitle}</p>
                  )}
                </div>
              </div>

              <Link
                href="/admin/exams/new"
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tạo đề mới</span>
              </Link>
            </div>

            {activeFolderInfo.exams.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
                <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <div className="font-semibold text-slate-700">
                  {activeFolderInfo.totalCount === 0
                    ? "Lớp này chưa có đề thi nào"
                    : "Không có đề thi khớp với từ khóa tìm kiếm"}
                </div>
                <p className="text-sm text-slate-500 mt-1 mb-4">
                  {activeFolderInfo.totalCount === 0
                    ? "Bạn có thể tạo đề mới hoặc vào chi tiết đề thi có sẵn để gán thêm lớp này."
                    : "Thử xóa từ khóa tìm kiếm để xem toàn bộ đề của lớp."}
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeFolderInfo.exams.map(renderExamCard)}
              </div>
            )}
          </div>
        ) : (
          /* Class Folder Grid */
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {folderStats.classFolders
              .filter(
                (cl) =>
                  !normalizedQuery ||
                  cl.name.toLowerCase().includes(normalizedQuery) ||
                  cl.exams.some((e) => e.title.toLowerCase().includes(normalizedQuery))
              )
              .map((cl) => (
                <button
                  key={cl.id}
                  type="button"
                  onClick={() => setSelectedFolder(cl.id)}
                  className="bg-white rounded-2xl border border-slate-200/90 p-5 text-left hover:shadow-md hover:border-blue-300 transition flex flex-col justify-between group cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center transition shrink-0">
                        <FolderOpen className="w-5 h-5" />
                      </div>
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                          cl.examCount > 0
                            ? "bg-blue-50 text-blue-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {cl.examCount} đề thi
                      </span>
                    </div>

                    <h3 className="font-bold text-slate-800 group-hover:text-blue-700 text-base mt-3.5 leading-snug transition">
                      {cl.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {[cl.grade, cl.academic_year].filter(Boolean).join(" · ") || "Lớp học"}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      Tổng lượt nộp:{" "}
                      <strong className="text-slate-700">{cl.totalSubmissions}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-blue-600 group-hover:translate-x-0.5 transition">
                      <span>Mở lớp</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              ))}

            {/* Unassigned / Giao tự do Folder */}
            {folderStats.unassigned.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedFolder("unassigned")}
                className="bg-white rounded-2xl border border-dashed border-slate-300 p-5 text-left hover:shadow-md hover:border-blue-300 transition flex flex-col justify-between group cursor-pointer"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                      <Globe className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 tabular-nums">
                      {folderStats.unassigned.length} đề thi
                    </span>
                  </div>

                  <h3 className="font-semibold text-slate-800 group-hover:text-blue-700 text-base mt-3.5 leading-snug transition-colors">
                    Giao tự do
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Các đề thi chưa gán vào lớp cụ thể
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    Tổng lượt nộp:{" "}
                    <strong className="text-slate-700 tabular-nums">
                      {folderStats.unassignedSubmissions}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-blue-600 group-hover:translate-x-0.5 transition-transform">
                    <span>Xem đề</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            )}

            {folderStats.classFolders.length === 0 && folderStats.unassigned.length === 0 && (
              <div className="sm:col-span-2 lg:col-span-3 bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center text-sm text-slate-500">
                Chưa có lớp học hoặc đề thi nào.
              </div>
            )}
          </div>
        )}
      </div>
    </AdminShell>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DEFAULT_THPT_SUBJECTS } from "@/lib/classroom/classroom-constants";
import { useDialog } from "@/components/layout/DialogProvider";
import AzotaRichText, { type AssetItem } from "@/components/layout/AzotaRichText";
import { formatDateTime } from "@/lib/shared/utils";
import {
  FolderPlus,
  FolderOpen,
  Search,
  Pencil,
  Trash2,
  Eye,
  X,
  BookOpen,
  User,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  FileQuestion,
  ArrowUpRight,
} from "lucide-react";

export interface QuestionBankFolderItem {
  id: number;
  teacher_id: number;
  subject_name: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  teacher_name?: string;
  teacher_email?: string;
  total_questions: number;
  part1_count: number;
  part2_count: number;
  part3_count: number;
  part4_count: number;
}

interface TeacherOption {
  id: number;
  name: string;
  email: string;
  folder_count: number;
}

interface BankQuestionPreview {
  id: number;
  folder_id: number;
  part: "I" | "II" | "III" | "IV";
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
  context_group_key: string;
  context_order: number;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
  points: number;
  assets?: Record<string, AssetItem>;
}

interface QuestionBankManagerProps {
  isSuperAdminView?: boolean;
  onCountChange?: (count: number) => void;
}

const PART_LABELS: Record<"I" | "II" | "III" | "IV", string> = {
  I: "Phần I (Trắc nghiệm)",
  II: "Phần II (Đúng/Sai)",
  III: "Phần III (Trả lời ngắn)",
  IV: "Phần IV (Tự luận)",
};

export default function QuestionBankManager({
  isSuperAdminView = false,
  onCountChange,
}: QuestionBankManagerProps) {
  const dialog = useDialog();

  const [folders, setFolders] = useState<QuestionBankFolderItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [readOnly, setReadOnly] = useState(isSuperAdminView);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState("");

  // Filters
  const [subjectFilter, setSubjectFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createSubject, setCreateSubject] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);

  // Rename modal state
  const [renameTarget, setRenameTarget] = useState<QuestionBankFolderItem | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameDescription, setRenameDescription] = useState("");
  const [renameError, setRenameError] = useState("");
  const [renaming, setRenaming] = useState(false);

  // Preview drawer state
  const [previewFolder, setPreviewFolder] = useState<QuestionBankFolderItem | null>(null);
  const [previewQuestions, setPreviewQuestions] = useState<BankQuestionPreview[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewPartFilter, setPreviewPartFilter] = useState<"" | "I" | "II" | "III" | "IV">("");
  const [previewSearch, setPreviewSearch] = useState("");
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewReqIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }, []);

  const loadFolders = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const params = new URLSearchParams();
      if (subjectFilter) params.set("subject_name", subjectFilter);
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (isSuperAdminView && teacherFilter) params.set("teacher_id", teacherFilter);

      const qs = params.toString();
      const res = await fetch(`/api/question-bank/folders${qs ? `?${qs}` : ""}`);
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data.error || "Không thể tải danh sách thư mục kho đề.");
        setFolders([]);
      } else {
        const list: QuestionBankFolderItem[] = data.folders || [];
        setFolders(list);
        setReadOnly(Boolean(data.read_only) || isSuperAdminView);
        if (Array.isArray(data.teachers)) {
          setTeachers(data.teachers);
        }
        if (onCountChange && !subjectFilter && !debouncedQuery && !teacherFilter) {
          onCountChange(list.length);
        }
      }
    } catch {
      setLoadError("Lỗi kết nối máy chủ khi tải kho đề.");
    } finally {
      setLoading(false);
    }
  }, [subjectFilter, debouncedQuery, teacherFilter, isSuperAdminView, onCountChange]);

  useEffect(() => {
    loadFolders();
  }, [loadFolders]);

  const closePreview = useCallback(() => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    previewReqIdRef.current += 1;
    setPreviewFolder(null);
    setPreviewQuestions([]);
    setPreviewError("");
    setPreviewLoading(false);
  }, []);

  useEffect(() => {
    return () => {
      previewAbortRef.current?.abort();
    };
  }, []);

  const loadFolderPreview = useCallback(
    async (folderId: number, part: string, q: string) => {
      previewAbortRef.current?.abort();
      const controller = new AbortController();
      previewAbortRef.current = controller;
      const reqId = ++previewReqIdRef.current;

      setPreviewLoading(true);
      setPreviewError("");
      try {
        const params = new URLSearchParams();
        if (part) params.set("part", part);
        if (q.trim()) params.set("q", q.trim());
        const qs = params.toString();
        const res = await fetch(`/api/question-bank/folders/${folderId}${qs ? `?${qs}` : ""}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (controller.signal.aborted || reqId !== previewReqIdRef.current) return;
        if (!res.ok) {
          setPreviewError(data.error || "Không thể tải chi tiết thư mục.");
          setPreviewQuestions([]);
        } else {
          if (data.folder) {
            setPreviewFolder((prev) => (prev && prev.id === folderId ? data.folder : prev));
          }
          setPreviewQuestions(data.questions || []);
        }
      } catch {
        if (controller.signal.aborted || reqId !== previewReqIdRef.current) return;
        setPreviewError("Lỗi kết nối khi tải câu hỏi trong thư mục.");
      } finally {
        if (reqId === previewReqIdRef.current) {
          setPreviewLoading(false);
        }
      }
    },
    []
  );

  const openPreview = (folder: QuestionBankFolderItem) => {
    previewAbortRef.current?.abort();
    setPreviewQuestions([]);
    setPreviewError("");
    setPreviewPartFilter("");
    setPreviewSearch("");
    setPreviewFolder(folder);
  };

  const previewFolderId = previewFolder?.id ?? null;

  useEffect(() => {
    if (previewFolderId === null) return;
    const delayMs = previewSearch.trim() ? 200 : 0;
    const timer = setTimeout(() => {
      loadFolderPreview(previewFolderId, previewPartFilter, previewSearch);
    }, delayMs);
    return () => {
      clearTimeout(timer);
      previewAbortRef.current?.abort();
    };
  }, [previewFolderId, previewPartFilter, previewSearch, loadFolderPreview]);

  const summary = useMemo(() => {
    let totalQuestions = 0;
    const subjectSet = new Set<string>();
    for (const f of folders) {
      totalQuestions += Number(f.total_questions || 0);
      if (f.subject_name) subjectSet.add(f.subject_name);
    }
    return {
      folderCount: folders.length,
      totalQuestions,
      subjectCount: subjectSet.size,
    };
  }, [folders]);

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    setCreateError("");

    const trimmedName = createName.trim();
    const trimmedSubject = createSubject.trim();
    if (!trimmedName) {
      setCreateError("Vui lòng nhập tên thư mục kho đề.");
      return;
    }
    if (!trimmedSubject) {
      setCreateError("Vui lòng chọn 1 môn học cho thư mục kho đề.");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/question-bank/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          subject_name: trimmedSubject,
          description: createDescription.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error || "Không thể tạo thư mục kho đề.");
        return;
      }
      setCreateOpen(false);
      setCreateName("");
      setCreateSubject("");
      setCreateDescription("");
      showToast(`Đã tạo thư mục "${trimmedName}" (${trimmedSubject}).`);
      await loadFolders();
    } catch {
      setCreateError("Lỗi kết nối máy chủ.");
    } finally {
      setCreating(false);
    }
  }

  function openRenameModal(folder: QuestionBankFolderItem) {
    setRenameTarget(folder);
    setRenameName(folder.name);
    setRenameDescription(folder.description || "");
    setRenameError("");
  }

  async function handleRenameFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget) return;
    setRenameError("");

    const trimmedName = renameName.trim();
    if (!trimmedName) {
      setRenameError("Tên thư mục không được để trống.");
      return;
    }

    setRenaming(true);
    try {
      const res = await fetch(`/api/question-bank/folders/${renameTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          description: renameDescription.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRenameError(data.error || "Không thể đổi tên thư mục.");
        return;
      }
      setRenameTarget(null);
      showToast(`Đã cập nhật tên thư mục thành "${trimmedName}".`);
      await loadFolders();
    } catch {
      setRenameError("Lỗi kết nối máy chủ.");
    } finally {
      setRenaming(false);
    }
  }

  async function handleDeleteFolder(folder: QuestionBankFolderItem) {
    const qCount = Number(folder.total_questions || 0);
    const confirmed = await dialog.confirm({
      title: "Xóa thư mục kho đề?",
      message:
        qCount > 0
          ? `Thư mục "${folder.name}" (${folder.subject_name}) hiện đang chứa ${qCount} câu hỏi.\n\nKhi xác nhận xóa, thư mục và toàn bộ ${qCount} câu hỏi trong kho sẽ bị xóa vĩnh viễn. Các đề thi đã tạo trước đó không bị ảnh hưởng.`
          : `Bạn có chắc chắn muốn xóa thư mục "${folder.name}" (${folder.subject_name}) (hiện có 0 câu hỏi)?`,
      confirmText: qCount > 0 ? `Xóa thư mục & ${qCount} câu hỏi` : "Xóa thư mục",
      cancelText: "Hủy",
      variant: "danger",
    });

    if (!confirmed) return;

    try {
      const res = await fetch(`/api/question-bank/folders/${folder.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        await dialog.alert({
          title: "Không thể xóa thư mục",
          message: data.error || "Đã xảy ra lỗi khi xóa thư mục.",
          variant: "error",
        });
        return;
      }
      if (previewFolder?.id === folder.id) {
        closePreview();
      }
      showToast(
        `Đã xóa thư mục "${folder.name}" (${data.deleted_questions ?? qCount} câu hỏi).`
      );
      await loadFolders();
    } catch {
      await dialog.alert({
        title: "Lỗi kết nối",
        message: "Không thể kết nối máy chủ để xóa thư mục.",
        variant: "error",
      });
    }
  }

  return (
    <div className="space-y-5">
      {/* Superadmin Read-Only Banner */}
      {isSuperAdminView && (
        <div className="flex items-start gap-3 rounded-2xl bg-indigo-50 border border-indigo-200 px-4 py-3.5 text-sm text-indigo-900">
          <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Chế độ giám sát Kho đề (Chỉ đọc)</div>
            <p className="text-xs text-indigo-700 mt-0.5">
              Superadmin có thể lọc theo giáo viên, môn học và xem nội dung câu hỏi trong mọi thư
              mục kho đề. Các thao tác tạo, sửa hoặc xóa chỉ dành cho giáo viên sở hữu thư mục.
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <FolderOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Thư mục kho đề</div>
            <div className="text-xl font-bold text-slate-800">{summary.folderCount}</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <FileQuestion className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Tổng số câu hỏi</div>
            <div className="text-xl font-bold text-emerald-700">{summary.totalQuestions}</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Môn học có dữ liệu</div>
            <div className="text-xl font-bold text-violet-700">{summary.subjectCount}</div>
          </div>
        </div>
      </div>

      {/* Filter & Action Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tên thư mục, mô tả hoặc nội dung câu hỏi..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isSuperAdminView && (
            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              aria-label="Lọc theo giáo viên"
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="">Tất cả giáo viên</option>
              {teachers.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.name} ({t.folder_count} thư mục)
                </option>
              ))}
            </select>
          )}

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Lọc theo môn học"
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          >
            <option value="">Tất cả môn học</option>
            {DEFAULT_THPT_SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadFolders()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition cursor-pointer disabled:opacity-50"
            title="Làm mới"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Làm mới</span>
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setCreateError("");
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Tạo thư mục mới</span>
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {loadError && (
        <div className="flex items-center gap-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Folder Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-sm text-slate-400">
          Đang tải danh sách thư mục kho đề...
        </div>
      ) : folders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <FolderOpen className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800">
            {subjectFilter || debouncedQuery || teacherFilter
              ? "Không tìm thấy thư mục phù hợp"
              : isSuperAdminView
              ? "Chưa có thư mục kho đề nào trong hệ thống"
              : "Chưa có thư mục kho đề nào"}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {subjectFilter || debouncedQuery || teacherFilter
              ? "Hãy thử đổi môn học, từ khóa tìm kiếm hoặc bộ lọc giáo viên."
              : isSuperAdminView
              ? "Khi giáo viên tạo thư mục kho đề theo môn học, danh sách sẽ hiển thị tại đây để giám sát."
              : "Tạo thư mục đầu tiên gắn với 1 môn học để bắt đầu lưu trữ và phân loại câu hỏi."}
          </p>
          {!readOnly && !subjectFilter && !debouncedQuery && (
            <button
              type="button"
              onClick={() => {
                setCreateError("");
                setCreateOpen(true);
              }}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Tạo thư mục đầu tiên</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {folders.map((folder) => (
            <div
              key={folder.id}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between hover:border-blue-300 hover:shadow-sm transition"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">
                    <BookOpen className="w-3.5 h-3.5" />
                    {folder.subject_name}
                  </span>
                  <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                    {folder.total_questions} câu hỏi
                  </span>
                </div>

                {!readOnly ? (
                  <Link
                    href={`/admin/question-bank/${folder.id}`}
                    className="block font-bold text-slate-900 hover:text-blue-700 text-base leading-snug line-clamp-2 transition"
                  >
                    {folder.name}
                  </Link>
                ) : (
                  <h3 className="font-bold text-slate-900 text-base leading-snug line-clamp-2">
                    {folder.name}
                  </h3>
                )}

                {folder.description && (
                  <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">
                    {folder.description}
                  </p>
                )}

                {isSuperAdminView && folder.teacher_name && (
                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                    <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-700">{folder.teacher_name}</span>
                      {folder.teacher_email && (
                        <span className="text-slate-400 ml-1 truncate">
                          ({folder.teacher_email})
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Per-Part breakdown */}
                <div className="mt-3.5 grid grid-cols-4 gap-1.5 text-center">
                  <div className="rounded-lg bg-slate-50 border border-slate-100 py-1.5 px-1">
                    <div className="text-[10px] font-medium text-slate-400">Phần I</div>
                    <div className="text-xs font-bold text-slate-700">{folder.part1_count}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-100 py-1.5 px-1">
                    <div className="text-[10px] font-medium text-slate-400">Phần II</div>
                    <div className="text-xs font-bold text-slate-700">{folder.part2_count}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-100 py-1.5 px-1">
                    <div className="text-[10px] font-medium text-slate-400">Phần III</div>
                    <div className="text-xs font-bold text-slate-700">{folder.part3_count}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-100 py-1.5 px-1">
                    <div className="text-[10px] font-medium text-slate-400">Phần IV</div>
                    <div className="text-xs font-bold text-slate-700">{folder.part4_count}</div>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  Cập nhật {formatDateTime(folder.updated_at || folder.created_at)}
                </span>
                <div className="flex items-center gap-1.5">
                  {!readOnly ? (
                    <Link
                      href={`/admin/question-bank/${folder.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
                      title="Mở thư mục để nhập và quản lý câu hỏi"
                    >
                      <span>Mở</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openPreview(folder)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-xs font-semibold transition cursor-pointer"
                      title="Xem câu hỏi trong thư mục"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Xem</span>
                    </button>
                  )}
                  {!readOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() => openPreview(folder)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                        title="Xem nhanh câu hỏi"
                        aria-label="Xem nhanh câu hỏi"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openRenameModal(folder)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                        title="Đổi tên thư mục"
                        aria-label="Đổi tên thư mục"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFolder(folder)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                        title="Xóa thư mục"
                        aria-label="Xóa thư mục"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Folder Modal */}
      {createOpen && !readOnly && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !creating && setCreateOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <FolderPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Tạo thư mục kho đề mới</h3>
                  <p className="text-xs text-slate-500">
                    Mỗi thư mục gắn cố định với 1 môn học chuẩn.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !creating && setCreateOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateFolder} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Môn học <span className="text-red-500">*</span>
                </label>
                <select
                  value={createSubject}
                  onChange={(e) => {
                    setCreateSubject(e.target.value);
                    if (createError) setCreateError("");
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  <option value="">-- Chọn môn học --</option>
                  {DEFAULT_THPT_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tên thư mục <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={createName}
                  onChange={(e) => {
                    setCreateName(e.target.value);
                    if (createError) setCreateError("");
                  }}
                  placeholder="VD: Chương 1 - Dao động cơ"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mô tả (không bắt buộc)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  placeholder="Ghi chú phạm vi kiến thức, khối lớp hoặc học kỳ..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
                />
              </div>

              {createError && (
                <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
                >
                  {creating ? "Đang tạo..." : "Tạo thư mục"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename Folder Modal */}
      {renameTarget && !readOnly && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !renaming && setRenameTarget(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Đổi tên thư mục kho đề</h3>
                  <p className="text-xs text-slate-500">
                    Môn học: <span className="font-semibold text-blue-700">{renameTarget.subject_name}</span> (giữ nguyên)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !renaming && setRenameTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRenameFolder} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tên thư mục mới <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={renameName}
                  onChange={(e) => {
                    setRenameName(e.target.value);
                    if (renameError) setRenameError("");
                  }}
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mô tả
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={renameDescription}
                  onChange={(e) => setRenameDescription(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
                />
              </div>

              {renameError && (
                <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{renameError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={renaming}
                  onClick={() => setRenameTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={renaming}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
                >
                  {renaming ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Folder Preview Drawer */}
      {previewFolder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex justify-end"
          onClick={closePreview}
        >
          <div
            className="bg-white w-full max-w-2xl h-full shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">
                    <BookOpen className="w-3.5 h-3.5" />
                    {previewFolder.subject_name}
                  </span>
                  {readOnly && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-semibold">
                      Chỉ đọc
                    </span>
                  )}
                  <span className="text-xs text-slate-500">
                    {previewFolder.total_questions} câu hỏi
                  </span>
                </div>
                <h3 className="font-bold text-slate-900 text-lg truncate">{previewFolder.name}</h3>
                {isSuperAdminView && previewFolder.teacher_name && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Giáo viên: <span className="font-medium text-slate-700">{previewFolder.teacher_name}</span>
                    {previewFolder.teacher_email ? ` (${previewFolder.teacher_email})` : ""}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={closePreview}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Preview Filters */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={previewSearch}
                  onChange={(e) => setPreviewSearch(e.target.value)}
                  placeholder="Tìm câu hỏi trong thư mục..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div className="flex items-center gap-1">
                {(["", "I", "II", "III", "IV"] as const).map((part) => (
                  <button
                    key={part || "ALL"}
                    type="button"
                    onClick={() => setPreviewPartFilter(part)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      previewPartFilter === part
                        ? "bg-blue-600 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {part ? `Phần ${part}` : "Tất cả"}
                  </button>
                ))}
              </div>
            </div>

            {/* Questions List */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {previewLoading ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  Đang tải danh sách câu hỏi...
                </div>
              ) : previewError ? (
                <div className="flex items-center gap-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{previewError}</span>
                </div>
              ) : previewQuestions.length === 0 ? (
                <div className="py-12 text-center">
                  <FileQuestion className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-700">
                    {previewPartFilter || previewSearch.trim()
                      ? "Không có câu hỏi nào khớp bộ lọc"
                      : "Thư mục này chưa có câu hỏi nào"}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {previewPartFilter || previewSearch.trim()
                      ? "Thử chọn lại Phần khác hoặc xóa từ khóa tìm kiếm."
                      : "Tính năng nhập câu hỏi hàng loạt từ DOCX sẽ có trong bước tiếp theo."}
                  </p>
                </div>
              ) : (
                previewQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200/80 bg-white p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                          Câu {idx + 1}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          {PART_LABELS[q.part] || `Phần ${q.part}`}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {q.points} điểm
                      </span>
                    </div>

                    <div className="text-sm text-slate-800 leading-relaxed">
                      <AzotaRichText text={q.content} assets={q.assets || {}} />
                    </div>

                    {(q.option_a || q.option_b || q.option_c || q.option_d) && (
                      <div className="grid sm:grid-cols-2 gap-1.5 pt-1 text-xs text-slate-700">
                        {[
                          { label: "A", val: q.option_a },
                          { label: "B", val: q.option_b },
                          { label: "C", val: q.option_c },
                          { label: "D", val: q.option_d },
                        ]
                          .filter((o) => Boolean(o.val))
                          .map((o) => (
                            <div
                              key={o.label}
                              className="rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5"
                            >
                              <span className="font-bold text-slate-600 mr-1">{o.label}.</span>
                              <AzotaRichText text={o.val} assets={q.assets || {}} />
                            </div>
                          ))}
                      </div>
                    )}

                    {q.correct_option && (
                      <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold">Đáp án: </span>
                        {q.correct_option}
                      </div>
                    )}

                    {q.explanation && (
                      <div className="text-xs text-slate-600 bg-amber-50/60 border border-amber-100 rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold text-amber-800">Lời giải: </span>
                        <AzotaRichText text={q.explanation} assets={q.assets || {}} />
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/lib/shared/utils";
import { clearClientCache } from "@/lib/shared/client-cache";
import { getUrlSearchParams, pushUrlParams } from "@/lib/shared/url-history";
import { useDialog } from "@/components/layout/DialogProvider";
import type {
  SuperAdminClassroom,
  SuperAdminExam,
  SuperAdminAssignment,
} from "@/components/super-admin/SuperAdminResourcesPanel";

const SuperAdminResourcesPanel = dynamic(() => import("@/components/super-admin/SuperAdminResourcesPanel"), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center text-sm text-slate-400">Đang tải quản lý tài nguyên...</div>
  ),
});
const AdminClassroomsPanel = dynamic(() => import("@/components/classroom/AdminClassroomsPanel"), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center text-sm text-slate-400">Đang tải danh sách lớp học...</div>
  ),
});
const SuperAdminAuditLogsPanel = dynamic(() => import("@/components/super-admin/SuperAdminAuditLogsPanel"), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center text-sm text-slate-400">Đang tải nhật ký hệ thống...</div>
  ),
});
const SuperAdminExamArchivesPanel = dynamic(
  () => import("@/components/super-admin/SuperAdminExamArchivesPanel"),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center text-sm text-slate-400">Đang tải kho đề mã hóa...</div>
    ),
  }
);
const QuestionBankManager = dynamic(
  () => import("@/components/exam/QuestionBankManager"),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center text-sm text-slate-400">Đang tải kho đề giáo viên...</div>
    ),
  }
);
import {
  ALL_TEACHER_PERMISSIONS,
  EMPTY_TEACHER_PERMISSIONS,
  TEACHER_PERMISSION_LIST,
  countEnabledTeacherPermissions,
  type TeacherPermissionKey,
  type TeacherPermissions,
} from "@/lib/auth/teacher-permissions";
import {
  ShieldCheck,
  UserPlus,
  Trash2,
  LogOut,
  GraduationCap,
  BookOpen,
  Users,
  CheckCircle2,
  UserCog,
  KeyRound,
  X,
  Eye,
  EyeOff,
  AlertCircle,
  SlidersHorizontal,
  Check,
  Copy,
  FileText,
  ClipboardList,
  Pencil,
  Activity,
  Lock,
  FolderKanban,
} from "lucide-react";

interface UserRecord {
  id: number;
  name: string;
  email: string;
  role: "superadmin" | "admin" | "teacher" | "student";
  permissions?: TeacherPermissions;
  visible_password?: string | null;
  created_at: string;
}

function togglePermissionWithDeps(
  prev: TeacherPermissions,
  key: TeacherPermissionKey
): TeacherPermissions {
  const nextVal = !prev[key];
  const next: TeacherPermissions = { ...prev, [key]: nextVal };
  if (key === "classroom_games" && nextVal) {
    next.classes = true;
  }
  if (key === "classes" && !nextVal) {
    next.classroom_games = false;
  }
  return next;
}

function PermissionGrid({
  value,
  onChange,
  disabled = false,
}: {
  value: TeacherPermissions;
  onChange: (next: TeacherPermissions) => void;
  disabled?: boolean;
}) {
  const enabledCount = countEnabledTeacherPermissions(value);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Cấp quyền chức năng cho giáo viên
          </span>
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
              enabledCount > 0
                ? "bg-blue-50 text-blue-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            Đã chọn {enabledCount}/{TEACHER_PERMISSION_LIST.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...ALL_TEACHER_PERMISSIONS })}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 disabled:opacity-50 cursor-pointer"
          >
            Chọn tất cả
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ ...EMPTY_TEACHER_PERMISSIONS })}
            className="text-xs font-semibold text-slate-500 hover:text-slate-700 disabled:opacity-50 cursor-pointer"
          >
            Bỏ chọn tất cả
          </button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {TEACHER_PERMISSION_LIST.map((item) => {
          const checked = Boolean(value[item.key]);
          return (
            <button
              key={item.key}
              type="button"
              disabled={disabled}
              onClick={() => onChange(togglePermissionWithDeps(value, item.key))}
              className={`text-left p-3 rounded-xl border transition cursor-pointer flex items-start gap-2.5 disabled:opacity-60 ${
                checked
                  ? "bg-blue-50/70 border-blue-400 shadow-xs"
                  : "bg-slate-50/60 border-slate-200 hover:border-slate-300 hover:bg-white"
              }`}
            >
              <span
                className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition ${
                  checked
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "bg-white border-slate-300"
                }`}
              >
                {checked && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  {item.group}
                </div>
                <div
                  className={`text-xs font-bold leading-snug mt-0.5 ${
                    checked ? "text-blue-900" : "text-slate-800"
                  }`}
                >
                  {item.label}
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed mt-1">
                  {item.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function AdminUsersPage() {
  const dialog = useDialog();
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<UserRecord | null>(null);
  const [mainTab, setMainTabState] = useState<
    "users" | "classrooms" | "exams" | "assignments" | "question_bank" | "audit_logs" | "exam_archives"
  >("users");

  const setMainTab = useCallback(
    (
      next:
        | "users"
        | "classrooms"
        | "exams"
        | "assignments"
        | "question_bank"
        | "audit_logs"
        | "exam_archives"
    ) => {
      setMainTabState(next);
      pushUrlParams({
        tab: next === "users" ? null : next,
        classId: null,
        classTab: null,
        examId: null,
        statsClassId: null,
      });
    },
    []
  );

  useEffect(() => {
    const syncTabFromUrl = () => {
      const tabParam = getUrlSearchParams().get("tab");
      if (
        tabParam === "users" ||
        tabParam === "classrooms" ||
        tabParam === "exams" ||
        tabParam === "assignments" ||
        tabParam === "question_bank" ||
        tabParam === "audit_logs" ||
        tabParam === "exam_archives"
      ) {
        setMainTabState(tabParam);
      } else {
        setMainTabState("users");
      }
    };
    syncTabFromUrl();
    window.addEventListener("popstate", syncTabFromUrl);
    return () => window.removeEventListener("popstate", syncTabFromUrl);
  }, []);
  const [auditLogCount, setAuditLogCount] = useState<number | null>(null);
  const [examArchiveCount, setExamArchiveCount] = useState<number | null>(null);
  const [questionBankCount, setQuestionBankCount] = useState<number | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [allClassrooms, setAllClassrooms] = useState<SuperAdminClassroom[]>([]);
  const [classroomCount, setClassroomCount] = useState<number>(0);
  const [allExams, setAllExams] = useState<SuperAdminExam[]>([]);
  const [allAssignments, setAllAssignments] = useState<SuperAdminAssignment[]>([]);
  const [loadingResources, setLoadingResources] = useState(false);
  const [filter, setFilter] = useState<"all" | "teacher" | "student" | "admin" | "superadmin">("all");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<"admin" | "teacher" | "student">("teacher");
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [revealAllPasswords, setRevealAllPasswords] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [createPerms, setCreatePerms] = useState<TeacherPermissions>({
    ...EMPTY_TEACHER_PERMISSIONS,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Reset password modal state
  const [pwTarget, setPwTarget] = useState<UserRecord | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState("");

  // Rename user modal state
  const [renameTarget, setRenameTarget] = useState<UserRecord | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [savingRename, setSavingRename] = useState(false);
  const [renameError, setRenameError] = useState("");

  // Edit teacher permissions modal state
  const [permTarget, setPermTarget] = useState<UserRecord | null>(null);
  const [editingPerms, setEditingPerms] = useState<TeacherPermissions>({
    ...EMPTY_TEACHER_PERMISSIONS,
  });
  const [savingPerms, setSavingPerms] = useState(false);
  const [permError, setPermError] = useState("");

  const [toastMsg, setToastMsg] = useState("");

  const loadUsers = useCallback(async () => {
    const res = await fetch("/api/admin/users");
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users || []);
    }
  }, []);

  const loadResources = useCallback(async () => {
    setLoadingResources(true);
    try {
      const res = await fetch("/api/admin/resources");
      if (res.ok) {
        const data = await res.json();
        setAllClassrooms(data.classrooms || []);
        setAllExams(data.exams || []);
        setAllAssignments(data.assignments || []);
      }
    } finally {
      setLoadingResources(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/auth/me").then((r) => r.json()),
      fetch("/api/admin/users").then(async (r) => (r.ok ? r.json() : null)),
    ])
      .then(([d, usersData]) => {
        if (!active) return;
        if (!d?.user) {
          router.replace("/login");
        } else if (d.user.role !== "admin" && d.user.role !== "superadmin") {
          router.replace(d.user.role === "teacher" ? "/admin/dashboard-welcome" : "/student");
        } else {
          setCurrentUser(d.user);
          if (usersData) {
            setUsers(usersData.users || []);
          } else {
            loadUsers();
          }
          if (d.user.role === "superadmin") {
            loadResources();
          }
        }
      })
      .catch(() => {
        if (active) router.replace("/login");
      });
    return () => {
      active = false;
    };
  }, [router, loadUsers, loadResources]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (password !== confirmPassword) {
      setError("Mật khẩu xác nhận không khớp. Vui lòng nhập lại.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { name, email, password, role };
      if (role === "teacher") {
        payload.permissions = createPerms;
      }
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể tạo tài khoản.");
      } else {
        const permCount =
          role === "teacher" ? countEnabledTeacherPermissions(createPerms) : 0;
        setSuccess(
          role === "teacher"
            ? `Đã tạo tài khoản Giáo viên (${data.user.email}) với ${permCount}/${TEACHER_PERMISSION_LIST.length} quyền chức năng!`
            : role === "admin"
              ? `Đã tạo tài khoản Admin (${data.user.email}) thành công!`
              : `Đã tạo tài khoản Học sinh (${data.user.email}) thành công!`
        );
        setName("");
        setEmail("");
        setPassword("");
        setConfirmPassword("");
        setCreatePerms({ ...EMPTY_TEACHER_PERMISSIONS });
        loadUsers();
      }
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteUser(u: UserRecord) {
    const ok = await dialog.confirm({
      title: "Xóa tài khoản",
      message: `Bạn có chắc muốn xóa tài khoản "${u.name}" (${u.email})?`,
      confirmText: "Xóa tài khoản",
      variant: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/admin/users?id=${u.id}`, { method: "DELETE" });
    if (res.ok) {
      loadUsers();
    }
  }

  function openResetPassword(u: UserRecord) {
    setPwTarget(u);
    setNewPassword("");
    setShowNewPw(false);
    setPwError("");
  }

  function openEditPermissions(u: UserRecord) {
    setPermTarget(u);
    setEditingPerms({
      ...EMPTY_TEACHER_PERMISSIONS,
      ...(u.permissions || {}),
    });
    setPermError("");
  }

  async function handleSavePermissions(e: React.FormEvent) {
    e.preventDefault();
    if (!permTarget) return;
    setPermError("");
    setSavingPerms(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: permTarget.id,
          permissions: editingPerms,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPermError(data.error || "Không thể cập nhật quyền chức năng.");
      } else {
        setPermTarget(null);
        setToastMsg(data.message || "Đã cập nhật quyền chức năng.");
        setTimeout(() => setToastMsg(""), 4000);
        loadUsers();
      }
    } catch {
      setPermError("Lỗi kết nối máy chủ.");
    } finally {
      setSavingPerms(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!pwTarget) return;
    setPwError("");

    if (newPassword.length < 6) {
      setPwError("Mật khẩu mới phải có tối thiểu 6 ký tự.");
      return;
    }

    setSavingPw(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: pwTarget.id,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwError(data.error || "Không thể cập nhật mật khẩu.");
      } else {
        setPwTarget(null);
        setNewPassword("");
        setToastMsg(data.message || "Đã cập nhật mật khẩu thành công.");
        setTimeout(() => setToastMsg(""), 4000);
        loadUsers();
      }
    } catch {
      setPwError("Lỗi kết nối máy chủ.");
    } finally {
      setSavingPw(false);
    }
  }

  function openRenameUser(u: UserRecord) {
    setRenameTarget(u);
    setRenameValue(u.name);
    setRenameError("");
  }

  async function handleRenameUser(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget) return;
    setRenameError("");
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError("Họ và tên không được để trống.");
      return;
    }
    setSavingRename(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: renameTarget.id, name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRenameError(data.error || "Không thể đổi tên tài khoản.");
      } else {
        setRenameTarget(null);
        setRenameValue("");
        setToastMsg(data.message || `Đã đổi tên tài khoản thành "${trimmed}".`);
        setTimeout(() => setToastMsg(""), 4000);
        loadUsers();
      }
    } catch {
      setRenameError("Lỗi kết nối máy chủ.");
    } finally {
      setSavingRename(false);
    }
  }

  async function handleLogout() {
    clearClientCache();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const filtered = filter === "all" ? users : users.filter((u) => u.role === filter);
  const teacherCount = users.filter((u) => u.role === "teacher").length;
  const studentCount = users.filter((u) => u.role === "student").length;

  return (
    <div className="min-h-screen bg-[#f4f6fa]">
      {/* Top Navbar */}
      <header className="bg-[#172554] text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/school-logo.png"
              alt="Logo Trường THCS và THPT Tân Phước"
              className="w-9 h-9 object-contain drop-shadow-sm shrink-0"
            />
            <div>
              <div className="font-bold text-base leading-none">TPEdu</div>
              <div className="text-[11px] text-blue-200 mt-0.5">
                {currentUser?.role === "superadmin"
                  ? "Quản trị tối cao (Super Admin)"
                  : "Quản trị hệ thống (Admin)"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/profile"
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 transition"
              title="Chỉnh sửa thông tin"
            >
              <div className="text-right hidden sm:block">
                <div className="text-sm font-semibold leading-tight">{currentUser?.name}</div>
                <div className="text-[11px] text-blue-200">{currentUser?.email}</div>
              </div>
              <span className="p-1.5 rounded-lg bg-white/10">
                <UserCog className="w-4 h-4" />
              </span>
            </Link>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {toastMsg && (
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Admin & Superadmin Main Navigation Tabs */}
        {(currentUser?.role === "superadmin" || currentUser?.role === "admin") && (
          <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs">
            {[
              { id: "users" as const, label: "Tài khoản", count: users.length, icon: Users },
              {
                id: "classrooms" as const,
                label: "Lớp học",
                count: classroomCount || allClassrooms.length,
                icon: BookOpen,
              },
              ...(currentUser?.role === "superadmin"
                ? [
                    { id: "exams" as const, label: "Đề thi", count: allExams.length, icon: FileText },
                    {
                      id: "assignments" as const,
                      label: "Bài tập",
                      count: allAssignments.length,
                      icon: ClipboardList,
                    },
                    {
                      id: "question_bank" as const,
                      label: "Kho đề",
                      count: questionBankCount,
                      icon: FolderKanban,
                    },
                    {
                      id: "audit_logs" as const,
                      label: "Nhật ký hoạt động",
                      count: auditLogCount,
                      icon: Activity,
                    },
                    {
                      id: "exam_archives" as const,
                      label: "Kho đề trộn",
                      count: examArchiveCount,
                      icon: Lock,
                    },
                  ]
                : []),
            ].map((item) => {
              const Icon = item.icon;
              const active = mainTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMainTab(item.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                    active
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.count !== null && (
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                        active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {mainTab === "classrooms" &&
        (currentUser?.role === "superadmin" || currentUser?.role === "admin") ? (
          <AdminClassroomsPanel onCountChange={setClassroomCount} />
        ) : mainTab === "question_bank" && currentUser?.role === "superadmin" ? (
          <QuestionBankManager isSuperAdminView onCountChange={setQuestionBankCount} />
        ) : mainTab === "exam_archives" && currentUser?.role === "superadmin" ? (
          <SuperAdminExamArchivesPanel
            onCountChange={setExamArchiveCount}
            onToast={(msg) => {
              setToastMsg(msg);
              setTimeout(() => setToastMsg(""), 4000);
            }}
          />
        ) : mainTab === "audit_logs" && currentUser?.role === "superadmin" ? (
          <SuperAdminAuditLogsPanel
            onCountChange={setAuditLogCount}
            onToast={(msg) => {
              setToastMsg(msg);
              setTimeout(() => setToastMsg(""), 4000);
            }}
          />
        ) : (mainTab === "exams" || mainTab === "assignments") &&
          currentUser?.role === "superadmin" ? (
          <SuperAdminResourcesPanel
            activeTab={mainTab}
            classrooms={allClassrooms}
            exams={allExams}
            assignments={allAssignments}
            loading={loadingResources}
            onRefresh={loadResources}
            onToast={(msg) => {
              setToastMsg(msg);
              setTimeout(() => setToastMsg(""), 4000);
            }}
          />
        ) : (
          <>
        {/* Summary Stats */}
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Tổng tài khoản</div>
              <div className="text-xl font-bold text-slate-800">{users.length}</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Giáo viên</div>
              <div className="text-xl font-bold text-blue-700">{teacherCount}</div>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Học sinh</div>
              <div className="text-xl font-bold text-emerald-700">{studentCount}</div>
            </div>
          </div>
        </div>

        {/* Create User Form */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6">
          <h2 className="font-bold text-slate-800 text-base flex items-center gap-2 mb-4">
            <UserPlus className="w-5 h-5 text-blue-600" />
            <span>Thêm tài khoản Giáo viên hoặc Học sinh</span>
          </h2>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}
          {success && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleCreateUser} className="space-y-5">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <select
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value as "admin" | "teacher" | "student";
                  setRole(nextRole);
                  if (nextRole === "teacher") {
                    setCreatePerms({ ...EMPTY_TEACHER_PERMISSIONS });
                  }
                }}
                className="px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm font-semibold bg-slate-50 text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
              >
                <option value="teacher">Vai trò: Giáo viên</option>
                <option value="student">Vai trò: Học sinh</option>
                {currentUser?.role === "superadmin" && (
                  <option value="admin">Vai trò: Admin</option>
                )}
              </select>

              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Họ và tên *"
                className="px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />

              <input
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Tên đăng nhập *"
                className="px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />

              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mật khẩu (≥ 6 ký tự) *"
                className="px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />

              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Xác nhận mật khẩu *"
                className={`px-3.5 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 ${
                  confirmPassword && confirmPassword !== password
                    ? "border-red-300 bg-red-50/40 focus:ring-red-500"
                    : "border-slate-200 focus:ring-blue-500"
                }`}
              />

              <button
                type="submit"
                disabled={saving}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl py-2.5 px-4 shadow-sm transition cursor-pointer"
              >
                {saving ? "Đang tạo..." : "+ Tạo tài khoản"}
              </button>
            </div>

            {role === "teacher" && (
              <div className="pt-4 border-t border-slate-100">
                <PermissionGrid
                  value={createPerms}
                  onChange={setCreatePerms}
                  disabled={saving}
                />
                <p className="text-[11px] text-slate-400 mt-2">
                  Mặc định tất cả chức năng đang tắt. Click chọn các chức năng bạn muốn cấp quyền cho giáo viên này.
                </p>
              </div>
            )}
          </form>
        </div>

        {/* Users List */}
        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="font-bold text-slate-800">Danh sách tài khoản ({filtered.length})</h3>
              {currentUser?.role === "superadmin" && (
                <button
                  type="button"
                  onClick={() => setRevealAllPasswords((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition cursor-pointer"
                >
                  {revealAllPasswords ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ẩn tất cả mật khẩu</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Hiện tất cả mật khẩu</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              {(
                [
                  { id: "all", label: "Tất cả" },
                  { id: "teacher", label: "Giáo viên" },
                  { id: "student", label: "Học sinh" },
                  { id: "admin", label: "Admin" },
                  ...(currentUser?.role === "superadmin"
                    ? [{ id: "superadmin" as const, label: "Super Admin" }]
                    : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    filter === tab.id
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="px-5 py-3">ID</th>
                  <th className="px-5 py-3">Họ và tên</th>
                  <th className="px-5 py-3">Tên đăng nhập</th>
                  {currentUser?.role === "superadmin" && (
                    <th className="px-5 py-3">Mật khẩu</th>
                  )}
                  <th className="px-5 py-3">Vai trò</th>
                  <th className="px-5 py-3">Quyền chức năng</th>
                  <th className="px-5 py-3">Ngày tạo</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((u) => {
                  const isSuperAdmin = currentUser?.role === "superadmin";
                  const enabledPerms =
                    u.role === "teacher" && u.permissions
                      ? TEACHER_PERMISSION_LIST.filter((p) => u.permissions?.[p.key])
                      : [];
                  const isPwRevealed = revealAllPasswords || Boolean(revealedIds[u.id]);
                  const canEditTarget =
                    u.role === "teacher" ||
                    u.role === "student" ||
                    (isSuperAdmin && u.role === "admin");
                  const canResetPwTarget =
                    canEditTarget || (isSuperAdmin && u.id === currentUser?.id);

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 text-slate-400 font-mono text-xs">#{u.id}</td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{u.name}</td>
                      <td className="px-5 py-3 text-slate-600 font-mono text-xs">{u.email}</td>
                      {isSuperAdmin && (
                        <td className="px-5 py-3">
                          {u.visible_password ? (
                            <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                              <span className="font-mono text-xs text-slate-800 select-all">
                                {isPwRevealed ? u.visible_password : "••••••••"}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedIds((prev) => ({ ...prev, [u.id]: !prev[u.id] }))
                                }
                                className="p-0.5 text-slate-400 hover:text-blue-600 cursor-pointer"
                                title={isPwRevealed ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                              >
                                {isPwRevealed ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(u.visible_password || "");
                                  setCopiedId(u.id);
                                  setTimeout(() => setCopiedId(null), 1500);
                                }}
                                className="p-0.5 text-slate-400 hover:text-emerald-600 cursor-pointer"
                                title="Sao chép mật khẩu"
                              >
                                {copiedId === u.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Chưa lưu</span>
                          )}
                        </td>
                      )}
                      <td className="px-5 py-3">
                        {u.role === "superadmin" ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            Super Admin
                          </span>
                        ) : u.role === "admin" ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-bold bg-teal-50 text-teal-700">
                            Admin
                          </span>
                        ) : u.role === "teacher" ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-bold bg-blue-50 text-blue-700">
                            Giáo viên
                          </span>
                        ) : (
                          <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-bold bg-emerald-50 text-emerald-700">
                            Học sinh
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        {u.role === "teacher" ? (
                          enabledPerms.length > 0 ? (
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {enabledPerms.map((p) => (
                                <span
                                  key={p.key}
                                  className="inline-block px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 text-blue-700"
                                >
                                  {p.shortLabel}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700">
                              Chưa cấp quyền
                            </span>
                          )
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {formatDateTime(u.created_at)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {canResetPwTarget ? (
                          <div className="inline-flex items-center gap-1">
                            {u.role === "teacher" && (
                              <button
                                onClick={() => openEditPermissions(u)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                                title="Phân quyền chức năng"
                              >
                                <SlidersHorizontal className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={() => openRenameUser(u)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                              title="Đổi họ và tên"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => openResetPassword(u)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                              title="Cập nhật mật khẩu"
                            >
                              <KeyRound className="w-4 h-4" />
                            </button>
                            {canEditTarget && u.id !== currentUser?.id && (
                              <button
                                onClick={() => handleDeleteUser(u)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                                title="Xóa tài khoản"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
          </>
        )}
      </main>

      {/* Edit Teacher Permissions Modal */}
      {permTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !savingPerms && setPermTarget(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Phân quyền chức năng giáo viên
                  </h3>
                  <p className="text-xs text-slate-500">
                    {permTarget.name} ({permTarget.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !savingPerms && setPermTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePermissions} className="space-y-4">
              <PermissionGrid
                value={editingPerms}
                onChange={setEditingPerms}
                disabled={savingPerms}
              />

              {permError && (
                <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{permError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingPerms}
                  onClick={() => setPermTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingPerms}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
                >
                  {savingPerms ? "Đang lưu..." : "Lưu phân quyền"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename User Modal */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !savingRename && setRenameTarget(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Đổi họ và tên tài khoản</h3>
                  <p className="text-xs text-slate-500">
                    {renameTarget.name} ({renameTarget.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !savingRename && setRenameTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRenameUser} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Họ và tên mới *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  placeholder="Nhập họ và tên mới"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {renameTarget.role === "student" && (
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Tên mới sẽ tự động đồng bộ sang danh sách tất cả các lớp học sinh đang tham gia.
                  </p>
                )}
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
                  disabled={savingRename}
                  onClick={() => setRenameTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingRename || !renameValue.trim() || renameValue.trim() === renameTarget.name}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
                >
                  {savingRename ? "Đang lưu..." : "Lưu tên mới"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {pwTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => !savingPw && setPwTarget(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Cập nhật mật khẩu {pwTarget.role === "teacher" ? "giáo viên" : "học sinh"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {pwTarget.name} ({pwTarget.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !savingPw && setPwTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-user-new-password"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Mật khẩu mới
                </label>
                <div className="relative">
                  <input
                    id="admin-user-new-password"
                    type={showNewPw ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (pwError) setPwError("");
                    }}
                    placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)"
                    minLength={6}
                    required
                    autoFocus
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showNewPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewPassword("123456");
                    setShowNewPw(true);
                    if (pwError) setPwError("");
                  }}
                  className="mt-2 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Đặt nhanh mật khẩu mặc định (123456)
                </button>
              </div>

              {pwError && (
                <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{pwError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingPw}
                  onClick={() => setPwTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-medium transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingPw || newPassword.length < 6}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition cursor-pointer"
                >
                  {savingPw ? "Đang lưu..." : "Cập nhật mật khẩu"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

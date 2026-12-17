"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { clearClientCache, getCached, setCached } from "@/lib/shared/client-cache";
import {
  EMPTY_TEACHER_PERMISSIONS,
  hasAnyPaperExamPermission,
  type TeacherPermissionKey,
  type TeacherPermissions,
} from "@/lib/auth/teacher-permissions";
import {
  LayoutDashboard,
  ClipboardList,
  FileText,
  FolderKanban,
  ScanLine,
  Users,
  LogOut,
  Menu,
  X,
  ShieldAlert,
  ArrowLeft,
} from "lucide-react";

export interface TeacherUserInfo {
  id: number;
  name: string;
  email: string;
  role: "superadmin" | "admin" | "teacher" | "student";
  permissions: TeacherPermissions;
}

const TeacherContext = createContext<{
  user: TeacherUserInfo | null;
  permissions: TeacherPermissions;
  loaded: boolean;
}>({
  user: null,
  permissions: EMPTY_TEACHER_PERMISSIONS,
  loaded: false,
});

export function useTeacherAuth() {
  return useContext(TeacherContext);
}

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  matchPrefixes: string[];
  requiredPermission?: TeacherPermissionKey | "paper_exams";
}

const navItems: NavItem[] = [
  {
    label: "Màn hình chính",
    href: "/admin/dashboard-welcome",
    icon: LayoutDashboard,
    matchPrefixes: ["/admin/dashboard-welcome"],
  },
  {
    label: "Quản lý lớp",
    href: "/admin/classes",
    icon: Users,
    matchPrefixes: ["/admin/classes", "/admin/statistics"],
    requiredPermission: "classes",
  },
  {
    label: "Đề thi",
    href: "/admin/exams",
    icon: FileText,
    matchPrefixes: ["/admin/exams"],
    requiredPermission: "exams",
  },
  {
    label: "Kho đề",
    href: "/admin/question-bank",
    icon: FolderKanban,
    matchPrefixes: ["/admin/question-bank"],
    requiredPermission: "exams",
  },
  {
    label: "Bài tập",
    href: "/admin/assignments",
    icon: ClipboardList,
    matchPrefixes: ["/admin/assignments"],
    requiredPermission: "assignments",
  },
  {
    label: "Thi giấy & OMR",
    href: "/admin/paper-exams",
    icon: ScanLine,
    matchPrefixes: ["/admin/paper-exams", "/admin/exam-mixer", "/admin/omr-grader"],
    requiredPermission: "paper_exams",
  },
];

function isItemAllowed(item: NavItem, permissions: TeacherPermissions): boolean {
  if (!item.requiredPermission) return true;
  if (item.requiredPermission === "paper_exams") {
    return hasAnyPaperExamPermission(permissions);
  }
  return Boolean(permissions[item.requiredPermission]);
}

function isRouteAllowed(pathname: string, permissions: TeacherPermissions): boolean {
  if (pathname === "/admin/dashboard-welcome" || pathname === "/profile") {
    return true;
  }
  if (pathname.startsWith("/admin/classes") || pathname.startsWith("/admin/statistics")) {
    return Boolean(permissions.classes);
  }
  if (pathname.startsWith("/admin/exams") || pathname.startsWith("/admin/question-bank")) {
    return Boolean(permissions.exams);
  }
  if (pathname.startsWith("/admin/assignments")) {
    return Boolean(permissions.assignments);
  }
  if (pathname.startsWith("/admin/exam-mixer")) {
    return Boolean(permissions.exam_mixer);
  }
  if (pathname.startsWith("/admin/omr-grader")) {
    return Boolean(permissions.omr_grader);
  }
  if (pathname.startsWith("/admin/paper-exams")) {
    return hasAnyPaperExamPermission(permissions);
  }
  return true;
}

const ADMIN_USER_CACHE_KEY = "__admin_shell_user__";
const ADMIN_USER_CACHE_TTL_MS = 5 * 60_000;

export default function AdminShell({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const initialCachedUser = getCached<TeacherUserInfo>(
    ADMIN_USER_CACHE_KEY,
    ADMIN_USER_CACHE_TTL_MS
  );
  const [user, setUser] = useState<TeacherUserInfo | null>(initialCachedUser);
  const [loaded, setLoaded] = useState<boolean>(Boolean(initialCachedUser));
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const loadMe = () => {
      fetch("/api/auth/me")
        .then((r) => r.json())
        .then((data) => {
          if (!data.user) {
            clearClientCache();
            setUser(null);
            setLoaded(true);
            router.replace("/login");
          } else if (data.user.role === "admin" || data.user.role === "superadmin") {
            clearClientCache();
            setUser(null);
            setLoaded(true);
            router.replace("/admin/users");
          } else if (data.user.role !== "teacher") {
            clearClientCache();
            setUser(null);
            setLoaded(true);
            router.replace("/student");
          } else {
            const teacherUser: TeacherUserInfo = {
              ...data.user,
              permissions: data.user.permissions || EMPTY_TEACHER_PERMISSIONS,
            };
            const prevCached = getCached<TeacherUserInfo>(
              ADMIN_USER_CACHE_KEY,
              ADMIN_USER_CACHE_TTL_MS
            );
            if (prevCached && prevCached.id !== teacherUser.id) {
              clearClientCache();
            }
            setCached(ADMIN_USER_CACHE_KEY, teacherUser);
            setUser(teacherUser);
            setLoaded(true);
          }
        })
        .catch(() => {
          clearClientCache();
          setUser(null);
          setLoaded(true);
          router.replace("/login");
        });
    };

    const freshCached = getCached<TeacherUserInfo>(ADMIN_USER_CACHE_KEY, 60_000);
    if (!freshCached) {
      loadMe();
    }
    window.addEventListener("user-profile-updated", loadMe);
    return () => window.removeEventListener("user-profile-updated", loadMe);
  }, [router]);

  async function handleLogout() {
    clearClientCache();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const permissions = user?.permissions || EMPTY_TEACHER_PERMISSIONS;
  const visibleNavItems = user
    ? navItems.filter((item) => isItemAllowed(item, permissions))
    : navItems.filter((item) => !item.requiredPermission);

  const routeAllowed = !loaded || !user ? true : isRouteAllowed(pathname, permissions);

  return (
    <TeacherContext.Provider value={{ user, permissions, loaded }}>
      <div className="min-h-screen flex bg-[#f4f6fa]">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex md:flex-col w-64 h-screen sticky top-0 bg-[#172554] text-white shrink-0 shadow-xl">
          <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10">
            <img
              src="/school-logo.png"
              alt="Logo Trường THCS và THPT Tân Phước"
              className="w-9 h-9 object-contain drop-shadow-sm shrink-0"
            />
            <div>
              <div className="font-bold text-lg tracking-tight leading-none">TPEdu</div>
              <div className="text-[11px] text-blue-300 mt-0.5">Tân Phước · Giáo viên</div>
            </div>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = item.matchPrefixes.some((prefix) =>
                prefix === "/admin/dashboard-welcome"
                  ? pathname === prefix
                  : pathname === prefix || pathname.startsWith(`${prefix}/`)
              );
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                    active
                      ? "bg-blue-600 text-white shadow-md shadow-blue-900/40"
                      : "text-blue-100/80 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/10">
            <Link
              href="/profile"
              className={`block rounded-xl p-3 mb-3 transition ${
                pathname === "/profile"
                  ? "bg-blue-600/80 ring-1 ring-blue-400/50"
                  : "bg-white/10 hover:bg-white/15"
              }`}
              title="Chỉnh sửa thông tin cá nhân"
            >
              <div className="text-xs text-blue-200 flex items-center justify-between">
                <span>Tài khoản giáo viên</span>
                <span className="text-[10px] text-blue-300 underline">Hồ sơ</span>
              </div>
              <div className="text-sm font-semibold truncate mt-0.5">
                {user ? user.name : "Đang tải..."}
              </div>
              <div className="text-[11px] text-blue-300 truncate">{user?.email}</div>
            </Link>
            <button
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-white/10 hover:bg-red-500/20 hover:text-red-200 text-blue-100 text-xs font-medium transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div className="w-64 bg-[#172554] text-white flex flex-col h-full shadow-2xl">
              <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/school-logo.png"
                    alt="Logo Trường THCS và THPT Tân Phước"
                    className="w-8 h-8 object-contain drop-shadow-sm shrink-0"
                  />
                  <span className="font-bold text-lg">TPEdu</span>
                </div>
                <button onClick={() => setMobileOpen(false)} className="p-1 text-blue-200">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1">
                {visibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = item.matchPrefixes.some((prefix) =>
                    prefix === "/admin/dashboard-welcome"
                      ? pathname === prefix
                      : pathname === prefix || pathname.startsWith(`${prefix}/`)
                  );
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        active ? "bg-blue-600 text-white" : "text-blue-100/80 hover:bg-white/10"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-white/10 space-y-2">
                <Link
                  href="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-xl bg-white/10 hover:bg-white/15 p-3 transition"
                >
                  <div className="text-xs text-blue-200">Thông tin cá nhân</div>
                  <div className="text-sm font-semibold truncate mt-0.5">
                    {user ? user.name : "Đang tải..."}
                  </div>
                </Link>
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-white/10 text-sm"
                >
                  <LogOut className="w-4 h-4" />
                  Đăng xuất
                </button>
              </div>
            </div>
            <div className="flex-1 bg-black/40" onClick={() => setMobileOpen(false)} />
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-16 bg-white border-b border-slate-200/80 px-4 md:px-8 flex items-center justify-between sticky top-0 z-30">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileOpen(true)}
                className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-lg font-bold text-slate-800 truncate">
                {title || "Màn hình chính"}
              </h1>
            </div>

            <Link
              href="/profile"
              className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-slate-100 transition"
              title="Chỉnh sửa thông tin"
            >
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                {user?.name?.charAt(0)?.toUpperCase() || "G"}
              </div>
              <span className="hidden lg:inline text-sm font-medium text-slate-700">
                {user?.name}
              </span>
            </Link>
          </header>

          <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
            {routeAllowed ? (
              children
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-8 sm:p-12 text-center max-w-lg mx-auto mt-8">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-800">
                  Chưa được cấp quyền truy cập
                </h2>
                <p className="text-sm text-slate-500 mt-2">
                  Tài khoản giáo viên của bạn hiện chưa được cấp quyền sử dụng chức năng này.
                  Vui lòng liên hệ Quản trị viên để được mở quyền.
                </p>
                <Link
                  href="/admin/dashboard-welcome"
                  className="inline-flex items-center gap-2 mt-5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Về Màn hình chính</span>
                </Link>
              </div>
            )}
          </main>
        </div>
      </div>
    </TeacherContext.Provider>
  );
}

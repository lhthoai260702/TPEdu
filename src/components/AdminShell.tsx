"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clearClientCache } from "@/lib/client-cache";
import {
  LayoutDashboard,
  ClipboardList,
  FileText,
  ScanLine,
  Users,
  LogOut,
  GraduationCap,
  Menu,
  X,
} from "lucide-react";

interface UserInfo {
  id: number;
  name: string;
  email: string;
  role: "admin" | "teacher" | "student";
}

const navItems = [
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
  },
  {
    label: "Đề thi",
    href: "/admin/exams",
    icon: FileText,
    matchPrefixes: ["/admin/exams"],
  },
  {
    label: "Bài tập",
    href: "/admin/assignments",
    icon: ClipboardList,
    matchPrefixes: ["/admin/assignments"],
  },
  {
    label: "Thi giấy & OMR",
    href: "/admin/paper-exams",
    icon: ScanLine,
    matchPrefixes: ["/admin/paper-exams", "/admin/exam-mixer", "/admin/omr-grader"],
  },
];

let cachedAdminUser: UserInfo | null = null;

export default function AdminShell({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(cachedAdminUser);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const loadMe = (force = false) => {
      if (!force && cachedAdminUser) {
        setUser(cachedAdminUser);
        return;
      }
      fetch("/api/auth/me")
        .then((r) => r.json())
        .then((data) => {
          if (!data.user) {
            cachedAdminUser = null;
            router.replace("/login");
          } else if (data.user.role === "admin") {
            cachedAdminUser = null;
            router.replace("/admin/users");
          } else if (data.user.role !== "teacher") {
            cachedAdminUser = null;
            router.replace("/student");
          } else {
            cachedAdminUser = data.user;
            setUser(data.user);
          }
        })
        .catch(() => {
          cachedAdminUser = null;
          router.replace("/login");
        });
    };

    const handleProfileUpdated = () => loadMe(true);
    loadMe(false);
    window.addEventListener("user-profile-updated", handleProfileUpdated);
    return () => window.removeEventListener("user-profile-updated", handleProfileUpdated);
  }, [router]);

  async function handleLogout() {
    cachedAdminUser = null;
    clearClientCache();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex bg-[#f4f6fa]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col w-64 h-screen sticky top-0 bg-[#172554] text-white shrink-0 shadow-xl">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10">
          <div className="w-9 h-9 rounded-lg bg-blue-500 flex items-center justify-center shadow">
            <GraduationCap className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-bold text-lg tracking-tight leading-none">TPEdu</div>
            <div className="text-[11px] text-blue-300 mt-0.5">Tân Phước · Giáo viên</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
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
                <GraduationCap className="w-6 h-6 text-blue-400" />
                <span className="font-bold text-lg">TPEdu</span>
              </div>
              <button onClick={() => setMobileOpen(false)} className="p-1 text-blue-200">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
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

        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

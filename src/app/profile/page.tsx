"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AdminShell from "@/components/AdminShell";
import {
  User,
  Lock,
  Save,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  GraduationCap,
  ShieldCheck,
  LogOut,
  Eye,
  EyeOff,
  AtSign,
} from "lucide-react";

interface UserInfo {
  id: number;
  name: string;
  email: string;
  role: "superadmin" | "admin" | "teacher" | "student";
}

function getRoleMeta(role: UserInfo["role"]) {
  if (role === "superadmin") {
    return {
      label: "Super Admin",
      badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
      homeHref: "/admin/users",
      homeLabel: "Quay lại Quản trị",
      portalSubtitle: "Quản trị tối cao (Super Admin)",
    };
  }
  if (role === "admin") {
    return {
      label: "Quản trị viên",
      badgeClass: "bg-purple-100 text-purple-700 border-purple-200",
      homeHref: "/admin/users",
      homeLabel: "Quay lại Quản trị",
      portalSubtitle: "Quản trị hệ thống (Admin)",
    };
  }
  if (role === "teacher") {
    return {
      label: "Giáo viên",
      badgeClass: "bg-blue-100 text-blue-700 border-blue-200",
      homeHref: "/admin/dashboard-welcome",
      homeLabel: "Quay lại Màn hình chính",
      portalSubtitle: "Tân Phước · Giáo viên",
    };
  }
  return {
    label: "Học sinh",
    badgeClass: "bg-emerald-100 text-emerald-700 border-emerald-200",
    homeHref: "/student",
    homeLabel: "Quay lại Cổng Học sinh",
    portalSubtitle: "Cổng Học sinh",
  };
}

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);

  // Profile name form
  const [name, setName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState("");
  const [nameSuccess, setNameSuccess] = useState("");

  // Password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (!data.user) {
          router.replace("/login");
          return;
        }
        setUser(data.user);
        setName(data.user.name || "");
      })
      .catch(() => router.replace("/login"))
      .finally(() => setLoadingUser(false));
  }, [router]);

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    setNameError("");
    setNameSuccess("");

    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Họ và tên không được để trống.");
      return;
    }

    setSavingName(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNameError(data.error || "Không thể cập nhật thông tin.");
      } else {
        setUser(data.user);
        setName(data.user.name);
        setNameSuccess(data.message || "Cập nhật họ và tên thành công!");
        window.dispatchEvent(new Event("user-profile-updated"));
      }
    } catch {
      setNameError("Lỗi kết nối máy chủ.");
    } finally {
      setSavingName(false);
    }
  }

  async function handleSavePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (!currentPassword) {
      setPasswordError("Vui lòng nhập mật khẩu hiện tại.");
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError("Mật khẩu mới phải có tối thiểu 6 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Mật khẩu xác nhận không khớp.");
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordError(data.error || "Không thể đổi mật khẩu.");
      } else {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPasswordSuccess(data.message || "Đổi mật khẩu thành công!");
      }
    } catch {
      setPasswordError("Lỗi kết nối máy chủ.");
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  if (loadingUser || !user) {
    return (
      <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center">
        <div className="text-sm text-slate-500">Đang tải thông tin tài khoản...</div>
      </div>
    );
  }

  const roleMeta = getRoleMeta(user.role);
  const canEditName = user.role !== "student";
  const nameUnchanged = name.trim() === user.name;

  const content = (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Back button for non-teacher roles */}
      {user.role !== "teacher" && (
        <div>
          <Link
            href={roleMeta.homeHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-600 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{roleMeta.homeLabel}</span>
          </Link>
        </div>
      )}

      {/* User Summary Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 flex items-center gap-3.5 sm:gap-4 shadow-sm">
        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-blue-600 text-white font-bold text-lg sm:text-xl flex items-center justify-center shrink-0 shadow-md shadow-blue-600/20">
          {user.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">{user.name}</h2>
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${roleMeta.badgeClass}`}
            >
              {roleMeta.label}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
            Tên đăng nhập: <span className="font-medium text-slate-700">{user.email}</span>
          </p>
        </div>
      </div>

      {/* Edit Name Form */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 shadow-sm">
        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-base">Thông tin cá nhân</h3>
            <p className="text-xs text-slate-500">
              {canEditName
                ? "Cập nhật họ và tên hiển thị trên hệ thống"
                : "Họ và tên do Quản trị viên quản lý, học sinh chỉ có thể đổi mật khẩu"}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveName} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Tên đăng nhập
            </label>
            <div className="relative">
              <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={user.email}
                disabled
                className="w-full pl-10 pr-4 py-3 sm:py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-base sm:text-sm cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-name"
              className="block text-xs font-semibold text-slate-600 mb-1.5"
            >
              Họ và tên
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="profile-name"
                type="text"
                value={name}
                disabled={!canEditName}
                onChange={(e) => {
                  if (!canEditName) return;
                  setName(e.target.value);
                  if (nameError) setNameError("");
                  if (nameSuccess) setNameSuccess("");
                }}
                placeholder="Nhập họ và tên của bạn"
                maxLength={100}
                required
                className={`w-full pl-10 pr-4 py-3 sm:py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm transition ${
                  canEditName
                    ? "text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    : "bg-slate-50 text-slate-500 cursor-not-allowed"
                }`}
              />
            </div>
            {!canEditName && (
              <p className="text-[11px] text-slate-400 mt-1.5">
                Học sinh không có quyền tự đổi họ và tên. Nếu tên bị sai, vui lòng liên hệ Quản trị viên để được chỉnh sửa.
              </p>
            )}
          </div>

          {canEditName && nameError && (
            <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{nameError}</span>
            </div>
          )}

          {canEditName && nameSuccess && (
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{nameSuccess}</span>
            </div>
          )}

          {canEditName && (
            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingName || nameUnchanged || !name.trim()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingName ? "Đang lưu..." : "Lưu thay đổi"}</span>
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Change Password Form */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 shadow-sm">
        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-base">Đổi mật khẩu</h3>
            <p className="text-xs text-slate-500">
              Mật khẩu mới cần có ít nhất 6 ký tự để đảm bảo an toàn tài khoản
            </p>
          </div>
        </div>

        <form onSubmit={handleSavePassword} className="space-y-4">
          <div>
            <label
              htmlFor="current-password"
              className="block text-xs font-semibold text-slate-600 mb-1.5"
            >
              Mật khẩu hiện tại
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="current-password"
                type={showCurrentPw ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (passwordError) setPasswordError("");
                  if (passwordSuccess) setPasswordSuccess("");
                }}
                placeholder="Nhập mật khẩu hiện tại"
                required
                className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-xl border border-slate-200 text-slate-800 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label={showCurrentPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              >
                {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="new-password"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Mật khẩu mới
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="new-password"
                  type={showNewPw ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (passwordError) setPasswordError("");
                    if (passwordSuccess) setPasswordSuccess("");
                  }}
                  placeholder="Tối thiểu 6 ký tự"
                  minLength={6}
                  required
                  className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-xl border border-slate-200 text-slate-800 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showNewPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                Xác nhận mật khẩu mới
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="confirm-password"
                  type={showConfirmPw ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (passwordError) setPasswordError("");
                    if (passwordSuccess) setPasswordSuccess("");
                  }}
                  placeholder="Nhập lại mật khẩu mới"
                  minLength={6}
                  required
                  className="w-full pl-10 pr-10 py-3 sm:py-2.5 rounded-xl border border-slate-200 text-slate-800 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showConfirmPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {passwordError && (
            <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          {passwordSuccess && (
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm transition cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>{savingPassword ? "Đang cập nhật..." : "Cập nhật mật khẩu"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  if (user.role === "teacher") {
    return <AdminShell title="Chỉnh sửa thông tin">{content}</AdminShell>;
  }

  return (
    <div className="min-h-screen bg-[#f4f6fa]">
      <header className="bg-[#172554] text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href={roleMeta.homeHref} className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shadow ${
                user.role === "superadmin"
                  ? "bg-rose-500"
                  : user.role === "admin"
                    ? "bg-purple-500"
                    : "bg-blue-500"
              }`}
            >
              {user.role === "admin" || user.role === "superadmin" ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <GraduationCap className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="font-bold text-base leading-none">TPEdu</div>
              <div className="text-[11px] text-blue-200 mt-0.5">{roleMeta.portalSubtitle}</div>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-sm font-semibold leading-tight">{user.name}</div>
              <div className="text-[11px] text-blue-200">{user.email}</div>
            </div>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium transition cursor-pointer"
              title="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}

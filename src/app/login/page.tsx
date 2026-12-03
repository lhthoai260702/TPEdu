"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  GraduationCap,
  Lock,
  AtSign,
  ArrowRight,
  Sparkles,
} from "lucide-react";

const SHOW_DEMO_LOGIN =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === "true";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Có lỗi xảy ra.");
        setLoading(false);
        return;
      }
      if (data.user.role === "admin") {
        router.push("/admin/users");
      } else if (data.user.role === "teacher") {
        router.push("/admin/dashboard-welcome");
      } else {
        router.push("/student");
      }
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ.");
      setLoading(false);
    }
  }

  async function loginDemo(demoUsername: string) {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: demoUsername, password: "123456" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng nhập mẫu thất bại.");
        setLoading(false);
        return;
      }
      router.push(
        data.user.role === "admin"
          ? "/admin/users"
          : data.user.role === "teacher"
          ? "/admin/dashboard-welcome"
          : "/student"
      );
      router.refresh();
    } catch {
      setError("Lỗi kết nối.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1e3a8a] via-[#1d4ed8] to-[#2563eb] flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 sm:p-8">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-600/25 mb-3">
            <GraduationCap className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">TPEdu</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Đăng nhập vào hệ thống học tập Tân Phước
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Tên đăng nhập
            </label>
            <div className="relative">
              <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Nhập tên đăng nhập"
                className="w-full pl-10 pr-4 py-3 sm:py-2.5 border border-slate-200 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Mật khẩu
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu"
                className="w-full pl-10 pr-4 py-3 sm:py-2.5 border border-slate-200 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-3 sm:py-2.5 rounded-xl text-base sm:text-sm transition shadow-md shadow-blue-600/20 cursor-pointer"
          >
            {loading ? "Đang xử lý..." : "Đăng nhập"}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-500">
          Chưa có tài khoản? Vui lòng liên hệ giáo viên chủ nhiệm hoặc quản trị viên để được cấp.
        </p>

        {/* 1-Click Demo Accounts (development / explicit opt-in only) */}
        {SHOW_DEMO_LOGIN && (
          <div className="mt-6 pt-5 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Đăng nhập nhanh dùng thử</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => loginDemo("admin")}
                className="flex items-center justify-between px-2.5 py-2 rounded-xl border border-purple-200 bg-purple-50/70 hover:bg-purple-100/80 text-left transition cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-purple-900">Admin</div>
                  <div className="text-[11px] text-purple-700 truncate">admin</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-purple-600 shrink-0" />
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => loginDemo("giaovien")}
                className="flex items-center justify-between px-2.5 py-2 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100/80 text-left transition cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-blue-900">Giáo viên</div>
                  <div className="text-[11px] text-blue-700 truncate">giaovien</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => loginDemo("hocsinh")}
                className="flex items-center justify-between px-2.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 text-left transition cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-900">Học sinh</div>
                  <div className="text-[11px] text-emerald-700 truncate">hocsinh</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/lib/utils";
import { useDialog } from "@/components/DialogProvider";
import {
  ShieldCheck,
  UserPlus,
  Trash2,
  LogOut,
  GraduationCap,
  BookOpen,
  Users,
  CheckCircle2,
} from "lucide-react";

interface UserRecord {
  id: number;
  name: string;
  email: string;
  role: "admin" | "teacher" | "student";
  created_at: string;
}

export default function AdminUsersPage() {
  const dialog = useDialog();
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<UserRecord | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [filter, setFilter] = useState<"all" | "teacher" | "student" | "admin">("all");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"teacher" | "student">("teacher");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadUsers = useCallback(async () => {
    const res = await fetch("/api/admin/users");
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users || []);
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (!d.user) {
          router.replace("/login");
        } else if (d.user.role !== "admin") {
          router.replace(d.user.role === "teacher" ? "/admin/dashboard-welcome" : "/student");
        } else {
          setCurrentUser(d.user);
          loadUsers();
        }
      });
  }, [router, loadUsers]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể tạo tài khoản.");
      } else {
        setSuccess(
          `Đã tạo tài khoản ${role === "teacher" ? "Giáo viên" : "Học sinh"} (${data.user.email}) thành công!`
        );
        setName("");
        setEmail("");
        setPassword("");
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

  async function handleLogout() {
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
            <div className="w-9 h-9 rounded-lg bg-purple-500 flex items-center justify-center shadow">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-base leading-none">TPEdu</div>
              <div className="text-[11px] text-blue-200 mt-0.5">Quản trị hệ thống (Admin)</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-sm font-semibold leading-tight">{currentUser?.name}</div>
              <div className="text-[11px] text-blue-200">{currentUser?.email}</div>
            </div>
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

          <form onSubmit={handleCreateUser} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as "teacher" | "student")}
              className="px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm font-semibold bg-slate-50 text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="teacher">Vai trò: Giáo viên</option>
              <option value="student">Vai trò: Học sinh</option>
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

            <button
              type="submit"
              disabled={saving}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl py-2.5 px-4 shadow-sm transition cursor-pointer"
            >
              {saving ? "Đang tạo..." : "+ Tạo tài khoản"}
            </button>
          </form>
        </div>

        {/* Users List */}
        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold text-slate-800">Danh sách tài khoản ({filtered.length})</h3>
            <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              {(
                [
                  { id: "all", label: "Tất cả" },
                  { id: "teacher", label: "Giáo viên" },
                  { id: "student", label: "Học sinh" },
                  { id: "admin", label: "Admin" },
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
                  <th className="px-5 py-3">Vai trò</th>
                  <th className="px-5 py-3">Ngày tạo</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 text-slate-400 font-mono text-xs">#{u.id}</td>
                    <td className="px-5 py-3 font-semibold text-slate-800">{u.name}</td>
                    <td className="px-5 py-3 text-slate-600">{u.email}</td>
                    <td className="px-5 py-3">
                      {u.role === "admin" ? (
                        <span className="inline-block px-2.5 py-0.5 rounded-md text-xs font-bold bg-purple-50 text-purple-700">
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
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {formatDateTime(u.created_at)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {u.role !== "admin" ? (
                        <button
                          onClick={() => handleDeleteUser(u)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                          title="Xóa tài khoản"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}

"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { useDialog } from "@/components/DialogProvider";
import ExcelStudentImporter from "@/components/ExcelStudentImporter";
import {
  ArrowLeft,
  UserPlus,
  Trash2,
  Copy,
  Check,
  KeyRound,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
} from "lucide-react";

interface Classroom {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
  join_code: string;
}

interface Student {
  id: number;
  user_id: number | null;
  student_code: string;
  full_name: string;
  email: string;
}

export default function ClassDetailPage() {
  const dialog = useDialog();
  const params = useParams();
  const id = String(params.id);

  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [fullName, setFullName] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  // Reset password modal state
  const [pwTarget, setPwTarget] = useState<Student | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState("");
  const [toastMsg, setToastMsg] = useState("");
  const [showImportModal, setShowImportModal] = useState(false);

  const loadData = useCallback(async () => {
    const res = await fetch(`/api/classrooms/${id}`);
    if (res.ok) {
      const data = await res.json();
      setClassroom(data.classroom);
      setStudents(data.students || []);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSaving(true);
    const res = await fetch(`/api/classrooms/${id}/students`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: fullName,
        student_code: studentCode,
        email,
      }),
    });
    setSaving(false);
    if (res.ok) {
      setFullName("");
      setStudentCode("");
      setEmail("");
      loadData();
    }
  }

  async function handleRemoveStudent(studentId: number) {
    const ok = await dialog.confirm({
      title: "Xóa học sinh",
      message: "Bạn có chắc muốn xóa học sinh này khỏi lớp?",
      confirmText: "Xóa",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/classrooms/${id}/students?studentId=${studentId}`, {
      method: "DELETE",
    });
    loadData();
  }

  function openResetPassword(st: Student) {
    setPwTarget(st);
    setNewPassword("");
    setShowNewPw(false);
    setPwError("");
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
      const res = await fetch(`/api/classrooms/${id}/students`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: pwTarget.id,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwError(data.error || "Không thể cập nhật mật khẩu.");
      } else {
        setPwTarget(null);
        setNewPassword("");
        setToastMsg(data.message || "Đã cập nhật mật khẩu cho học sinh.");
        setTimeout(() => setToastMsg(""), 4000);
      }
    } catch {
      setPwError("Lỗi kết nối máy chủ.");
    } finally {
      setSavingPw(false);
    }
  }

  function copyJoinCode() {
    if (!classroom) return;
    navigator.clipboard.writeText(classroom.join_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <AdminShell title={classroom ? `Lớp ${classroom.name}` : "Chi tiết lớp học"}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/classes"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách lớp</span>
          </Link>

          {classroom && (
            <button
              onClick={copyJoinCode}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-sm font-semibold hover:bg-blue-100 transition cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>Mã tham gia lớp: {classroom.join_code}</span>
            </button>
          )}
        </div>

        {toastMsg && (
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Add Student Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-bold text-slate-800 flex items-center gap-2 text-sm">
              <UserPlus className="w-4 h-4 text-blue-600" />
              <span>Thêm học sinh vào lớp</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold transition cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Nhập từ file Excel</span>
            </button>
          </div>
          <form onSubmit={handleAddStudent} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              value={studentCode}
              onChange={(e) => setStudentCode(e.target.value)}
              placeholder="Mã HS (VD: HS006)"
              className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Họ và tên *"
              className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Tên đăng nhập (tùy chọn)"
              className="px-3.5 py-2 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={saving}
              className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl py-2 px-4 transition cursor-pointer disabled:opacity-60"
            >
              {saving ? "Đang thêm..." : "+ Thêm học sinh"}
            </button>
          </form>
        </div>

        {/* Student Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-slate-800">
              Danh sách học sinh ({students.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="px-5 py-3">STT</th>
                  <th className="px-5 py-3">Mã HS</th>
                  <th className="px-5 py-3">Họ và tên</th>
                  <th className="px-5 py-3">Tên đăng nhập</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                      Chưa có học sinh nào trong lớp này.
                    </td>
                  </tr>
                ) : (
                  students.map((st, idx) => (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 text-slate-500">{idx + 1}</td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600">
                        {st.student_code || "—"}
                      </td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{st.full_name}</td>
                      <td className="px-5 py-3 text-slate-600">{st.email || "—"}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openResetPassword(st)}
                            disabled={!st.user_id && !st.email}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                            title={
                              st.user_id || st.email
                                ? "Cập nhật mật khẩu"
                                : "Học sinh chưa có tài khoản đăng nhập"
                            }
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleRemoveStudent(st.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                            title="Xóa khỏi lớp"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Excel Import Modal */}
      {showImportModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowImportModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-base">
                  Nhập danh sách học sinh từ Excel
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6">
              <ExcelStudentImporter
                classroomId={Number(id)}
                classroomName={classroom?.name}
                onImported={(summary) => {
                  loadData();
                  setToastMsg(
                    `Đã nhập ${summary.imported} học sinh từ file Excel (tạo mới ${summary.accountsCreated} tài khoản).`
                  );
                  setTimeout(() => setToastMsg(""), 5000);
                }}
                secondaryActionLabel="Đóng"
                onSecondaryAction={() => setShowImportModal(false)}
              />
            </div>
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
                  <h3 className="font-bold text-slate-900 text-base">Cập nhật mật khẩu học sinh</h3>
                  <p className="text-xs text-slate-500">
                    {pwTarget.full_name}
                    {pwTarget.email ? ` (${pwTarget.email})` : ""}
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
                  htmlFor="student-new-password"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Mật khẩu mới
                </label>
                <div className="relative">
                  <input
                    id="student-new-password"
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
    </AdminShell>
  );
}

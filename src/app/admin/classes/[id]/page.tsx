"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { useDialog } from "@/components/DialogProvider";
import { ArrowLeft, UserPlus, Trash2, Copy, Check } from "lucide-react";

interface Classroom {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
  join_code: string;
}

interface Student {
  id: number;
  student_code: string;
  full_name: string;
  email: string;
  phone: string;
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
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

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
        phone,
      }),
    });
    setSaving(false);
    if (res.ok) {
      setFullName("");
      setStudentCode("");
      setEmail("");
      setPhone("");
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

        {/* Add Student Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
          <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2 text-sm">
            <UserPlus className="w-4 h-4 text-blue-600" />
            <span>Thêm học sinh vào lớp</span>
          </h3>
          <form onSubmit={handleAddStudent} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="SĐT (tùy chọn)"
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
                  <th className="px-5 py-3">SĐT</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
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
                      <td className="px-5 py-3 text-slate-600">{st.phone || "—"}</td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => handleRemoveStudent(st.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                          title="Xóa khỏi lớp"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

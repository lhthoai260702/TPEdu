"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { useDialog } from "@/components/DialogProvider";
import { formatDateTime } from "@/lib/utils";
import {
  ClipboardList,
  Plus,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  CheckCircle2,
  X,
  Calendar,
} from "lucide-react";

interface AssignmentItem {
  id: number;
  title: string;
  description: string;
  due_date: string;
  share_code: string;
  max_score: number;
  classroom_name: string | null;
  submission_count: number;
  graded_count: number;
}

interface ClassroomOption {
  id: number;
  name: string;
}

export default function AdminAssignmentsPage() {
  const dialog = useDialog();
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [classroomId, setClassroomId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [maxScore, setMaxScore] = useState(10);
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    const [aRes, cRes] = await Promise.all([fetch("/api/assignments"), fetch("/api/classrooms")]);
    if (aRes.ok) {
      const d = await aRes.json();
      setAssignments(d.assignments || []);
    }
    if (cRes.ok) {
      const d = await cRes.json();
      setClassrooms(d.classrooms || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
    if (typeof window !== "undefined" && window.location.search.includes("create=1")) {
      setShowModal(true);
    }
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    const res = await fetch("/api/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        description,
        classroom_id: classroomId ? Number(classroomId) : null,
        due_date: dueDate,
        max_score: maxScore,
      }),
    });
    setSaving(false);
    if (res.ok) {
      setTitle("");
      setDescription("");
      setDueDate("");
      setShowModal(false);
      loadAll();
    }
  }

  async function handleDelete(id: number, name: string) {
    const ok = await dialog.confirm({
      title: "Xóa bài tập",
      message: `Bạn có chắc muốn xóa bài tập "${name}" và toàn bộ bài nộp của học sinh?`,
      confirmText: "Xóa bài tập",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/assignments/${id}`, { method: "DELETE" });
    loadAll();
  }

  function copyLink(code: string) {
    navigator.clipboard.writeText(`${window.location.origin}/assignment/${code}`);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  }

  return (
    <AdminShell title="Quản lý Bài tập">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800">Bài tập đã giao</h2>
            <p className="text-sm text-slate-500">
              Giao bài tập về nhà, thu bài trực tuyến và chấm điểm kèm nhận xét chi tiết.
            </p>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo bài tập mới</span>
          </button>
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-48 bg-white rounded-2xl border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : assignments.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
            <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <div className="font-semibold text-slate-700">Chưa có bài tập nào</div>
            <p className="text-sm text-slate-500 mt-1 mb-4">
              Tạo bài tập mới để gửi link nộp bài cho học sinh.
            </p>
            <button
              onClick={() => setShowModal(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-xl cursor-pointer"
            >
              + Tạo bài tập
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {assignments.map((a) => (
              <div
                key={a.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between hover:shadow-md hover:border-blue-300 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700">
                      {a.classroom_name || "Giao tự do"}
                    </span>
                    <button
                      onClick={() => handleDelete(a.id, a.title)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                      title="Xóa bài tập"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <Link
                    href={`/admin/assignments/${a.id}`}
                    className="block font-bold text-slate-800 hover:text-blue-700 text-base mt-2.5 leading-snug"
                  >
                    {a.title}
                  </Link>

                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-2.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Hạn nộp: {formatDateTime(a.due_date)}</span>
                  </div>

                  <div className="mt-4 py-2.5 px-3 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      Đã nộp: <strong className="text-slate-900">{a.submission_count}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đã chấm: {a.graded_count}/{a.submission_count}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    onClick={() => copyLink(a.share_code)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer"
                  >
                    {copiedCode === a.share_code ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Đã copy link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{a.share_code}</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/assignment/${a.share_code}`}
                      target="_blank"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition"
                      title="Mở trang nộp bài"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                    <Link
                      href={`/admin/assignments/${a.id}`}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition"
                    >
                      Chấm bài
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Assignment Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">Giao bài tập mới</h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Tên bài tập *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Bài tập về nhà Tuần 6"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Giao cho lớp
                  </label>
                  <select
                    value={classroomId}
                    onChange={(e) => setClassroomId(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="">Tất cả (Ai có link đều nộp)</option>
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Hạn nộp (tùy chọn)
                  </label>
                  <input
                    type="datetime-local"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Thang điểm tối đa
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={maxScore}
                  onChange={(e) => setMaxScore(Number(e.target.value))}
                  className="w-32 px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Nội dung / Yêu cầu bài tập
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mô tả yêu cầu bài làm, hướng dẫn nộp bài..."
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? "Đang tạo..." : "Giao bài tập"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

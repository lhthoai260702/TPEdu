"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { useDialog } from "@/components/DialogProvider";
import {
  FileText,
  Plus,
  Clock,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  BarChart3,
} from "lucide-react";

interface ExamItem {
  id: number;
  title: string;
  description: string;
  duration_minutes: number;
  share_code: string;
  show_answers: number;
  classroom_name: string | null;
  question_count: number;
  submission_count: number;
  avg_score: number | null;
}

export default function AdminExamsPage() {
  const dialog = useDialog();
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  async function loadExams() {
    setLoading(true);
    const res = await fetch("/api/exams");
    if (res.ok) {
      const data = await res.json();
      setExams(data.exams || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadExams();
  }, []);

  async function handleDelete(id: number, title: string) {
    const ok = await dialog.confirm({
      title: "Xóa đề thi",
      message: `Bạn có chắc muốn xóa đề thi "${title}" và toàn bộ bài làm của học sinh?`,
      confirmText: "Xóa đề thi",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/exams/${id}`, { method: "DELETE" });
    loadExams();
  }

  function copyLink(code: string) {
    const url = `${window.location.origin}/exam/${code}`;
    navigator.clipboard.writeText(url);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  }

  return (
    <AdminShell title="Quản lý Đề thi">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800">Đề thi trắc nghiệm</h2>
            <p className="text-sm text-slate-500">
              Tạo đề trắc nghiệm, chia sẻ link cho học sinh và xem bảng điểm chấm tự động.
            </p>
          </div>
          <Link
            href="/admin/exams/new"
            className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo đề thi mới</span>
          </Link>
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-48 bg-white rounded-2xl border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : exams.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
            <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <div className="font-semibold text-slate-700">Chưa có đề thi nào</div>
            <p className="text-sm text-slate-500 mt-1 mb-4">
              Bắt đầu tạo đề thi trắc nghiệm đầu tiên ngay bây giờ.
            </p>
            <Link
              href="/admin/exams/new"
              className="inline-block bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-xl"
            >
              + Tạo đề thi
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {exams.map((exam) => (
              <div
                key={exam.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between hover:shadow-md hover:border-blue-300 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700">
                        {exam.classroom_name || "Giao tự do"}
                      </span>
                      <span
                        className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          exam.show_answers
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {exam.show_answers ? "Hiện KQ" : "Ẩn KQ"}
                      </span>
                    </div>
                    <button
                      onClick={() => handleDelete(exam.id, exam.title)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                      title="Xóa đề thi"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <Link
                    href={`/admin/exams/${exam.id}`}
                    className="block font-bold text-slate-800 hover:text-blue-700 text-base mt-2.5 leading-snug"
                  >
                    {exam.title}
                  </Link>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-3">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {exam.duration_minutes} phút
                    </span>
                    <span>{exam.question_count} câu hỏi</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-4 py-2.5 px-3 rounded-xl bg-slate-50 text-xs">
                    <div>
                      <span className="text-slate-500">Lượt nộp: </span>
                      <span className="font-bold text-slate-800">{exam.submission_count}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Điểm TB: </span>
                      <span className="font-bold text-blue-700">
                        {exam.avg_score !== null ? `${exam.avg_score}/10` : "—"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    onClick={() => copyLink(exam.share_code)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                  >
                    {copiedCode === exam.share_code ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Đã copy link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{exam.share_code}</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/exam/${exam.share_code}`}
                      target="_blank"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition"
                      title="Mở link làm bài"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                    <Link
                      href={`/admin/exams/${exam.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Kết quả</span>
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AdminShell>
  );
}

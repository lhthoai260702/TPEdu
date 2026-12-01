"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import {
  ClipboardList,
  FileText,
  Users,
  Plus,
  Copy,
  Check,
  ArrowRight,
  Clock,
  CheckCircle2,
} from "lucide-react";

interface DashboardData {
  stats: {
    classCount: number;
    studentCount: number;
    examCount: number;
    assignmentCount: number;
    pendingGradingCount: number;
  };
  recentExams: Array<{
    id: number;
    title: string;
    share_code: string;
    duration_minutes: number;
    classroom_name: string | null;
    question_count: number;
    submission_count: number;
  }>;
  recentAssignments: Array<{
    id: number;
    title: string;
    share_code: string;
    due_date: string;
    classroom_name: string | null;
    submission_count: number;
    graded_count: number;
  }>;
}

export default function DashboardWelcomePage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setData(d));
  }, []);

  function copyLink(type: "exam" | "assignment", code: string) {
    const url = `${window.location.origin}/${type}/${code}`;
    navigator.clipboard.writeText(url);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  }

  return (
    <AdminShell title="Màn hình chính">
      <div className="space-y-6">
        {/* 3 Core Shortcut Cards (Signature Azota Welcome) */}
        <div className="grid sm:grid-cols-3 gap-4">
          <Link
            href="/admin/assignments?create=1"
            className="group bg-white rounded-2xl p-5 border border-slate-200/80 hover:border-blue-400 hover:shadow-md transition flex items-start gap-4"
          >
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 group-hover:bg-blue-600 group-hover:text-white transition">
              <ClipboardList className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-800 group-hover:text-blue-700 flex items-center gap-1">
                <span>Tạo Bài tập</span>
                <Plus className="w-4 h-4" />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Giao bài về nhà, nhận bài nộp dạng chữ/ảnh và chấm điểm kèm nhận xét.
              </p>
            </div>
          </Link>

          <Link
            href="/admin/exams/new"
            className="group bg-white rounded-2xl p-5 border border-slate-200/80 hover:border-indigo-400 hover:shadow-md transition flex items-start gap-4"
          >
            <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:bg-indigo-600 group-hover:text-white transition">
              <FileText className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-800 group-hover:text-indigo-700 flex items-center gap-1">
                <span>Tạo Đề thi</span>
                <Plus className="w-4 h-4" />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Soạn đề trắc nghiệm, đặt thời gian làm bài và tự động chấm điểm ngay.
              </p>
            </div>
          </Link>

          <Link
            href="/admin/classes?create=1"
            className="group bg-white rounded-2xl p-5 border border-slate-200/80 hover:border-emerald-400 hover:shadow-md transition flex items-start gap-4"
          >
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition">
              <Users className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-800 group-hover:text-emerald-700 flex items-center gap-1">
                <span>Tạo Lớp học</span>
                <Plus className="w-4 h-4" />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Quản lý danh sách học sinh và chia sẻ mã tham gia lớp học nhanh chóng.
              </p>
            </div>
          </Link>
        </div>

        {/* Recent Exams & Recent Assignments */}
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Recent Exams */}
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                <span>Đề thi gần đây</span>
              </h3>
              <Link
                href="/admin/exams"
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1"
              >
                Xem tất cả <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data?.recentExams.length ? (
                data.recentExams.map((exam) => (
                  <div
                    key={exam.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/admin/exams/${exam.id}`}
                        className="font-semibold text-sm text-slate-800 hover:text-blue-700 truncate block"
                      >
                        {exam.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {exam.duration_minutes} phút
                        </span>
                        <span>{exam.question_count} câu</span>
                        <span className="text-blue-600 font-medium">
                          {exam.submission_count} lượt làm
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => copyLink("exam", exam.share_code)}
                      className="shrink-0 inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                      title="Sao chép link cho học sinh"
                    >
                      {copiedCode === exam.share_code ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Đã copy</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{exam.share_code}</span>
                        </>
                      )}
                    </button>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-sm text-slate-400">
                  Chưa có đề thi nào.
                </div>
              )}
            </div>
          </div>

          {/* Recent Assignments */}
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-blue-600" />
                <span>Bài tập gần đây</span>
              </h3>
              <Link
                href="/admin/assignments"
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1"
              >
                Xem tất cả <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data?.recentAssignments.length ? (
                data.recentAssignments.map((a) => (
                  <div
                    key={a.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/admin/assignments/${a.id}`}
                        className="font-semibold text-sm text-slate-800 hover:text-blue-700 truncate block"
                      >
                        {a.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                        {a.classroom_name && <span>{a.classroom_name}</span>}
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          Đã chấm {a.graded_count}/{a.submission_count}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => copyLink("assignment", a.share_code)}
                      className="shrink-0 inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer"
                    >
                      {copiedCode === a.share_code ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Đã copy</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{a.share_code}</span>
                        </>
                      )}
                    </button>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-sm text-slate-400">
                  Chưa có bài tập nào.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

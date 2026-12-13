"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { formatDateTime } from "@/lib/utils";
import {
  ClipboardList,
  Upload,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Calendar,
} from "lucide-react";

interface AssignmentInfo {
  id: number;
  title: string;
  description: string;
  due_date: string;
  share_code: string;
  max_score: number;
  classroom_name: string | null;
  teacher_name: string;
}

export default function SubmitAssignmentPage() {
  const params = useParams();
  const code = String(params.code);

  const [assignment, setAssignment] = useState<AssignmentInfo | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [forbiddenMessage, setForbiddenMessage] = useState("");

  const [studentName, setStudentName] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch(`/api/assignments/code/${code}`).then(async (r) => ({
        ok: r.ok,
        status: r.status,
        data: await r.json(),
      })),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([aRes, authRes]) => {
      if (aRes.status === 401) {
        setAuthRequired(true);
        return;
      }
      if (aRes.status === 403) {
        setForbiddenMessage(
          aRes.data?.error || "Bạn không thuộc lớp học được giao bài tập này."
        );
        return;
      }
      if (!aRes.ok) {
        setNotFound(true);
        return;
      }
      setAssignment(aRes.data.assignment);
      if (aRes.data.assignment.classroom_name) {
        setStudentClass(aRes.data.assignment.classroom_name);
      }
      if (authRes?.user?.name) {
        setStudentName(authRes.user.name);
        setIsLoggedIn(true);
      }
    });
  }, [code]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!studentName.trim()) {
      setError("Vui lòng nhập họ tên học sinh.");
      return;
    }
    if (!content.trim() && !file) {
      setError("Vui lòng nhập nội dung bài làm hoặc đính kèm ảnh/tệp.");
      return;
    }

    setSubmitting(true);
    const formData = new FormData();
    formData.append("student_name", studentName);
    formData.append("student_class", studentClass);
    formData.append("content", content);
    if (file) {
      formData.append("file", file);
    }

    const res = await fetch(`/api/assignments/code/${code}/submit`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    setSubmitting(false);

    if (!res.ok) {
      setError(data.error || "Không thể nộp bài.");
      return;
    }
    setSubmitted(true);
  }

  if (authRequired) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#f4f6fa]">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-sm border border-slate-200">
          <AlertCircle className="w-12 h-12 text-blue-600 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-800">Yêu cầu đăng nhập</h1>
          <p className="text-sm text-slate-500 mt-1 mb-5">
            Vui lòng đăng nhập tài khoản học sinh để xem và nộp bài tập <strong>{code}</strong>.
          </p>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition"
          >
            Đăng nhập ngay
          </Link>
        </div>
      </div>
    );
  }

  if (forbiddenMessage) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#f4f6fa]">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-sm border border-slate-200">
          <AlertCircle className="w-12 h-12 text-amber-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-800">Không có quyền truy cập</h1>
          <p className="text-sm text-slate-500 mt-1 mb-5">{forbiddenMessage}</p>
          <Link
            href="/student"
            className="inline-flex items-center gap-1.5 bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-xl"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại
          </Link>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#f4f6fa]">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-sm border border-slate-200">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-800">Không tìm thấy bài tập</h1>
          <p className="text-sm text-slate-500 mt-1 mb-5">
            Mã bài tập <strong>{code}</strong> không tồn tại.
          </p>
          <Link
            href="/student"
            className="inline-flex items-center gap-1.5 bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-xl"
          >
            <ArrowLeft className="w-4 h-4" /> Quay lại
          </Link>
        </div>
      </div>
    );
  }

  if (!assignment) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6fa] text-slate-500 text-sm">
        Đang tải thông tin bài tập...
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h1 className="text-xl font-bold text-slate-800">Nộp bài tập thành công!</h1>
          <p className="text-sm text-slate-500 mt-2">
            Bài làm của <strong>{studentName}</strong> cho bài tập{" "}
            <strong>{assignment.title}</strong> đã được gửi tới giáo viên {assignment.teacher_name}.
          </p>
          <div className="mt-6">
            <Link
              href="/student"
              className="inline-block bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition"
            >
              Về trang Học sinh
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6fa] pt-5 sm:pt-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-8 px-3 sm:px-4">
      <div className="max-w-2xl mx-auto space-y-4 sm:space-y-5">
        <Link
          href="/student"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700 py-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Về cổng Học sinh</span>
        </Link>

        {/* Prompt Card */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-4 sm:p-6 bg-azota-700 text-white">
            <div className="flex items-center gap-2 text-xs text-blue-100 mb-2">
              <img
                src="/school-logo.png"
                alt="Logo Trường THCS và THPT Tân Phước"
                className="w-5 h-5 rounded-full object-contain bg-white p-0.5 shrink-0"
              />
              <span>TPEdu · Nộp bài tập trực tuyến</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold break-words">{assignment.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-xs text-blue-100">
              <span>GV: {assignment.teacher_name}</span>
              {assignment.classroom_name && <span>Lớp: {assignment.classroom_name}</span>}
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 shrink-0" /> Hạn nộp: {formatDateTime(assignment.due_date)}
              </span>
            </div>
          </div>

          {assignment.description && (
            <div className="p-4 sm:p-6 border-b border-slate-100">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Đề bài / Yêu cầu
              </div>
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed break-words">
                {assignment.description}
              </p>
            </div>
          )}

          {/* Submission Form */}
          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                {error}
              </div>
            )}

            {!isLoggedIn && (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Họ và tên học sinh *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Nhập họ tên của bạn"
                    className="w-full px-3.5 py-3 sm:py-2.5 border border-slate-200 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Lớp
                  </label>
                  <input
                    type="text"
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    placeholder="VD: 10A1"
                    className="w-full px-3.5 py-3 sm:py-2.5 border border-slate-200 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Nội dung bài làm
              </label>
              <textarea
                rows={6}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Gõ câu trả lời của bạn tại đây..."
                className="w-full px-3.5 py-3 sm:py-2.5 border border-slate-200 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Đính kèm ảnh chụp bài làm / tệp (tùy chọn, tối đa 10MB)
              </label>
              <label className="flex flex-col sm:flex-row items-center justify-center gap-2 border-2 border-dashed border-slate-300 hover:border-blue-400 rounded-xl p-5 sm:p-4 cursor-pointer transition bg-slate-50/60 text-center">
                <Upload className="w-5 h-5 sm:w-4 sm:h-4 text-blue-600 shrink-0" />
                <span className="text-sm text-slate-600 break-all">
                  {file ? `Đã chọn: ${file.name}` : "Chạm để chụp ảnh vở hoặc chọn tệp đính kèm"}
                </span>
                <input
                  type="file"
                  accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
              {file && (
                <div className="mt-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  {previewUrl && (
                    <div className="rounded-lg overflow-hidden border border-slate-200 bg-white flex justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewUrl}
                        alt="Xem trước ảnh bài làm"
                        className="max-h-64 max-w-full object-contain"
                      />
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 truncate">
                      {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
                    </span>
                    <button
                      type="button"
                      onClick={() => setFile(null)}
                      className="font-semibold text-red-600 hover:text-red-700 shrink-0 cursor-pointer"
                    >
                      Xóa tệp
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-3.5 sm:py-3 rounded-xl text-base sm:text-sm shadow-md shadow-blue-600/20 transition cursor-pointer"
            >
              {submitting ? "Đang nộp bài..." : "Nộp bài tập"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

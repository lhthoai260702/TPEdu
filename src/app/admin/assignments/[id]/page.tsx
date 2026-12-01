"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { formatDateTime } from "@/lib/utils";
import {
  ArrowLeft,
  Copy,
  Check,
  CheckCircle2,
  Clock,
  Paperclip,
  Save,
  ExternalLink,
} from "lucide-react";

interface AssignmentDetail {
  id: number;
  title: string;
  description: string;
  due_date: string;
  share_code: string;
  max_score: number;
  classroom_name: string | null;
}

interface AssignmentSubmission {
  id: number;
  student_name: string;
  student_class: string;
  content: string;
  attachment_name: string;
  attachment_url: string;
  status: "submitted" | "graded";
  score: number | null;
  feedback: string;
  submitted_at: string;
  graded_at: string | null;
}

export default function AdminAssignmentGradingPage() {
  const params = useParams();
  const id = String(params.id);

  const [assignment, setAssignment] = useState<AssignmentDetail | null>(null);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadData = useCallback(async () => {
    const res = await fetch(`/api/assignments/${id}`);
    if (res.ok) {
      const data = await res.json();
      setAssignment(data.assignment);
      const subs: AssignmentSubmission[] = data.submissions || [];
      setSubmissions(subs);
      if (subs.length > 0) {
        setSelectedId((prev) => prev ?? subs[0].id);
      }
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selected = submissions.find((s) => s.id === selectedId) || null;

  useEffect(() => {
    if (selected) {
      setScore(selected.score !== null ? String(selected.score) : "");
      setFeedback(selected.feedback || "");
      setSavedNotice(false);
    }
  }, [selected]);

  async function handleSaveGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setSavedNotice(false);
    const res = await fetch(`/api/assignments/submissions/${selected.id}/grade`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ score: Number(score), feedback }),
    });
    setSaving(false);
    if (res.ok) {
      setSavedNotice(true);
      loadData();
    }
  }

  function copyLink() {
    if (!assignment) return;
    navigator.clipboard.writeText(`${window.location.origin}/assignment/${assignment.share_code}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const isImageUrl = (url: string) => /\.(png|jpe?g|gif|webp)$/i.test(url);

  return (
    <AdminShell title={assignment ? `Chấm bài: ${assignment.title}` : "Chấm bài tập"}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/assignments"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách bài tập</span>
          </Link>

          {assignment && (
            <div className="flex items-center gap-2">
              <button
                onClick={copyLink}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-sm font-semibold hover:bg-blue-100 transition cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? "Đã copy link" : `Link nộp bài (${assignment.share_code})`}</span>
              </button>
              <Link
                href={`/assignment/${assignment.share_code}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold transition"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Xem trang nộp</span>
              </Link>
            </div>
          )}
        </div>

        {/* Assignment Prompt Summary */}
        {assignment && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-800 text-lg">{assignment.title}</h2>
              <span className="text-xs text-slate-500">
                Hạn nộp: <strong>{formatDateTime(assignment.due_date)}</strong> · Thang điểm:{" "}
                <strong>{assignment.max_score}</strong>
              </span>
            </div>
            {assignment.description && (
              <p className="text-sm text-slate-600 mt-2 whitespace-pre-line">
                {assignment.description}
              </p>
            )}
          </div>
        )}

        {/* Split Grading Workspace */}
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Left: Submission List */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-100 font-bold text-sm text-slate-800">
              Danh sách bài nộp ({submissions.length})
            </div>
            <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
              {submissions.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  Chưa có học sinh nào nộp bài.
                </div>
              ) : (
                submissions.map((sub) => {
                  const active = sub.id === selectedId;
                  return (
                    <button
                      key={sub.id}
                      onClick={() => setSelectedId(sub.id)}
                      className={`w-full text-left px-4 py-3.5 transition cursor-pointer ${
                        active ? "bg-blue-50/90 border-l-4 border-l-blue-600" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-800 truncate">
                          {sub.student_name}
                        </span>
                        {sub.status === "graded" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            {sub.score}đ
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 shrink-0">
                            <Clock className="w-3 h-3" />
                            Chờ chấm
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
                        <span>{sub.student_class || "Học sinh"}</span>
                        <span>{formatDateTime(sub.submitted_at)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Submission Content + Grading Form */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-6">
            {!selected ? (
              <div className="h-64 flex items-center justify-center text-slate-400 text-sm">
                Chọn một học sinh bên trái để xem bài làm và chấm điểm.
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                  <div>
                    <h3 className="text-lg font-bold text-slate-800">{selected.student_name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {selected.student_class ? `${selected.student_class} · ` : ""}
                      Nộp lúc {formatDateTime(selected.submitted_at)}
                    </div>
                  </div>
                  {selected.status === "graded" && (
                    <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                      Đã chấm: {selected.score} / {assignment?.max_score ?? 10}
                    </span>
                  )}
                </div>

                {/* Student Answer */}
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Bài làm của học sinh
                  </div>
                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/70 text-sm text-slate-800 whitespace-pre-line min-h-[100px]">
                    {selected.content || (
                      <span className="text-slate-400 italic">
                        Học sinh chỉ đính kèm tệp, không nhập văn bản.
                      </span>
                    )}
                  </div>

                  {selected.attachment_url && (
                    <div className="mt-3">
                      <a
                        href={selected.attachment_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-2 rounded-lg transition"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Tệp đính kèm: {selected.attachment_name}</span>
                      </a>
                      {isImageUrl(selected.attachment_url) && (
                        <div className="mt-3 border border-slate-200 rounded-xl overflow-hidden max-w-md">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={selected.attachment_url}
                            alt={selected.attachment_name}
                            className="w-full h-auto"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Grading Form */}
                <form
                  onSubmit={handleSaveGrade}
                  className="pt-4 border-t border-slate-100 space-y-4"
                >
                  <div className="text-sm font-bold text-slate-800">Chấm điểm &amp; Nhận xét</div>
                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Điểm số (tối đa {assignment?.max_score ?? 10}) *
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min={0}
                        max={assignment?.max_score ?? 10}
                        required
                        value={score}
                        onChange={(e) => setScore(e.target.value)}
                        placeholder="VD: 8.5"
                        className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-base font-bold text-blue-700 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Lời phê / Nhận xét của giáo viên
                      </label>
                      <textarea
                        rows={3}
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                        placeholder="Nhận xét chi tiết bài làm của học sinh..."
                        className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      {savedNotice && (
                        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          Đã lưu điểm và nhận xét!
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5 rounded-xl shadow-sm transition cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      <span>{saving ? "Đang lưu..." : "Lưu điểm"}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

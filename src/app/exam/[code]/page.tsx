"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import { useDialog } from "@/components/DialogProvider";
import { formatDuration } from "@/lib/utils";
import {
  prepareExamQuestions,
  mapCanonicalAnswerToDisplay,
  PreparedExamQuestion,
} from "@/lib/exam-shuffle";
import {
  Clock,
  GraduationCap,
  CheckCircle2,
  XCircle,
  Send,
  AlertCircle,
  ArrowLeft,
  EyeOff,
  Shuffle,
  Lock,
  RotateCcw,
} from "lucide-react";

interface ExamInfo {
  id: number;
  title: string;
  description: string;
  duration_minutes: number;
  share_code: string;
  show_answers: number;
  shuffle_questions?: number;
  max_attempts?: number;
  question_count?: number;
  assets_json?: string;
  classroom_name: string | null;
  teacher_name: string;
}

interface AttemptInfo {
  max_attempts: number;
  attempts_used: number;
  remaining_attempts: number | null;
  is_locked: boolean;
}

interface ExamQuestion {
  id: number;
  order_index: number;
  part: string;
  question_type: "multiple_choice" | "true_false" | "short_answer";
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  points: number;
}

interface GradedResult {
  submission: {
    id: number;
    student_name: string;
    student_class: string;
    correct_count: number | null;
    total_questions: number;
    score: number | null;
    duration_seconds: number;
  };
  show_answers: boolean;
  attempt_info?: AttemptInfo;
  breakdown: Array<{
    question_id: number;
    order_index: number;
    part: string;
    question_type: string;
    content: string;
    selected: string | null;
    correct_option?: string;
    explanation?: string;
    is_correct: boolean;
    earned_points: number;
    max_points: number;
  }>;
}

export default function TakeExamPage() {
  const dialog = useDialog();
  const params = useParams();
  const code = String(params.code);

  const [exam, setExam] = useState<ExamInfo | null>(null);
  const [rawQuestions, setRawQuestions] = useState<ExamQuestion[]>([]);
  const [questions, setQuestions] = useState<PreparedExamQuestion<ExamQuestion>[]>([]);
  const [attemptInfo, setAttemptInfo] = useState<AttemptInfo | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [studentName, setStudentName] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<GradedResult | null>(null);

  const startTimeRef = useRef<number>(0);
  const hasSubmittedRef = useRef<boolean>(false);

  const assets = useMemo<Record<string, AssetItem>>(() => {
    if (!exam?.assets_json) return {};
    try {
      return JSON.parse(exam.assets_json);
    } catch {
      return {};
    }
  }, [exam?.assets_json]);

  useEffect(() => {
    Promise.all([
      fetch(`/api/exams/code/${code}`).then(async (r) => ({ ok: r.ok, data: await r.json() })),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([examRes, authRes]) => {
      if (!examRes.ok) {
        setNotFound(true);
        return;
      }
      setExam(examRes.data.exam);
      const fetchedQuestions: ExamQuestion[] = examRes.data.questions || [];
      setRawQuestions(fetchedQuestions);
      setQuestions(
        prepareExamQuestions(fetchedQuestions, Boolean(examRes.data.exam.shuffle_questions))
      );
      if (examRes.data.attempt_info) {
        setAttemptInfo(examRes.data.attempt_info);
      }
      setSecondsLeft((examRes.data.exam.duration_minutes || 15) * 60);
      if (examRes.data.exam.classroom_name) {
        setStudentClass(examRes.data.exam.classroom_name);
      }
      if (authRes?.user?.name) {
        setStudentName(authRes.user.name);
        setIsLoggedIn(true);
      }
    });
  }, [code]);

  const submitExam = useCallback(async () => {
    if (hasSubmittedRef.current || !exam) return;
    hasSubmittedRef.current = true;
    setSubmitting(true);

    const elapsed = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
    const res = await fetch(`/api/exams/code/${code}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        student_name: studentName,
        student_class: studentClass,
        answers,
        duration_seconds: elapsed,
      }),
    });
    const data = await res.json();
    setSubmitting(false);
    if (res.ok) {
      setResult(data);
      if (data.attempt_info) {
        setAttemptInfo(data.attempt_info);
      }
    } else {
      hasSubmittedRef.current = false;
      await dialog.alert({
        title: "Nộp bài thất bại",
        message: data.error || "Lỗi khi nộp bài.",
        variant: "error",
      });
    }
  }, [answers, code, dialog, exam, studentClass, studentName]);

  useEffect(() => {
    if (!started || result) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          submitExam();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [started, result, submitExam]);

  function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (!studentName.trim() || attemptInfo?.is_locked) return;
    startTimeRef.current = Date.now();
    setStarted(true);
  }

  function handleRetake() {
    if (!exam || attemptInfo?.is_locked) return;
    hasSubmittedRef.current = false;
    setAnswers({});
    setResult(null);
    setQuestions(prepareExamQuestions(rawQuestions, Boolean(exam.shuffle_questions)));
    setSecondsLeft((exam.duration_minutes || 15) * 60);
    startTimeRef.current = Date.now();
    setStarted(true);
  }

  function formatTimer(secs: number) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function setTfAnswer(qId: number, subIdx: number, val: "Đ" | "S") {
    setAnswers((prev) => {
      const current = (prev[String(qId)] || ",,,").split(",");
      while (current.length < 4) current.push("");
      current[subIdx] = val;
      return { ...prev, [String(qId)]: current.join(",") };
    });
  }

  function isQuestionAnswered(q: ExamQuestion): boolean {
    const val = answers[String(q.id)];
    if (!val) return false;
    if (q.question_type === "true_false") {
      return val.split(",").some((s) => s === "Đ" || s === "S");
    }
    return val.trim().length > 0;
  }

  if (notFound) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#f4f6fa]">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-sm border border-slate-200">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-800">Không tìm thấy đề thi</h1>
          <p className="text-sm text-slate-500 mt-1 mb-5">
            Mã đề thi <strong>{code}</strong> không tồn tại hoặc đã bị xóa.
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

  if (!exam) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6fa] text-slate-500 text-sm">
        Đang tải đề thi...
      </div>
    );
  }

  // Result View
  if (result) {
    return (
      <div className="min-h-screen bg-[#f4f6fa] py-8 px-4">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h1 className="text-2xl font-bold text-slate-800">Đã nộp bài thành công!</h1>
            <p className="text-sm text-slate-500 mt-1">
              {exam.title} · Thí sinh: <strong>{result.submission.student_name}</strong>
            </p>

            {result.show_answers ? (
              <div className="grid grid-cols-3 gap-4 mt-6 max-w-lg mx-auto">
                <div className="p-4 rounded-2xl bg-blue-50 border border-blue-100">
                  <div className="text-xs text-blue-700 font-medium">Điểm số</div>
                  <div className="text-3xl font-extrabold text-blue-700 mt-1">
                    {result.submission.score}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-100">
                  <div className="text-xs text-emerald-700 font-medium">Đúng trọn vẹn</div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1">
                    {result.submission.correct_count}/{result.submission.total_questions}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-600 font-medium">Thời gian làm</div>
                  <div className="text-base font-bold text-slate-800 mt-2">
                    {formatDuration(result.submission.duration_seconds)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 max-w-lg mx-auto p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-2">
                <div className="inline-flex items-center gap-2 font-bold text-sm">
                  <EyeOff className="w-4 h-4 text-amber-700" />
                  <span>Giáo viên đang ẩn điểm và đáp án</span>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  Bài làm của bạn đã được ghi nhận (thời gian làm:{" "}
                  <strong>{formatDuration(result.submission.duration_seconds)}</strong>). Khi giáo
                  viên bật công bố kết quả, điểm số và đáp án chi tiết sẽ hiển thị trong mục{" "}
                  <strong>Lịch sử điểm thi</strong> tại trang Học sinh.
                </p>
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {result.attempt_info && !result.attempt_info.is_locked && rawQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-sm font-semibold transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    Làm lại
                    {result.attempt_info.remaining_attempts !== null
                      ? ` (còn ${result.attempt_info.remaining_attempts} lượt)`
                      : ""}
                  </span>
                </button>
              )}
              <Link
                href="/student"
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
              >
                Về trang Học sinh
              </Link>
            </div>
            {result.attempt_info && (
              <div className="mt-3 text-xs text-slate-500">
                {result.attempt_info.max_attempts > 0 ? (
                  result.attempt_info.is_locked ? (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                      <Lock className="w-3.5 h-3.5" />
                      Đã sử dụng hết {result.attempt_info.attempts_used}/
                      {result.attempt_info.max_attempts} lần nộp cho phép.
                    </span>
                  ) : (
                    <span>
                      Đã nộp {result.attempt_info.attempts_used}/{result.attempt_info.max_attempts}{" "}
                      lần
                    </span>
                  )
                ) : (
                  <span>Đã nộp {result.attempt_info.attempts_used} lần (không giới hạn lượt)</span>
                )}
              </div>
            )}
          </div>

          {result.show_answers && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <h2 className="font-bold text-slate-800">Chi tiết bài làm &amp; Hướng dẫn giải</h2>
              <div className="space-y-3">
                {(() => {
                  const qById = new Map(questions.map((q) => [q.id, q]));
                  const orderedBreakdown = [...result.breakdown].sort((a, b) => {
                    const da = qById.get(a.question_id)?.display_index ?? a.order_index;
                    const db = qById.get(b.question_id)?.display_index ?? b.order_index;
                    return da - db;
                  });
                  return orderedBreakdown.map((item) => {
                    const pq = qById.get(item.question_id);
                    const displayNum = pq?.display_index ?? item.order_index;
                    const displaySelected = pq
                      ? mapCanonicalAnswerToDisplay(pq, item.selected)
                      : item.selected;
                    const displayCorrect =
                      pq && item.correct_option
                        ? mapCanonicalAnswerToDisplay(pq, item.correct_option)
                        : item.correct_option;

                    return (
                      <div
                        key={item.question_id}
                        className={`p-4 rounded-xl border ${
                          item.is_correct
                            ? "border-emerald-200 bg-emerald-50/40"
                            : item.earned_points > 0
                            ? "border-amber-200 bg-amber-50/40"
                            : "border-red-200 bg-red-50/40"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-800">
                            <span className="text-blue-700 mr-1.5">
                              Câu {displayNum} (Phần {item.part}):
                            </span>
                            <AzotaRichText text={item.content} assets={assets} />
                          </div>
                          {item.is_correct ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          ) : (
                            <XCircle className="w-5 h-5 text-red-500 shrink-0" />
                          )}
                        </div>
                        <div className="mt-2 text-xs flex flex-wrap gap-4">
                          <span>
                            Bạn trả lời:{" "}
                            <strong
                              className={item.is_correct ? "text-emerald-700" : "text-red-600"}
                            >
                              {displaySelected || "Bỏ trống"}
                            </strong>
                          </span>
                          {displayCorrect && (
                            <span>
                              Đáp án đúng:{" "}
                              <strong className="text-emerald-700">{displayCorrect}</strong>
                            </span>
                          )}
                          <span className="text-slate-500">
                            (+{item.earned_points}/{item.max_points}đ)
                          </span>
                        </div>
                        {item.explanation && (
                          <div className="mt-3 pt-2 border-t border-slate-200/70 text-xs text-slate-600">
                            <div className="font-bold text-amber-700 mb-1">Hướng dẫn giải:</div>
                            <AzotaRichText text={item.explanation} assets={assets} />
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Pre-start Info Screen
  if (!started) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#172554] via-[#1e40af] to-[#2563eb] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
          <div className="p-6 bg-blue-50/70 border-b border-blue-100">
            <div className="flex items-center gap-2 text-blue-700 text-xs font-bold uppercase tracking-wider mb-2">
              <GraduationCap className="w-4 h-4" />
              <span>TPEdu · Phòng thi trực tuyến</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900">{exam.title}</h1>
            {exam.description && (
              <p className="text-sm text-slate-600 mt-1.5">{exam.description}</p>
            )}
            <div className="flex flex-wrap gap-3 mt-4 text-xs font-medium text-slate-600">
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                ⏱ Thời gian: <strong>{exam.duration_minutes} phút</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                📝 Số câu: <strong>{exam.question_count ?? questions.length} câu</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                👩‍🏫 GV: <strong>{exam.teacher_name}</strong>
              </span>
              {attemptInfo && (
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                  🔁 Lượt nộp:{" "}
                  <strong>
                    {attemptInfo.max_attempts > 0
                      ? `${attemptInfo.attempts_used}/${attemptInfo.max_attempts} lần`
                      : "Không giới hạn"}
                  </strong>
                </span>
              )}
              {Boolean(exam.shuffle_questions) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 font-semibold">
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Trộn câu hỏi &amp; đáp án</span>
                </span>
              )}
            </div>
          </div>

          {attemptInfo?.is_locked ? (
            <div className="p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Đề thi đã bị khóa với tài khoản của bạn
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Bạn đã nộp bài đủ{" "}
                  <strong>
                    {attemptInfo.attempts_used}/{attemptInfo.max_attempts} lần
                  </strong>{" "}
                  cho phép.
                </p>
              </div>
              <Link
                href="/student"
                className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Về trang Học sinh</span>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleStart} className="p-6 space-y-4">
            {isLoggedIn ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-sm">
                <div>
                  <div className="text-xs text-slate-500">Thí sinh dự thi</div>
                  <div className="font-bold text-slate-800 mt-0.5">{studentName}</div>
                </div>
                {studentClass && (
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">
                    Lớp: {studentClass}
                  </span>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Họ và tên học sinh *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Nhập họ và tên của bạn"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Lớp (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    placeholder="VD: 12A1"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </>
            )}
            <button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-xl text-sm shadow-md shadow-blue-600/20 transition cursor-pointer"
            >
              Bắt đầu làm bài
            </button>
          </form>
          )}
        </div>
      </div>
    );
  }

  // Active Exam Runner
  const answeredCount = questions.filter(isQuestionAnswered).length;

  return (
    <div className="min-h-screen bg-[#f4f6fa] pb-12">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-bold text-slate-800 text-sm sm:text-base truncate">
              {exam.title}
            </h1>
            <div className="text-xs text-slate-500 truncate">
              Thí sinh: {studentName} {studentClass ? `· ${studentClass}` : ""}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono font-bold text-sm ${
                secondsLeft <= 60
                  ? "bg-red-50 text-red-600 border border-red-200"
                  : "bg-blue-50 text-blue-700 border border-blue-200"
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatTimer(secondsLeft)}</span>
            </div>

            <button
              disabled={submitting}
              onClick={async () => {
                const ok = await dialog.confirm({
                  title: "Xác nhận nộp bài",
                  message: `Bạn đã trả lời ${answeredCount}/${questions.length} câu. Bạn có chắc muốn nộp bài ngay bây giờ không?`,
                  confirmText: "Nộp bài",
                  cancelText: "Làm tiếp",
                  variant: "primary",
                });
                if (ok) {
                  submitExam();
                }
              }}
              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2 rounded-xl shadow-sm transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? "Đang chấm..." : "Nộp bài"}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 pt-6 grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-9 space-y-4">
          {questions.map((q) => {
            const qType = q.question_type || "multiple_choice";
            const chosen = answers[String(q.id)] || "";

            return (
              <div
                key={q.id}
                id={`q-${q.display_index}`}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 scroll-mt-20"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700">
                    Câu {q.display_index} · Phần {q.part || "I"}
                  </span>
                  <span className="text-[11px] text-slate-400 font-medium">
                    {qType === "true_false"
                      ? "Đúng / Sai"
                      : qType === "short_answer"
                      ? "Trả lời ngắn"
                      : "Trắc nghiệm"}
                  </span>
                </div>

                <div className="font-semibold text-slate-800 mb-4 leading-relaxed text-sm sm:text-base">
                  <AzotaRichText text={q.content} assets={assets} />
                </div>

                {qType === "multiple_choice" && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {q.display_options.map((opt) => {
                      const active = chosen === opt.originalKey;
                      return (
                        <button
                          key={opt.displayKey}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [String(q.id)]: opt.originalKey,
                            }))
                          }
                          className={`text-left p-3.5 rounded-xl border transition flex items-start gap-3 cursor-pointer ${
                            active
                              ? "border-blue-600 bg-blue-50/90 text-blue-900 ring-1 ring-blue-600"
                              : "border-slate-200 hover:border-blue-300 hover:bg-slate-50 text-slate-700"
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                              active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {opt.displayKey}
                          </span>
                          <span className="text-sm pt-0.5">
                            <AzotaRichText text={opt.text} assets={assets} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {qType === "true_false" && (
                  <div className="space-y-2.5">
                    {q.display_tf_options.map((opt) => {
                      const tfParts = chosen.split(",");
                      const curVal = tfParts[opt.originalIdx] || "";
                      return (
                        <div
                          key={opt.displayIdx}
                          className="p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="text-sm text-slate-800 flex-1">
                            <strong className="text-blue-700 mr-1.5">{opt.label}</strong>
                            <AzotaRichText text={opt.text} assets={assets} />
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setTfAnswer(q.id, opt.originalIdx, "Đ")}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                curVal === "Đ"
                                  ? "bg-emerald-600 border-emerald-600 text-white"
                                  : "bg-white border-slate-200 text-slate-600 hover:border-emerald-400"
                              }`}
                            >
                              Đúng
                            </button>
                            <button
                              type="button"
                              onClick={() => setTfAnswer(q.id, opt.originalIdx, "S")}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                curVal === "S"
                                  ? "bg-rose-600 border-rose-600 text-white"
                                  : "bg-white border-slate-200 text-slate-600 hover:border-rose-400"
                              }`}
                            >
                              Sai
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {qType === "short_answer" && (
                  <div className="max-w-xs">
                    <label className="block text-xs font-medium text-slate-500 mb-1.5">
                      Nhập đáp án của bạn:
                    </label>
                    <input
                      type="text"
                      value={chosen}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [String(q.id)]: e.target.value }))
                      }
                      placeholder="VD: 26 hoặc 68,4"
                      className="w-full px-4 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Question Palette */}
        <aside className="lg:col-span-3">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sticky top-22">
            <div className="font-bold text-sm text-slate-800 mb-1">Phiếu trả lời</div>
            <div className="text-xs text-slate-500 mb-4">
              Đã làm {answeredCount}/{questions.length} câu
            </div>

            <div className="grid grid-cols-5 gap-2">
              {questions.map((q) => {
                const done = isQuestionAnswered(q);
                return (
                  <a
                    key={q.id}
                    href={`#q-${q.display_index}`}
                    className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center border transition ${
                      done
                        ? "bg-blue-600 border-blue-600 text-white"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-400"
                    }`}
                  >
                    {q.display_index}
                  </a>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

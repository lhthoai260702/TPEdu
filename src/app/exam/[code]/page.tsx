"use client";

import { memo, useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import AzotaRichText, { AssetItem } from "@/components/AzotaRichText";
import ExamReviewList, { type ReviewBreakdownItem } from "@/components/ExamReviewList";
import { useDialog } from "@/components/DialogProvider";
import { formatDateTime, formatDuration } from "@/lib/utils";
import {
  prepareExamQuestions,
  mapCanonicalAnswerToDisplay,
  parseShuffleParts,
  PreparedExamQuestion,
} from "@/lib/exam-shuffle";
import { groupQuestionsByContext } from "@/lib/azota-markup";
import {
  Clock,
  CheckCircle2,
  XCircle,
  Send,
  AlertCircle,
  ArrowLeft,
  EyeOff,
  Shuffle,
  Lock,
  RotateCcw,
  LayoutGrid,
  X,
  ChevronRight,
} from "lucide-react";

interface ExamInfo {
  id: number;
  title: string;
  description: string;
  duration_minutes: number;
  share_code: string;
  show_answers: number;
  shuffle_questions?: number;
  shuffle_parts_json?: string;
  max_attempts?: number;
  start_time?: string;
  is_not_started?: boolean;
  due_date?: string;
  is_expired?: boolean;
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
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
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
  show_score?: boolean;
  show_answers: boolean;
  answers_unlock_at?: string | null;
  attempt_info?: AttemptInfo;
  breakdown: Array<{
    question_id: number;
    order_index: number;
    part: string;
    question_type: string;
    content: string;
    option_a?: string;
    option_b?: string;
    option_c?: string;
    option_d?: string;
    selected: string | null;
    correct_option?: string;
    explanation?: string;
    is_correct: boolean;
    earned_points: number;
    max_points: number;
  }>;
}

const ExamCountdown = memo(function ExamCountdown({
  initialSeconds,
  active,
  onExpire,
}: {
  initialSeconds: number;
  active: boolean;
  onExpire: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    setSecondsLeft(initialSeconds);
  }, [initialSeconds]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          onExpireRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  return (
    <div
      className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl font-mono font-bold text-xs sm:text-sm ${
        secondsLeft <= 60
          ? "bg-red-50 text-red-600 border border-red-200 animate-pulse"
          : "bg-blue-50 text-blue-700 border border-blue-200"
      }`}
    >
      <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
      <span>{formatted}</span>
    </div>
  );
});

export default function TakeExamPage() {
  const dialog = useDialog();
  const params = useParams();
  const code = String(params.code);

  const [exam, setExam] = useState<ExamInfo | null>(null);
  const [rawQuestions, setRawQuestions] = useState<ExamQuestion[]>([]);
  const [questions, setQuestions] = useState<PreparedExamQuestion<ExamQuestion>[]>([]);
  const [attemptInfo, setAttemptInfo] = useState<AttemptInfo | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<{
    id: number;
    started_at: number;
    expires_at: number;
    remaining_seconds: number;
  } | null>(null);
  const [currentAttemptId, setCurrentAttemptId] = useState<number | null>(null);
  const [restoredDraftCount, setRestoredDraftCount] = useState(0);
  const [notFound, setNotFound] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [forbiddenMessage, setForbiddenMessage] = useState("");
  const [starting, setStarting] = useState(false);

  const [studentName, setStudentName] = useState("");
  const [studentClass, setStudentClass] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [initialSeconds, setInitialSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<GradedResult | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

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
      fetch(`/api/exams/code/${code}`).then(async (r) => ({
        ok: r.ok,
        status: r.status,
        data: await r.json(),
      })),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([examRes, authRes]) => {
      if (examRes.status === 401) {
        setAuthRequired(true);
        return;
      }
      if (examRes.status === 403) {
        setForbiddenMessage(
          examRes.data?.error || "Bạn không thuộc lớp học được giao đề thi này."
        );
        return;
      }
      if (!examRes.ok) {
        setNotFound(true);
        return;
      }
      setExam(examRes.data.exam);
      const fetchedQuestions: ExamQuestion[] = examRes.data.questions || [];
      setRawQuestions(fetchedQuestions);
      setQuestions(
        prepareExamQuestions(
          fetchedQuestions,
          Boolean(examRes.data.exam.shuffle_questions),
          Math.random,
          parseShuffleParts(examRes.data.exam.shuffle_parts_json)
        )
      );
      if (examRes.data.attempt_info) {
        setAttemptInfo(examRes.data.attempt_info);
      }
      if (examRes.data.active_attempt) {
        setActiveAttempt(examRes.data.active_attempt);
      }
      setInitialSeconds((examRes.data.exam.duration_minutes || 15) * 60);
      if (examRes.data.exam.classroom_name) {
        setStudentClass(examRes.data.exam.classroom_name);
      }
      if (authRes?.user?.name) {
        setStudentName(authRes.user.name);
        setIsLoggedIn(true);
      }
    });
  }, [code]);

  const getDraftKey = useCallback(
    (attemptId: number) => `tpedu_exam_draft_${code.toUpperCase()}_${attemptId}`,
    [code]
  );

  // Feature 1: Auto-save answers draft to localStorage (debounced to avoid blocking typing)
  useEffect(() => {
    if (!started || result || !currentAttemptId) return;
    const draftKey = getDraftKey(currentAttemptId);
    const timeoutId = window.setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(answers));
      } catch {
        // ignore storage quota errors
      }
    }, 400);
    return () => window.clearTimeout(timeoutId);
  }, [answers, started, result, currentAttemptId, getDraftKey]);

  // Feature 1b: Periodically sync draft answers to the server (every 25–33s, only when changed)
  // so the server can auto-grade the student's work if time expires while offline or during an outage.
  const latestAnswersRef = useRef<Record<string, string>>(answers);
  const lastSyncedJsonRef = useRef<string>("");

  useEffect(() => {
    latestAnswersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    if (!started || result || !currentAttemptId) return;

    const syncDraftToServer = (useKeepalive = false) => {
      if (hasSubmittedRef.current) return;
      const currentAnswers = latestAnswersRef.current;
      const serialized = JSON.stringify(currentAnswers);
      if (serialized === lastSyncedJsonRef.current) return;
      // Don't bother syncing an empty draft before student answers anything
      if (Object.keys(currentAnswers).length === 0) return;

      const body = JSON.stringify({
        attempt_id: currentAttemptId,
        answers: currentAnswers,
        student_class: studentClass,
      });

      fetch(`/api/exams/code/${code}/draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: useKeepalive,
      })
        .then((res) => {
          if (res.ok) {
            lastSyncedJsonRef.current = serialized;
          }
        })
        .catch(() => {
          // Ignore transient network errors; next interval will retry
        });
    };

    // Spread sync intervals across 25–33s so 30+ students don't hit the server together
    const intervalMs = 25000 + Math.floor(Math.random() * 8000);
    const intervalId = window.setInterval(() => syncDraftToServer(false), intervalMs);

    const handleVisibility = () => {
      if (document.hidden) syncDraftToServer(true);
    };
    const handlePageHide = () => syncDraftToServer(true);

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [started, result, currentAttemptId, code, studentClass]);

  // Feature 2: Warn student before closing tab / refreshing / leaving during active exam
  useEffect(() => {
    if (!started || result) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [started, result]);

  const submitExam = useCallback(
    async (options?: { isAuto?: boolean }) => {
      if (hasSubmittedRef.current || !exam) return;
      hasSubmittedRef.current = true;
      setSubmitting(true);

      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

      try {
        // Spread auto-submits across 0–3.5s when timer expires so 30+ students don't burst the same millisecond
        if (options?.isAuto) {
          const jitterMs = Math.floor(Math.random() * 3500);
          await sleep(jitterMs);
        }

        const elapsed = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const payload = JSON.stringify({
          student_name: studentName,
          student_class: studentClass,
          answers,
          duration_seconds: elapsed,
        });

        const maxAttempts = 3;
        let lastError = "Hệ thống đang bận, vui lòng bấm Nộp bài lại.";

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            const res = await fetch(`/api/exams/code/${code}/submit`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: payload,
            });

            const text = await res.text();
            let data: Record<string, unknown> = {};
            try {
              data = text ? JSON.parse(text) : {};
            } catch {
              data = {};
            }

            if (res.ok) {
              if (currentAttemptId) {
                try {
                  localStorage.removeItem(getDraftKey(currentAttemptId));
                } catch {
                  // ignore
                }
              }
              setActiveAttempt(null);
              setCurrentAttemptId(null);
              setResult(data as unknown as GradedResult);
              if (data.attempt_info) {
                setAttemptInfo(data.attempt_info as AttemptInfo);
              }
              return;
            }

            // Retry transient 5xx / Cloudflare 1102 / 429 errors automatically
            const isTransient = res.status >= 500 || res.status === 429;
            lastError =
              typeof data.error === "string" && data.error
                ? data.error
                : isTransient
                ? "Máy chủ đang quá tải tạm thời. Vui lòng thử nộp lại."
                : "Lỗi khi nộp bài.";

            if (!isTransient || attempt === maxAttempts) {
              break;
            }
          } catch {
            lastError = "Mất kết nối mạng tạm thời khi nộp bài. Vui lòng thử lại.";
            if (attempt === maxAttempts) break;
          }

          await sleep(800 * attempt + Math.floor(Math.random() * 700));
        }

        hasSubmittedRef.current = false;
        await dialog.alert({
          title: "Nộp bài thất bại",
          message: lastError,
          variant: "error",
        });
      } finally {
        setSubmitting(false);
      }
    },
    [answers, code, currentAttemptId, dialog, exam, getDraftKey, studentClass, studentName]
  );

  const submitExamRef = useRef(submitExam);
  useEffect(() => {
    submitExamRef.current = submitExam;
  }, [submitExam]);

  const handleTimerExpire = useCallback(() => {
    submitExamRef.current({ isAuto: true });
  }, []);

  async function beginExamAttempt(): Promise<boolean> {
    if (!exam || attemptInfo?.is_locked || starting) return false;
    setStarting(true);
    try {
      let res: Response | null = null;
      let data: Record<string, unknown> = {};
      for (let attempt = 1; attempt <= 2; attempt++) {
        res = await fetch(`/api/exams/code/${code}/start`, { method: "POST" });
        const text = await res.text();
        try {
          data = text ? JSON.parse(text) : {};
        } catch {
          data = {};
        }
        if (res.ok || res.status < 500 || attempt === 2) break;
        await new Promise((r) => setTimeout(r, 700 + Math.floor(Math.random() * 600)));
      }
      if (!res || !res.ok) {
        await dialog.alert({
          title: "Không thể bắt đầu làm bài",
          message:
            (typeof data.error === "string" && data.error) ||
            "Máy chủ đang bận, vui lòng bấm thử lại.",
          variant: "error",
        });
        return false;
      }
      const fetchedQuestions: ExamQuestion[] = Array.isArray(data.questions)
        ? (data.questions as ExamQuestion[])
        : [];
      setRawQuestions(fetchedQuestions);
      setQuestions(
        prepareExamQuestions(
          fetchedQuestions,
          Boolean(exam.shuffle_questions),
          Math.random,
          parseShuffleParts(exam.shuffle_parts_json)
        )
      );
      const attemptObj = data.attempt as
        | {
            id?: number;
            started_at?: number;
            expires_at?: number;
            remaining_seconds?: number;
            draft_answers?: Record<string, string> | null;
          }
        | undefined;
      const attemptId = Number(attemptObj?.id) || null;
      setCurrentAttemptId(attemptId);

      // Restore draft answers: merge server draft & localStorage draft (local wins if newer/richer)
      let restoredAnswers: Record<string, string> = {};
      const serverDraft =
        attemptObj?.draft_answers && typeof attemptObj.draft_answers === "object"
          ? attemptObj.draft_answers
          : null;
      if (serverDraft) {
        restoredAnswers = { ...serverDraft };
        lastSyncedJsonRef.current = JSON.stringify(serverDraft);
      } else {
        lastSyncedJsonRef.current = "";
      }
      if (attemptId) {
        try {
          const rawDraft = localStorage.getItem(getDraftKey(attemptId));
          if (rawDraft) {
            const parsed = JSON.parse(rawDraft);
            if (parsed && typeof parsed === "object") {
              restoredAnswers = { ...restoredAnswers, ...(parsed as Record<string, string>) };
            }
          }
        } catch {
          // ignore
        }
      }
      setAnswers(restoredAnswers);
      setRestoredDraftCount(
        Object.values(restoredAnswers).filter((v) => typeof v === "string" && v.trim().length > 0)
          .length
      );

      const remaining = Number(attemptObj?.remaining_seconds);
      setInitialSeconds(
        Number.isFinite(remaining) && remaining > 0
          ? remaining
          : (exam.duration_minutes || 15) * 60
      );
      startTimeRef.current = Date.now();
      return true;
    } catch {
      await dialog.alert({
        title: "Lỗi kết nối",
        message: "Không thể kết nối máy chủ để bắt đầu làm bài.",
        variant: "error",
      });
      return false;
    } finally {
      setStarting(false);
    }
  }

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (!studentName.trim() || attemptInfo?.is_locked) return;
    const ok = await beginExamAttempt();
    if (ok) {
      setStarted(true);
    }
  }

  async function handleRetake() {
    if (!exam || attemptInfo?.is_locked) return;
    const ok = await beginExamAttempt();
    if (!ok) return;
    hasSubmittedRef.current = false;
    setResult(null);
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

  function getQuestionMissingSubCount(q: PreparedExamQuestion<ExamQuestion>): number {
    const val = answers[String(q.id)] || "";
    if (q.question_type === "true_false") {
      const totalSubs = q.display_tf_options.length || 4;
      const parts = val.split(",");
      let answeredSubs = 0;
      for (const opt of q.display_tf_options) {
        const cur = parts[opt.originalIdx];
        if (cur === "Đ" || cur === "S") answeredSubs++;
      }
      return Math.max(0, totalSubs - answeredSubs);
    }
    return val.trim().length > 0 ? 0 : 1;
  }

  function isQuestionAnswered(q: PreparedExamQuestion<ExamQuestion>): boolean {
    return getQuestionMissingSubCount(q) === 0;
  }

  if (authRequired) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#f4f6fa]">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-sm border border-slate-200">
          <Lock className="w-12 h-12 text-blue-600 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-800">Yêu cầu đăng nhập</h1>
          <p className="text-sm text-slate-500 mt-1 mb-5">
            Vui lòng đăng nhập tài khoản học sinh để làm đề thi <strong>{code}</strong>.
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
          <Lock className="w-12 h-12 text-amber-500 mx-auto mb-3" />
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
      <div className="min-h-screen bg-[#f4f6fa] py-5 sm:py-8 px-3 sm:px-4">
        <div className="max-w-3xl mx-auto space-y-5 sm:space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-8 text-center">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3 sm:mb-4">
              <CheckCircle2 className="w-8 h-8 sm:w-9 sm:h-9" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-800">Đã nộp bài thành công!</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 break-words">
              {exam.title} · Thí sinh: <strong>{result.submission.student_name}</strong>
            </p>

            {result.show_score ?? result.show_answers ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4 mt-5 sm:mt-6 max-w-lg mx-auto">
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-blue-50 border border-blue-100">
                    <div className="text-xs text-blue-700 font-medium">Điểm số</div>
                    <div className="text-2xl sm:text-3xl font-extrabold text-blue-700 mt-1">
                      {result.submission.score}
                    </div>
                  </div>
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50 border border-emerald-100">
                    <div className="text-xs text-emerald-700 font-medium">Đúng trọn vẹn</div>
                    <div className="text-xl sm:text-2xl font-bold text-emerald-700 mt-1">
                      {result.submission.correct_count}/{result.submission.total_questions}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-600 font-medium">Thời gian làm</div>
                    <div className="text-sm sm:text-base font-bold text-slate-800 mt-1 sm:mt-2">
                      {formatDuration(result.submission.duration_seconds)}
                    </div>
                  </div>
                </div>
                {!result.show_answers && (
                  <div className="mt-4 max-w-lg mx-auto px-4 py-3 rounded-xl bg-blue-50/70 border border-blue-200/80 text-blue-900 text-xs flex items-center justify-center gap-2">
                    <EyeOff className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>
                      {result.answers_unlock_at ? (
                        <>
                          Đáp án &amp; hướng dẫn giải sẽ tự động mở sau{" "}
                          <strong>{formatDateTime(result.answers_unlock_at)}</strong>. Bạn có thể
                          xem lại trong mục <strong>Lịch sử điểm thi</strong> tại trang Học sinh.
                        </>
                      ) : (
                        "Giáo viên chỉ công bố điểm số và đang ẩn đáp án, hướng dẫn giải cho đề thi này."
                      )}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="mt-5 sm:mt-6 max-w-lg mx-auto p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-2">
                <div className="inline-flex items-center gap-2 font-bold text-sm">
                  <EyeOff className="w-4 h-4 text-amber-700 shrink-0" />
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

            <div className="mt-5 sm:mt-6 flex flex-col sm:flex-row flex-wrap justify-center gap-2.5 sm:gap-3">
              {result.attempt_info && !result.attempt_info.is_locked && rawQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-3 sm:py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-sm font-semibold transition cursor-pointer"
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
                className="inline-flex items-center justify-center px-5 py-3 sm:py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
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
            (() => {
              const qById = new Map(questions.map((q) => [q.id, q]));
              const orderedBreakdown: ReviewBreakdownItem[] = [...result.breakdown]
                .sort((a, b) => {
                  const da = qById.get(a.question_id)?.display_index ?? a.order_index;
                  const db = qById.get(b.question_id)?.display_index ?? b.order_index;
                  return da - db;
                })
                .map((item) => {
                  const pq = qById.get(item.question_id);
                  const displayNum = pq?.display_index ?? item.order_index;
                  const displaySelected = pq
                    ? mapCanonicalAnswerToDisplay(pq, item.selected)
                    : item.selected;
                  const displayCorrect =
                    pq && item.correct_option
                      ? mapCanonicalAnswerToDisplay(pq, item.correct_option)
                      : item.correct_option;

                  let optA = item.option_a;
                  let optB = item.option_b;
                  let optC = item.option_c;
                  let optD = item.option_d;
                  if (pq && item.question_type === "multiple_choice" && pq.display_options.length > 0) {
                    optA = pq.display_options.find((o) => o.displayKey === "A")?.text ?? optA;
                    optB = pq.display_options.find((o) => o.displayKey === "B")?.text ?? optB;
                    optC = pq.display_options.find((o) => o.displayKey === "C")?.text ?? optC;
                    optD = pq.display_options.find((o) => o.displayKey === "D")?.text ?? optD;
                  } else if (
                    pq &&
                    item.question_type === "true_false" &&
                    pq.display_tf_options.length > 0
                  ) {
                    optA = pq.display_tf_options[0]?.text ?? optA;
                    optB = pq.display_tf_options[1]?.text ?? optB;
                    optC = pq.display_tf_options[2]?.text ?? optC;
                    optD = pq.display_tf_options[3]?.text ?? optD;
                  }

                  return {
                    ...item,
                    display_index: displayNum,
                    option_a: optA,
                    option_b: optB,
                    option_c: optC,
                    option_d: optD,
                    selected: displaySelected,
                    correct_option: displayCorrect ?? undefined,
                  };
                });

              return <ExamReviewList items={orderedBreakdown} assets={assets} />;
            })()
          )}
        </div>
      </div>
    );
  }

  // Pre-start Info Screen
  if (!started) {
    return (
      <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center p-3 sm:p-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm max-w-lg w-full overflow-hidden">
          <div className="p-5 sm:p-6 bg-blue-50/70 border-b border-blue-100">
            <div className="flex items-center gap-2 text-blue-700 text-xs font-bold uppercase tracking-wider mb-2">
              <img
                src="/school-logo.png"
                alt="Logo Trường THCS và THPT Tân Phước"
                className="w-5 h-5 object-contain shrink-0"
              />
              <span>TPEdu · Phòng thi trực tuyến</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 break-words">{exam.title}</h1>
            {exam.description && (
              <p className="text-sm text-slate-600 mt-1.5 break-words">{exam.description}</p>
            )}
            <div className="flex flex-wrap gap-2 sm:gap-3 mt-4 text-xs font-medium text-slate-600">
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
              {exam.start_time && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700">
                  🕒 Mở lúc: <strong>{formatDateTime(exam.start_time)}</strong>
                </span>
              )}
              {exam.due_date && (
                <span
                  className={`px-2.5 py-1 rounded-lg border ${
                    exam.is_expired
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-rose-50 border-rose-200 text-rose-700"
                  }`}
                >
                  📅 Hạn nộp: <strong>{formatDateTime(exam.due_date)}</strong>
                </span>
              )}
              {Boolean(exam.shuffle_questions) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-semibold">
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>
                    {(() => {
                      const parts = parseShuffleParts(exam.shuffle_parts_json);
                      return parts && parts.length > 0
                        ? `Trộn câu hỏi & đáp án (Phần ${parts.join(", ")})`
                        : "Trộn câu hỏi & đáp án";
                    })()}
                  </span>
                </span>
              )}
            </div>
          </div>

          {exam.is_not_started ? (
            <div className="p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Đề thi chưa đến thời gian mở
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Đề thi sẽ tự động mở vào lúc{" "}
                  <strong>{formatDateTime(exam.start_time)}</strong>. Vui lòng quay lại khi đến giờ làm bài.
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
          ) : exam.is_expired ? (
            <div className="p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 border border-red-200 flex items-center justify-center mx-auto">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Đề thi đã quá hạn thực hiện
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Hạn chót là <strong>{formatDateTime(exam.due_date)}</strong>. Bạn không thể làm hoặc nộp bài cho đề thi này nữa.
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
          ) : attemptInfo?.is_locked ? (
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
            <form onSubmit={handleStart} className="p-5 sm:p-6 space-y-4">
            {isLoggedIn ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Thí sinh dự thi</div>
                  <div className="font-bold text-slate-800 mt-0.5 truncate">{studentName}</div>
                </div>
                {studentClass && (
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold shrink-0">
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
                    className="w-full px-3.5 py-3 sm:py-2.5 border border-slate-200 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none"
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
                    className="w-full px-3.5 py-3 sm:py-2.5 border border-slate-200 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </>
            )}
            {activeAttempt && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-amber-800">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Bạn đang có bài làm dở (còn {formatTimer(activeAttempt.remaining_seconds)})
                  </span>
                </div>
                <p className="text-amber-800/90">
                  Thời gian làm bài vẫn đang tiếp tục tính trên hệ thống. Các đáp án bạn đã chọn trên trình duyệt này sẽ tự động được khôi phục khi bấm Tiếp tục.
                </p>
              </div>
            )}
            <button
              type="submit"
              disabled={starting}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-3 rounded-xl text-sm shadow-md shadow-blue-600/20 transition cursor-pointer"
            >
              {starting
                ? "Đang tải đề thi..."
                : activeAttempt
                ? "Tiếp tục làm bài"
                : "Bắt đầu làm bài"}
            </button>
          </form>
          )}
        </div>
      </div>
    );
  }

  // Active Exam Runner
  const answeredCount = questions.filter(isQuestionAnswered).length;
  const firstUnanswered = questions.find((q) => !isQuestionAnswered(q));

  function scrollToQuestion(displayIndex: number) {
    setPaletteOpen(false);
    const el = document.getElementById(`q-${displayIndex}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f6fa] pb-24 lg:pb-12">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="font-bold text-slate-800 text-sm sm:text-base truncate">
              {exam.title}
            </h1>
            <div className="text-[11px] sm:text-xs text-slate-500 truncate">
              {studentName} {studentClass ? `· ${studentClass}` : ""}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <ExamCountdown
              initialSeconds={initialSeconds}
              active={started && !result}
              onExpire={handleTimerExpire}
            />

            <button
              disabled={submitting}
              onClick={async () => {
                const missingQuestions = questions
                  .map((q) => {
                    const missingCount = getQuestionMissingSubCount(q);
                    if (missingCount === 0) return null;
                    if (q.question_type === "true_false") {
                      const totalSubs = q.display_tf_options.length || 4;
                      if (missingCount < totalSubs) {
                        return {
                          displayIndex: q.display_index,
                          label: `Câu ${q.display_index} (thiếu ${missingCount} ý)`,
                        };
                      }
                    }
                    return {
                      displayIndex: q.display_index,
                      label: `Câu ${q.display_index}`,
                    };
                  })
                  .filter(
                    (item): item is { displayIndex: number; label: string } => item !== null
                  );

                if (missingQuestions.length > 0) {
                  const previewLimit = 15;
                  const listed = missingQuestions
                    .slice(0, previewLimit)
                    .map((item) => item.label)
                    .join(", ");
                  const remainingText =
                    missingQuestions.length > previewLimit
                      ? ` và ${missingQuestions.length - previewLimit} câu khác`
                      : "";

                  const ok = await dialog.confirm({
                    title: `Cảnh báo: Còn ${missingQuestions.length} câu chưa làm`,
                    message: `Bạn mới hoàn thành ${answeredCount}/${questions.length} câu.\n\nCòn ${missingQuestions.length} câu chưa làm: ${listed}${remainingText}.\n\nBạn có chắc chắn muốn nộp bài ngay bây giờ không?`,
                    confirmText: "Vẫn nộp bài",
                    cancelText: "Quay lại làm tiếp",
                    variant: "danger",
                  });
                  if (ok) {
                    submitExam();
                  } else {
                    scrollToQuestion(missingQuestions[0].displayIndex);
                  }
                  return;
                }

                const ok = await dialog.confirm({
                  title: "Xác nhận nộp bài",
                  message: `Bạn đã hoàn thành đầy đủ ${questions.length}/${questions.length} câu. Bạn có chắc muốn nộp bài ngay bây giờ không?`,
                  confirmText: "Nộp bài",
                  cancelText: "Kiểm tra lại",
                  variant: "primary",
                });
                if (ok) {
                  submitExam();
                }
              }}
              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold px-3 sm:px-4 py-2 rounded-xl shadow-sm transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{submitting ? "Đang chấm..." : "Nộp bài"}</span>
            </button>
          </div>
        </div>
      </header>

      {restoredDraftCount > 0 && (
        <div className="max-w-6xl mx-auto px-3 sm:px-4 pt-3 sm:pt-4">
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3.5 sm:px-4 py-2.5 text-xs flex items-center justify-between gap-3">
            <span>
              Đã tự động khôi phục <strong>{restoredDraftCount}</strong> câu trả lời từ bản nháp trước đó.
            </span>
            <button
              type="button"
              onClick={() => setRestoredDraftCount(0)}
              className="text-emerald-700 hover:text-emerald-900 font-semibold cursor-pointer shrink-0"
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-3 sm:px-4 pt-4 sm:pt-6 grid lg:grid-cols-12 gap-5 sm:gap-6">
        <div className="lg:col-span-9 space-y-3.5 sm:space-y-4 min-w-0">
          {(() => {
            const grouped = groupQuestionsByContext(questions);
            const PART_META: Record<string, { title: string; subtitle: string; badge: string }> = {
              I: {
                title: "PHẦN I · Trắc nghiệm nhiều phương án lựa chọn",
                subtitle: "Mỗi câu hỏi thí sinh chỉ chọn một phương án đúng nhất.",
                badge: "bg-blue-600 text-white",
              },
              II: {
                title: "PHẦN II · Trắc nghiệm Đúng / Sai",
                subtitle: "Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn Đúng hoặc Sai.",
                badge: "bg-blue-600 text-white",
              },
              III: {
                title: "PHẦN III · Trắc nghiệm trả lời ngắn",
                subtitle: "Điền kết quả số (tối đa 4 ký tự theo phiếu THPT, dùng dấu phẩy hoặc dấu chấm cho phần thập phân).",
                badge: "bg-emerald-600 text-white",
              },
              IV: {
                title: "PHẦN IV · Tự luận",
                subtitle: "Trình bày chi tiết câu trả lời vào ô bên dưới.",
                badge: "bg-amber-600 text-white",
              },
            };

            let lastPartRendered = "";

            const renderShortAnswerBox = (qId: number, chosen: string) => {
              const trimmed = chosen.trim();
              const isShortNumeric =
                trimmed.length > 0 && trimmed.length <= 4 && /^[0-9.,\-+]+$/.test(trimmed);
              const chars = isShortNumeric
                ? Array.from(trimmed.replace(".", ","))
                : [];
              const slots = [0, 1, 2, 3].map((i) => chars[i] ?? "");

              return (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0 sm:max-w-xs">
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        Đáp án của bạn:
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={chosen}
                        onChange={(e) =>
                          setAnswers((prev) => ({ ...prev, [String(qId)]: e.target.value }))
                        }
                        placeholder="VD: 2,06 hoặc -1,5"
                        className="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      />
                    </div>

                    <div className="shrink-0">
                      <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                        Ô điền kết quả (4 ký tự):
                      </div>
                      <div className="flex items-center gap-1.5">
                        {slots.map((ch, sIdx) => (
                          <span
                            key={sIdx}
                            className={`w-9 h-10 rounded-lg border text-sm font-bold flex items-center justify-center transition ${
                              ch
                                ? "bg-blue-600 border-blue-600 text-white shadow-2xs"
                                : "bg-white border-slate-300 text-slate-300"
                            }`}
                          >
                            {ch || "·"}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Mẹo: Có thể dùng dấu phẩy (<code>,</code>) hoặc dấu chấm (<code>.</code>) cho số thập phân.
                  </div>
                </div>
              );
            };

            const renderQuestionBody = (
              q: (typeof questions)[number],
              stemText: string,
              insideCluster: boolean
            ) => {
              const qType = q.question_type || "multiple_choice";
              const chosen = answers[String(q.id)] || "";
              const answered = isQuestionAnswered(q);

              return (
                <div
                  key={q.id}
                  id={`q-${q.display_index}`}
                  className={
                    insideCluster
                      ? "p-4 sm:p-5 scroll-mt-18 sm:scroll-mt-20"
                      : "bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 scroll-mt-18 sm:scroll-mt-20 overflow-hidden"
                  }
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100">
                        Câu {q.display_index} · Phần {q.part || "I"}
                      </span>
                      {answered && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-md">
                          <CheckCircle2 className="w-3 h-3" />
                          Đã điền
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {qType === "true_false"
                        ? "Đúng / Sai"
                        : qType === "short_answer"
                        ? "Trả lời ngắn"
                        : qType === "essay"
                        ? "Tự luận"
                        : "Trắc nghiệm"}
                    </span>
                  </div>

                  <div className="font-semibold text-slate-800 mb-4 leading-relaxed text-[15px] sm:text-base break-words">
                    <AzotaRichText text={stemText} assets={assets} />
                  </div>

                  {qType === "multiple_choice" && (
                    <div className="grid sm:grid-cols-2 gap-2.5 sm:gap-3">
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
                            className={`text-left p-3.5 rounded-xl border transition flex items-start gap-3 min-h-[48px] cursor-pointer active:scale-[0.99] ${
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
                            <span className="text-sm pt-0.5 min-w-0 break-words">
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
                            className="p-3.5 sm:p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="text-sm text-slate-800 flex-1 min-w-0 break-words leading-relaxed">
                              <strong className="text-blue-700 mr-1.5">{opt.label}</strong>
                              <AzotaRichText text={opt.text} assets={assets} />
                            </div>
                            <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setTfAnswer(q.id, opt.originalIdx, "Đ")}
                                className={`px-3 py-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-sm sm:text-xs font-bold border transition cursor-pointer ${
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
                                className={`px-3 py-2.5 sm:py-1.5 rounded-xl sm:rounded-lg text-sm sm:text-xs font-bold border transition cursor-pointer ${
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

                  {qType === "short_answer" && renderShortAnswerBox(q.id, chosen)}

                  {qType === "essay" && (
                    <div className="w-full">
                      <label className="block text-xs font-medium text-slate-500 mb-1.5">
                        Nhập bài làm tự luận của bạn:
                      </label>
                      <textarea
                        rows={5}
                        value={chosen}
                        onChange={(e) =>
                          setAnswers((prev) => ({ ...prev, [String(q.id)]: e.target.value }))
                        }
                        placeholder="Trình bày câu trả lời của bạn tại đây..."
                        className="w-full px-4 py-3 border border-slate-300 rounded-xl text-base sm:text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none resize-y"
                      />
                    </div>
                  )}
                </div>
              );
            };

            return grouped.map((group, gIdx) => {
              const firstQ = group.items[0].item;
              const lastQ = group.items[group.items.length - 1].item;
              const partKey = (firstQ.part || "I").trim();
              const showPartBanner = partKey !== lastPartRendered;
              lastPartRendered = partKey;
              const meta = PART_META[partKey];

              const rangeLabel =
                group.items.length > 1
                  ? `Câu ${firstQ.display_index} – Câu ${lastQ.display_index}`
                  : `Câu ${firstQ.display_index}`;

              return (
                <div key={`g-${gIdx}`} className="space-y-3.5 sm:space-y-4">
                  {showPartBanner && meta && (
                    <div className="bg-white rounded-2xl border border-slate-200/90 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 shadow-2xs">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`text-[11px] font-extrabold px-2.5 py-1 rounded-lg shrink-0 ${meta.badge}`}
                        >
                          PHẦN {partKey}
                        </span>
                        <div>
                          <div className="text-sm font-bold text-slate-800">{meta.title}</div>
                          <div className="text-xs text-slate-500">{meta.subtitle}</div>
                        </div>
                      </div>
                    </div>
                  )}

                  {group.context ? (
                    <div className="bg-white rounded-2xl border border-sky-200/90 shadow-2xs overflow-hidden">
                      <div className="bg-sky-50/85 border-b border-sky-200/80 px-4 sm:px-6 py-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-800 bg-sky-100 border border-sky-200 px-2.5 py-0.5 rounded-lg">
                            Dữ kiện chung · {rangeLabel}
                          </span>
                          <span className="text-[11px] font-medium text-sky-700">
                            Sử dụng thông tin này cho {group.items.length} câu bên dưới
                          </span>
                        </div>
                        <div className="text-sm sm:text-[15px] text-slate-800 leading-relaxed break-words">
                          <AzotaRichText text={group.context} assets={assets} />
                        </div>
                      </div>
                      <div className="divide-y divide-slate-200/80">
                        {group.items.map(({ item, stem }) =>
                          renderQuestionBody(item, stem, true)
                        )}
                      </div>
                    </div>
                  ) : (
                    renderQuestionBody(group.items[0].item, group.items[0].stem, false)
                  )}
                </div>
              );
            });
          })()}
        </div>

        {/* Desktop Question Palette */}
        <aside className="hidden lg:block lg:col-span-3">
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

      {/* Mobile Sticky Bottom Bar for Question Palette */}
      <div className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-white/95 backdrop-blur border-t border-slate-200 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
        <div className="max-w-6xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex-1 flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Phiếu trả lời</span>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-white text-blue-700 font-bold border border-slate-200/80">
              {answeredCount}/{questions.length}
            </span>
          </button>

          {firstUnanswered && (
            <button
              type="button"
              onClick={() => scrollToQuestion(firstUnanswered.display_index)}
              className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold shrink-0 transition cursor-pointer"
            >
              <span>Câu {firstUnanswered.display_index}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile Bottom Sheet Drawer for Question Palette */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-900/50 backdrop-blur-[1px] flex items-end"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="bg-white w-full rounded-t-2xl shadow-2xl max-h-[75vh] flex flex-col overflow-hidden pb-[max(1rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <div className="font-bold text-sm text-slate-800">Phiếu trả lời</div>
                <div className="text-xs text-slate-500">
                  Đã làm {answeredCount}/{questions.length} câu · Chạm số câu để chuyển nhanh
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Đóng phiếu trả lời"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto">
              <div className="grid grid-cols-6 gap-2">
                {questions.map((q) => {
                  const done = isQuestionAnswered(q);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => scrollToQuestion(q.display_index)}
                      className={`h-11 rounded-xl text-sm font-bold flex items-center justify-center border transition cursor-pointer ${
                        done
                          ? "bg-blue-600 border-blue-600 text-white"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-400"
                      }`}
                    >
                      {q.display_index}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

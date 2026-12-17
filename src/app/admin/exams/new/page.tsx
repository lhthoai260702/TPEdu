"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AdminShell from "@/components/layout/AdminShell";

const DocxSplitEditor = dynamic(() => import("@/components/exam/DocxSplitEditor"), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center text-sm text-slate-400">Đang tải trình tách đề Word...</div>
  ),
});
import ExamClassroomScopePicker, {
  type ExamScope,
  type PickerClassroomOption,
} from "@/components/exam/ExamClassroomScopePicker";
import { ArrowLeft, Award, BookOpen, Clock, Eye, EyeOff, Plus, Trash2, Save, CheckCircle2, Upload } from "lucide-react";
import ExamFromBankBuilder from "@/components/exam/ExamFromBankBuilder";
import { type ExamResultMode } from "@/lib/shared/utils";

interface QuestionDraft {
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: "A" | "B" | "C" | "D";
}

function emptyQuestion(): QuestionDraft {
  return {
    content: "",
    option_a: "",
    option_b: "",
    option_c: "",
    option_d: "",
    correct_option: "A",
  };
}

export default function NewExamPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"docx" | "manual" | "bank">("docx");
  const [classrooms, setClassrooms] = useState<PickerClassroomOption[]>([]);
  const [schoolClassrooms, setSchoolClassrooms] = useState<PickerClassroomOption[]>([]);
  const [canCreateSchoolExam, setCanCreateSchoolExam] = useState(false);
  const [scope, setScope] = useState<ExamScope>("class");
  const [targetGrade, setTargetGrade] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [classroomIds, setClassroomIds] = useState<number[]>([]);
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [showAnswers, setShowAnswers] = useState<ExamResultMode>(0);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleParts, setShuffleParts] = useState<Array<"I" | "II" | "III">>([
    "I",
    "II",
    "III",
  ]);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [isPublished, setIsPublished] = useState(true);
  const [startTime, setStartTime] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [questions, setQuestions] = useState<QuestionDraft[]>([emptyQuestion()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/exams")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setClassrooms(d.classrooms || []);
        setCanCreateSchoolExam(Boolean(d.can_create_school_exam));
        setSchoolClassrooms(d.school_classrooms || []);
      });

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const queryMode = params.get("mode");
      if (queryMode === "manual") {
        setMode("manual");
      } else if (queryMode === "bank") {
        setMode("bank");
      }
    }
  }, []);

  if (mode === "docx") {
    return (
      <DocxSplitEditor
        classrooms={classrooms}
        schoolClassrooms={schoolClassrooms}
        canCreateSchoolExam={canCreateSchoolExam}
        onSwitchManual={() => setMode("manual")}
        onSwitchBank={() => setMode("bank")}
      />
    );
  }

  if (mode === "bank") {
    return (
      <ExamFromBankBuilder
        classrooms={classrooms}
        schoolClassrooms={schoolClassrooms}
        canCreateSchoolExam={canCreateSchoolExam}
        onSwitchDocx={() => setMode("docx")}
        onSwitchManual={() => setMode("manual")}
      />
    );
  }

  function updateQuestion(idx: number, patch: Partial<QuestionDraft>) {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }

  function addQuestion() {
    setQuestions((prev) => [...prev, emptyQuestion()]);
  }

  function removeQuestion(idx: number) {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const invalid = questions.findIndex(
      (q) => !q.content.trim() || !q.option_a.trim() || !q.option_b.trim()
    );
    if (invalid !== -1) {
      setError(`Câu hỏi số ${invalid + 1} cần nhập đầy đủ nội dung và ít nhất đáp án A, B.`);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          classroom_ids: classroomIds,
          scope,
          target_grade: targetGrade,
          subject_name: subjectName,
          duration_minutes: durationMinutes,
          is_published: isPublished,
          show_answers: showAnswers,
          shuffle_questions: shuffleQuestions && shuffleParts.length > 0,
          shuffle_parts: shuffleQuestions ? shuffleParts : [],
          max_attempts: maxAttempts,
          start_time: startTime,
          due_date: dueDate,
          questions,
        }),
      });
      const text = await res.text();
      let data: Record<string, any> = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = {};
      }

      if (!res.ok) {
        if (res.status === 413) {
          setError("Nội dung đề thi quá lớn. Vui lòng giảm kích thước ảnh hoặc số câu hỏi.");
        } else if (res.status === 429) {
          setError("Hệ thống đang nhận quá nhiều yêu cầu. Vui lòng thử lại sau vài giây.");
        } else if (res.status >= 500) {
          setError(data.error || "Máy chủ đang bận hoặc quá tải tạm thời. Vui lòng thử lưu lại.");
        } else {
          setError(data.error || "Không thể tạo đề thi.");
        }
        return;
      }
      router.push(`/admin/exams/${data.exam.id}`);
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell title="Tạo đề thi trắc nghiệm">
      <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/exams"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách đề thi</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode("bank")}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-semibold hover:bg-emerald-100 transition cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>Tạo đề từ Kho đề</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("docx")}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-sm font-semibold hover:bg-blue-100 transition cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Tải từ file Word (.docx)</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5 rounded-xl shadow-sm transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "Đang lưu..." : "Xuất bản đề thi"}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* Exam Meta */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-4">
          <h3 className="font-bold text-slate-800 text-base">Thông tin chung</h3>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Tên đề thi *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Kiểm tra 15 phút Chương 2 - Toán 10"
              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <ExamClassroomScopePicker
            classrooms={classrooms}
            schoolClassrooms={schoolClassrooms}
            canCreateSchoolExam={canCreateSchoolExam}
            scope={scope}
            targetGrade={targetGrade}
            classroomIds={classroomIds}
            subjectName={subjectName}
            onChangeScope={setScope}
            onChangeTargetGrade={setTargetGrade}
            onChangeClassroomIds={setClassroomIds}
            onChangeSubjectName={setSubjectName}
          />

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Thời gian làm bài (phút)
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Số lần nộp (0 = không giới hạn)
              </label>
              <input
                type="number"
                min={0}
                max={99}
                value={maxAttempts}
                onChange={(e) =>
                  setMaxAttempts(Math.max(0, Math.floor(Number(e.target.value) || 0)))
                }
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Thời gian bắt đầu (để trống = mở ngay)
              </label>
              <input
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                HS chỉ có thể bắt đầu làm bài từ thời điểm này trở đi.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Hạn kết thúc (để trống = không giới hạn)
              </label>
              <input
                type="datetime-local"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Quá thời gian này học sinh sẽ không thể làm hoặc nộp bài nữa.
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Trạng thái hiển thị đề thi
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsPublished(true)}
                  className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                    isPublished
                      ? "border-emerald-500 bg-emerald-50/80 text-emerald-900 ring-1 ring-emerald-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <div>
                    <div className="text-xs font-bold">Bật đề thi</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      HS nhìn thấy đề và tham gia làm bài
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPublished(false)}
                  className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                    !isPublished
                      ? "border-slate-500 bg-slate-100 text-slate-900 ring-1 ring-slate-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-slate-600" />
                  <div>
                    <div className="text-xs font-bold">Tắt đề thi</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      Ẩn hoàn toàn với HS đến khi GV bật
                    </div>
                  </div>
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Hiển thị kết quả cho học sinh
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAnswers(1)}
                  className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                    showAnswers === 1
                      ? "border-emerald-500 bg-emerald-50/80 text-emerald-900 ring-1 ring-emerald-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <Eye className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <div>
                    <div className="text-xs font-bold">Bật kết quả</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      HS thấy điểm, đáp án &amp; HDG ngay khi nộp
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAnswers(3)}
                  className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                    showAnswers === 3
                      ? "border-blue-500 bg-blue-50/80 text-blue-950 ring-1 ring-blue-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <Clock className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                  <div>
                    <div className="text-xs font-bold">Mở HDG sau hạn nộp</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      Hiện điểm ngay; mở đáp án &amp; HDG khi hết hạn
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAnswers(2)}
                  className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                    showAnswers === 2
                      ? "border-blue-500 bg-blue-50/80 text-blue-950 ring-1 ring-blue-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <Award className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                  <div>
                    <div className="text-xs font-bold">Bật điểm</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      HS chỉ thấy điểm khi nộp, ẩn đáp án
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAnswers(0)}
                  className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                    showAnswers === 0
                      ? "border-amber-500 bg-amber-50/80 text-amber-950 ring-1 ring-amber-500"
                      : "border-slate-200 hover:border-slate-300 text-slate-600"
                  }`}
                >
                  <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <div>
                    <div className="text-xs font-bold">Tắt kết quả</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      Ẩn điểm &amp; đáp án đến khi GV mở
                    </div>
                  </div>
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={shuffleQuestions}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShuffleQuestions(checked);
                    if (checked && shuffleParts.length === 0) {
                      setShuffleParts(["I", "II", "III"]);
                    }
                  }}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
                <span>Trộn câu hỏi &amp; đáp án theo phần đã chọn</span>
              </label>
              {shuffleQuestions && (
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {(
                    [
                      { key: "I", label: "Phần I (Trắc nghiệm)" },
                      { key: "II", label: "Phần II (Đúng/Sai)" },
                      { key: "III", label: "Phần III (Trả lời ngắn)" },
                    ] as const
                  ).map((part) => {
                    const active = shuffleParts.includes(part.key);
                    return (
                      <button
                        key={part.key}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? shuffleParts.filter((k) => k !== part.key)
                            : [...shuffleParts, part.key];
                          if (next.length === 0) {
                            setShuffleQuestions(false);
                            setShuffleParts(["I", "II", "III"]);
                          } else {
                            setShuffleParts(next);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                          active
                            ? "bg-blue-600 border-blue-600 text-white"
                            : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                        }`}
                      >
                        {part.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Hướng dẫn / Mô tả (tùy chọn)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú cho học sinh trước khi vào thi..."
              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
        </div>

        {/* Questions Builder */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800">
              Danh sách câu hỏi ({questions.length} câu · thang điểm 10)
            </h3>
            <button
              type="button"
              onClick={addQuestion}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm câu hỏi</span>
            </button>
          </div>

          {questions.map((q, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg">
                  Câu {idx + 1}
                </span>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeQuestion(idx)}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <textarea
                rows={2}
                required
                value={q.content}
                onChange={(e) => updateQuestion(idx, { content: e.target.value })}
                placeholder={`Nhập nội dung câu hỏi ${idx + 1}...`}
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />

              <div className="grid sm:grid-cols-2 gap-3">
                {(["A", "B", "C", "D"] as const).map((opt) => {
                  const key = `option_${opt.toLowerCase()}` as keyof QuestionDraft;
                  const isCorrect = q.correct_option === opt;
                  return (
                    <div
                      key={opt}
                      className={`flex items-center gap-2 p-2 rounded-xl border transition ${
                        isCorrect
                          ? "border-emerald-400 bg-emerald-50/60"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updateQuestion(idx, { correct_option: opt })}
                        title="Chọn làm đáp án đúng"
                        className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 transition cursor-pointer ${
                          isCorrect
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {isCorrect ? <CheckCircle2 className="w-4 h-4" /> : opt}
                      </button>
                      <input
                        type="text"
                        required={opt === "A" || opt === "B"}
                        value={q[key]}
                        onChange={(e) => updateQuestion(idx, { [key]: e.target.value })}
                        placeholder={`Đáp án ${opt}`}
                        className="flex-1 bg-transparent text-sm outline-none px-1"
                      />
                    </div>
                  );
                })}
              </div>
              <div className="text-[11px] text-slate-500">
                Nhấn vào chữ cái A/B/C/D để đánh dấu đáp án đúng (đang chọn:{" "}
                <strong className="text-emerald-700">{q.correct_option}</strong>).
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={addQuestion}
            className="w-full py-3 rounded-2xl border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/40 text-slate-600 hover:text-blue-700 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm câu hỏi mới</span>
          </button>
        </div>
      </form>
    </AdminShell>
  );
}

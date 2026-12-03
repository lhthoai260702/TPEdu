"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AdminShell, { useTeacherAuth } from "@/components/AdminShell";
import { useDialog } from "@/components/DialogProvider";
import ExcelStudentImporter from "@/components/ExcelStudentImporter";
import { getCached, setCached } from "@/lib/client-cache";
import {
  Users,
  Plus,
  Trash2,
  ArrowRight,
  X,
  CheckCircle2,
  FileSpreadsheet,
  Dices,
  Trophy,
  BarChart3,
} from "lucide-react";

interface Classroom {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
  student_count: number;
  exam_count: number;
  assignment_count: number;
  exam_submission_count?: number;
  avg_exam_score?: number | null;
  active_quiz_code?: string | null;
  active_quiz_title?: string | null;
}

interface ActiveQuizGame {
  id: number;
  classroom_id: number;
  classroom_name: string;
  title: string;
  code: string;
  participant_count: number;
}

function ClassesContent() {
  const { permissions } = useTeacherAuth();
  const canClassroomGames = Boolean(permissions.classroom_games);
  const router = useRouter();
  const dialog = useDialog();
  const cachedClasses = getCached<{ classrooms: Classroom[]; activeQuizGames: ActiveQuizGame[] }>("/api/classrooms");
  const [classrooms, setClassrooms] = useState<Classroom[]>(cachedClasses?.classrooms || []);
  const [activeQuizGames, setActiveQuizGames] = useState<ActiveQuizGame[]>(cachedClasses?.activeQuizGames || []);
  const [loading, setLoading] = useState(!cachedClasses);
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("Khối 10");
  const [academicYear, setAcademicYear] = useState("2026-2027");
  const [saving, setSaving] = useState(false);
  const [createdClassroom, setCreatedClassroom] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [importedAfterCreate, setImportedAfterCreate] = useState(false);

  async function loadClasses(background = false) {
    if (!background) setLoading(true);
    const res = await fetch("/api/classrooms");
    if (res.ok) {
      const data = await res.json();
      setCached("/api/classrooms", data);
      setClassrooms(data.classrooms || []);
      setActiveQuizGames(data.activeQuizGames || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadClasses(Boolean(cachedClasses));
    if (typeof window !== "undefined" && window.location.search.includes("create=1")) {
      setShowModal(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreateModal() {
    setCreatedClassroom(null);
    setImportedAfterCreate(false);
    setName("");
    setShowModal(true);
  }

  function closeCreateModal() {
    setShowModal(false);
    setCreatedClassroom(null);
    setImportedAfterCreate(false);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const res = await fetch("/api/classrooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, grade, academic_year: academicYear }),
    });
    setSaving(false);
    if (res.ok) {
      const data = await res.json();
      setName("");
      if (data.classroom) {
        setCreatedClassroom(data.classroom);
        setImportedAfterCreate(false);
      } else {
        setShowModal(false);
      }
      loadClasses();
    }
  }

  async function handleDelete(id: number, className: string) {
    const ok = await dialog.confirm({
      title: "Xóa lớp học",
      message: `Bạn có chắc muốn xóa lớp "${className}" và toàn bộ danh sách học sinh trong lớp?`,
      confirmText: "Xóa lớp",
      variant: "danger",
    });
    if (!ok) return;
    await fetch(`/api/classrooms/${id}`, { method: "DELETE" });
    loadClasses();
  }

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-800">Danh sách lớp học</h2>
            <p className="text-sm text-slate-500">
              Tạo lớp và quản lý danh sách học sinh trong từng lớp học.
            </p>
          </div>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo lớp mới</span>
          </button>
        </div>

        {/* Active Quiz Games Quick Re-entry Banner */}
        {canClassroomGames && activeQuizGames.length > 0 && (
          <div className="space-y-2.5">
            {activeQuizGames.map((g) => (
              <div
                key={g.id}
                className="rounded-2xl bg-gradient-to-r from-indigo-950 via-violet-950 to-slate-900 text-white p-4 border border-amber-400/50 shadow-md flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Đang thi đấu
                      </span>
                      <span className="text-xs font-semibold text-indigo-200 truncate">
                        {g.classroom_name}
                      </span>
                    </div>
                    <div className="font-bold text-sm sm:text-base truncate mt-0.5">
                      {g.title}
                    </div>
                    <div className="text-xs text-indigo-200/80">
                      Mã phòng: <strong className="font-mono text-amber-300">{g.code}</strong> ·{" "}
                      {g.participant_count} học sinh đã tham gia
                    </div>
                  </div>
                </div>
                <Link
                  href={`/admin/classes/${g.classroom_id}/quiz-game/${g.code}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold shadow transition shrink-0"
                >
                  <span>Vào lại cuộc thi</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        )}

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 bg-white rounded-2xl border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : classrooms.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <div className="font-semibold text-slate-700">Chưa có lớp học nào</div>
            <p className="text-sm text-slate-500 mt-1 mb-4">
              Hãy tạo lớp học đầu tiên để bắt đầu thêm học sinh và giao bài.
            </p>
            <button
              onClick={openCreateModal}
              className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-xl cursor-pointer"
            >
              + Tạo lớp ngay
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {classrooms.map((cl) => (
              <div
                key={cl.id}
                onClick={() => router.push(`/admin/classes/${cl.id}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    router.push(`/admin/classes/${cl.id}`);
                  }
                }}
                className="group bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between hover:shadow-md hover:border-blue-300 transition cursor-pointer"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 mb-2">
                        <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                          {cl.grade || "Lớp học"} · {cl.academic_year}
                        </span>
                        {canClassroomGames && cl.active_quiz_code && (
                          <Link
                            href={`/admin/classes/${cl.id}/quiz-game/${cl.active_quiz_code}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition"
                            title={`Vào lại: ${cl.active_quiz_title || "Đấu trường"}`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            <span>Đang thi đấu</span>
                          </Link>
                        )}
                      </div>
                      <h3 className="font-bold text-slate-800 group-hover:text-blue-700 text-lg leading-snug transition">
                        {cl.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(cl.id, cl.name);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                      title="Xóa lớp"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 mt-4 py-3 border-y border-slate-100 text-center">
                    <div>
                      <div className="text-base font-bold text-slate-800">{cl.student_count}</div>
                      <div className="text-[11px] text-slate-500">Học sinh</div>
                    </div>
                    <div>
                      <div className="text-base font-bold text-indigo-600">{cl.exam_count}</div>
                      <div className="text-[11px] text-slate-500">Đề thi</div>
                    </div>
                    <div>
                      <div className="text-base font-bold text-blue-600">{cl.assignment_count}</div>
                      <div className="text-[11px] text-slate-500">Bài tập</div>
                    </div>
                    <div>
                      <div className="text-base font-extrabold text-emerald-600">
                        {cl.avg_exam_score !== null && cl.avg_exam_score !== undefined
                          ? cl.avg_exam_score
                          : "—"}
                      </div>
                      <div className="text-[11px] text-slate-500">ĐTB thi</div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/admin/classes/${cl.id}?tab=stats`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition"
                      title="Xem thống kê điểm & phân tích câu hỏi của lớp"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Thống kê</span>
                    </Link>
                    {canClassroomGames && cl.student_count > 0 && (
                      <Link
                        href={`/admin/classes/${cl.id}?picker=1`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 transition"
                        title="Mở game gọi tên học sinh lên trả bài"
                      >
                        <Dices className="w-3.5 h-3.5" />
                        <span>Gọi tên</span>
                      </Link>
                    )}
                  </div>
                  <Link
                    href={`/admin/classes/${cl.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 group-hover:text-blue-800 group-hover:translate-x-0.5 transition"
                  >
                    <span>Vào lớp</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Classroom Modal (Step 1: Info -> Step 2: Import Excel Students) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div
            className={`bg-white rounded-2xl shadow-xl w-full overflow-hidden transition-all ${
              createdClassroom ? "max-w-2xl" : "max-w-md"
            }`}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {createdClassroom && (
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                )}
                <h3 className="font-bold text-slate-800">
                  {createdClassroom
                    ? "Thêm danh sách học sinh từ Excel"
                    : "Tạo lớp học mới"}
                </h3>
              </div>
              <button
                onClick={closeCreateModal}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!createdClassroom ? (
              <form onSubmit={handleCreate} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Tên lớp học *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: 12A1 - Tiếng Anh"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Khối</label>
                    <input
                      type="text"
                      value={grade}
                      onChange={(e) => setGrade(e.target.value)}
                      placeholder="Khối 12"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Năm học</label>
                    <input
                      type="text"
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      placeholder="2026-2027"
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeCreateModal}
                    className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer"
                  >
                    {saving ? "Đang tạo..." : "Tạo lớp"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-50 border border-blue-200/80 rounded-xl px-4 py-3">
                  <div className="flex items-center gap-2 text-sm text-blue-900">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>
                      Đã tạo lớp <strong>{createdClassroom.name}</strong> thành công!
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = createdClassroom.id;
                      closeCreateModal();
                      router.push(`/admin/classes/${targetId}`);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                  >
                    <span>Vào quản lý lớp</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <ExcelStudentImporter
                  classroomId={createdClassroom.id}
                  classroomName={createdClassroom.name}
                  onImported={() => {
                    setImportedAfterCreate(true);
                    loadClasses();
                  }}
                  secondaryActionLabel={
                    importedAfterCreate ? "Hoàn tất & vào lớp" : "Bỏ qua, thêm sau"
                  }
                  onSecondaryAction={() => {
                    const targetId = createdClassroom.id;
                    const goDetail = importedAfterCreate;
                    closeCreateModal();
                    if (goDetail) {
                      router.push(`/admin/classes/${targetId}`);
                    }
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function ClassesPage() {
  return (
    <AdminShell title="Quản lý lớp học">
      <ClassesContent />
    </AdminShell>
  );
}

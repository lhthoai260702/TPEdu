"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AdminShell, { useTeacherAuth } from "@/components/AdminShell";
import { getCached, setCached } from "@/lib/client-cache";
import {
  Users,
  ArrowRight,
  Dices,
  Trophy,
  BarChart3,
  BookOpen,
  Sparkles,
} from "lucide-react";

interface AssignedSubject {
  id: number;
  name: string;
}

interface Classroom {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
  class_type?: "regular" | "review";
  assigned_subjects?: AssignedSubject[];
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
  const cachedClasses = getCached<{
    classrooms: Classroom[];
    activeQuizGames: ActiveQuizGame[];
  }>("/api/classrooms");
  const [classrooms, setClassrooms] = useState<Classroom[]>(cachedClasses?.classrooms || []);
  const [activeQuizGames, setActiveQuizGames] = useState<ActiveQuizGame[]>(
    cachedClasses?.activeQuizGames || []
  );
  const [loading, setLoading] = useState(!cachedClasses);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Lớp học được phân công</h2>
          <p className="text-sm text-slate-500">
            Danh sách các lớp và môn học bạn phụ trách. Điểm số và đề thi được phân tách riêng theo từng môn.
          </p>
        </div>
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
                  <div className="font-bold text-sm sm:text-base truncate mt-0.5">{g.title}</div>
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
          <div className="font-semibold text-slate-700">Chưa được phân công lớp học nào</div>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Quản trị viên sẽ tạo lớp và phân công môn học / lớp ôn tốt nghiệp cho tài khoản của bạn.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {classrooms.map((cl) => {
            const isReview = cl.class_type === "review";
            const subjects = cl.assigned_subjects || [];
            return (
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
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    {isReview ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                        <Sparkles className="w-3 h-3" />
                        <span>Ôn tốt nghiệp</span>
                      </span>
                    ) : (
                      <span className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                        {cl.grade || "Lớp học"} · {cl.academic_year}
                      </span>
                    )}
                    {isReview && (
                      <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                        {cl.grade} · {cl.academic_year}
                      </span>
                    )}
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

                  {!isReview && subjects.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {subjects.map((s) => (
                        <span
                          key={s.id}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Môn {s.name}</span>
                        </span>
                      ))}
                    </div>
                  )}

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
                      title="Xem thống kê điểm & phân tích câu hỏi của môn mình dạy"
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
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ClassesPage() {
  return (
    <AdminShell title="Quản lý lớp học">
      <ClassesContent />
    </AdminShell>
  );
}

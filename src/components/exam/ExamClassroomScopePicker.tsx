"use client";

import { useMemo } from "react";
import { Check, Users, Building2, Layers, BookOpen } from "lucide-react";
import { DEFAULT_THPT_SUBJECTS } from "@/lib/classroom/classroom-constants";

export type ExamScope = "class" | "grade" | "school";

export interface PickerClassroomOption {
  id: number;
  name: string;
  grade?: string;
  class_type?: "regular" | "review";
}

interface ExamClassroomScopePickerProps {
  classrooms: PickerClassroomOption[];
  schoolClassrooms?: PickerClassroomOption[];
  canCreateSchoolExam?: boolean;
  scope: ExamScope;
  targetGrade: string;
  classroomIds: number[];
  subjectName: string;
  lockSubject?: boolean;
  onChangeScope: (scope: ExamScope) => void;
  onChangeTargetGrade: (grade: string) => void;
  onChangeClassroomIds: (ids: number[]) => void;
  onChangeSubjectName: (subject: string) => void;
}

export default function ExamClassroomScopePicker({
  classrooms,
  schoolClassrooms = [],
  canCreateSchoolExam = false,
  scope,
  targetGrade,
  classroomIds,
  subjectName,
  lockSubject = false,
  onChangeScope,
  onChangeTargetGrade,
  onChangeClassroomIds,
  onChangeSubjectName,
}: ExamClassroomScopePickerProps) {
  const gradesMap = useMemo(() => {
    const map = new Map<string, PickerClassroomOption[]>();
    for (const c of schoolClassrooms) {
      const g = (c.grade || "Khác").trim() || "Khác";
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(c);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi"));
  }, [schoolClassrooms]);

  const activeGrade =
    targetGrade && gradesMap.some(([g]) => g === targetGrade)
      ? targetGrade
      : gradesMap[0]?.[0] || "";

  const activeGradeClasses = useMemo(() => {
    const found = gradesMap.find(([g]) => g === activeGrade);
    return found ? found[1] : [];
  }, [gradesMap, activeGrade]);

  function toggleId(id: number) {
    if (classroomIds.includes(id)) {
      onChangeClassroomIds(classroomIds.filter((x) => x !== id));
    } else {
      onChangeClassroomIds([...classroomIds, id]);
    }
  }

  function handleSelectScope(nextScope: ExamScope) {
    onChangeScope(nextScope);
    if (nextScope === "class") {
      const allowed = new Set(classrooms.map((c) => c.id));
      onChangeClassroomIds(classroomIds.filter((id) => allowed.has(id)));
      onChangeTargetGrade("");
    } else if (nextScope === "grade") {
      const g = activeGrade || gradesMap[0]?.[0] || "";
      onChangeTargetGrade(g);
      const list = gradesMap.find(([k]) => k === g)?.[1] || [];
      onChangeClassroomIds(list.map((c) => c.id));
    } else {
      onChangeTargetGrade("");
      onChangeClassroomIds(schoolClassrooms.map((c) => c.id));
    }
  }

  function handleSelectGrade(g: string) {
    onChangeTargetGrade(g);
    const list = gradesMap.find(([k]) => k === g)?.[1] || [];
    onChangeClassroomIds(list.map((c) => c.id));
  }

  function toggleGroup(list: PickerClassroomOption[]) {
    const ids = list.map((c) => c.id);
    const allSelected = ids.length > 0 && ids.every((id) => classroomIds.includes(id));
    if (allSelected) {
      const removeSet = new Set(ids);
      onChangeClassroomIds(classroomIds.filter((id) => !removeSet.has(id)));
    } else {
      const merged = new Set([...classroomIds, ...ids]);
      onChangeClassroomIds([...merged]);
    }
  }

  const visibleList =
    !canCreateSchoolExam || scope === "class"
      ? classrooms
      : scope === "grade"
      ? activeGradeClasses
      : schoolClassrooms;

  const allVisibleSelected =
    visibleList.length > 0 && visibleList.every((c) => classroomIds.includes(c.id));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
          <Users className="w-4 h-4 text-blue-600" />
          <span>
            Lớp thi{" "}
            {classroomIds.length > 0 ? (
              <span className="text-blue-600">({classroomIds.length} lớp)</span>
            ) : (
              <span className="text-slate-400 font-normal">(Giao tự do)</span>
            )}
          </span>
        </label>
        {visibleList.length > 0 && (
          <button
            type="button"
            onClick={() => toggleGroup(visibleList)}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            {allVisibleSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
          </button>
        )}
      </div>

      {canCreateSchoolExam && (
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
          <button
            type="button"
            onClick={() => handleSelectScope("class")}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              scope === "class"
                ? "bg-white text-blue-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Lớp tôi dạy</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectScope("grade")}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              scope === "grade"
                ? "bg-white text-blue-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Cấp Khối</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectScope("school")}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              scope === "school"
                ? "bg-white text-emerald-700 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Toàn trường</span>
          </button>
        </div>
      )}

      {canCreateSchoolExam && scope === "grade" && gradesMap.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {gradesMap.map(([g, list]) => {
            const active = g === activeGrade;
            return (
              <button
                key={g}
                type="button"
                onClick={() => handleSelectGrade(g)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  active
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "bg-white border-slate-200 text-slate-700 hover:border-blue-300"
                }`}
              >
                {g} ({list.length} lớp)
              </button>
            );
          })}
        </div>
      )}

      {canCreateSchoolExam && scope === "school" ? (
        schoolClassrooms.length === 0 ? (
          <div className="text-xs text-slate-400 p-3 rounded-xl border border-dashed border-slate-200">
            Chưa có lớp chính khóa nào trong trường.
          </div>
        ) : (
          <div className="space-y-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/50 max-h-56 overflow-y-auto">
            <div className="text-[11px] text-slate-500">
              Áp dụng cho các lớp chính khóa — bạn có thể tick/bỏ tick từng lớp theo ban Tự nhiên / Xã hội.
            </div>
            {gradesMap.map(([g, list]) => {
              const allInGrade = list.every((c) => classroomIds.includes(c.id));
              return (
                <div key={g} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {g}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleGroup(list)}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                    >
                      {allInGrade ? `Bỏ ${g}` : `Chọn cả ${g}`}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((c) => {
                      const selected = classroomIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleId(c.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                            selected
                              ? "bg-blue-600 border-blue-600 text-white shadow-2xs"
                              : "bg-white border-slate-200 text-slate-700 hover:border-blue-300"
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                          <span>{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : visibleList.length === 0 ? (
        <div className="text-xs text-slate-400 p-3 rounded-xl border border-dashed border-slate-200">
          {scope === "grade"
            ? "Chưa có lớp chính khóa nào thuộc khối này."
            : "Chưa có lớp học nào. Đề sẽ được giao tự do qua link."}
        </div>
      ) : (
        <div className="space-y-1.5 p-3 rounded-xl border border-slate-200 bg-slate-50/50 max-h-40 overflow-y-auto">
          {canCreateSchoolExam && scope === "grade" && (
            <div className="text-[11px] text-slate-500">
              Lớp chính khóa thuộc <strong>{activeGrade}</strong> — nhấn từng lớp để chọn/bỏ chọn (VD: tách ban Tự nhiên / Xã hội):
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {visibleList.map((c) => {
              const selected = classroomIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleId(c.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    selected
                      ? "bg-blue-600 border-blue-600 text-white shadow-2xs"
                      : "bg-white border-slate-200 text-slate-700 hover:border-blue-300"
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5" />}
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {canCreateSchoolExam && scope !== "class" && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 shrink-0">
            <BookOpen className="w-3.5 h-3.5 text-blue-600" />
            <span>Môn thi:</span>
          </label>
          <select
            value={subjectName}
            disabled={lockSubject}
            onChange={(e) => {
              if (!lockSubject) onChangeSubjectName(e.target.value);
            }}
            className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-none focus:ring-2 focus:ring-blue-500 ${
              lockSubject
                ? "border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed"
                : "border-slate-200 bg-white text-slate-700"
            }`}
          >
            <option value="">-- Tự động theo môn giảng dạy / Chung --</option>
            {DEFAULT_THPT_SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
          {lockSubject && (
            <span className="text-[11px] text-slate-500">
              (Cố định theo môn Kho đề)
            </span>
          )}
        </div>
      )}
    </div>
  );
}

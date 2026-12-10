"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useDialog } from "@/components/DialogProvider";
import ExcelStudentImporter from "@/components/ExcelStudentImporter";
import ClassroomStatisticsPanel from "@/components/ClassroomStatisticsPanel";
import { getUrlSearchParams, pushUrlParams } from "@/lib/url-history";
import {
  ACADEMIC_YEAR_OPTIONS,
  DEFAULT_ACADEMIC_YEAR,
  GRADE_OPTIONS,
  type ClassroomType,
} from "@/lib/classroom-constants";
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  GraduationCap,
  KeyRound,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
  AlertCircle,
  Eye,
  EyeOff,
  Pencil,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  LayoutGrid,
  List,
} from "lucide-react";

function compareAcademicYearsDesc(a: string, b: string): number {
  const numA = parseInt(a, 10);
  const numB = parseInt(b, 10);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numB - numA;
  }
  return b.localeCompare(a, "vi", { numeric: true });
}

function compareGradesDesc(a: string, b: string): number {
  const matchA = a.match(/\d+/);
  const matchB = b.match(/\d+/);
  const numA = matchA ? parseInt(matchA[0], 10) : -1;
  const numB = matchB ? parseInt(matchB[0], 10) : -1;
  if (numA !== numB) return numB - numA;
  return a.localeCompare(b, "vi", { numeric: true });
}

function compareClassNamesAsc(a: string, b: string): number {
  return a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
}

interface TeacherOption {
  id: number;
  name: string;
  email: string;
}

interface ClassroomSubject {
  id: number;
  classroom_id: number;
  name: string;
  teacher_id: number | null;
  is_default: number;
  teacher_name: string | null;
  teacher_email: string | null;
}

interface AdminClassroom {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
  join_code: string;
  class_type: ClassroomType;
  student_count: number;
  exam_count: number;
  assignment_count: number;
  subjects: ClassroomSubject[];
  review_teachers: TeacherOption[];
}

interface StudentRow {
  id: number;
  user_id: number | null;
  student_code: string;
  full_name: string;
  email: string;
  account_username?: string | null;
}

interface ExistingStudentOption {
  selection_key: string;
  source_type: "student" | "user";
  id: number;
  student_id: number | null;
  classroom_id: number;
  classroom_name: string;
  classroom_grade: string;
  is_unassigned: boolean;
  user_id: number | null;
  student_code: string;
  full_name: string;
  email: string;
  already_in_target: boolean;
}

interface SourceClassroomOption {
  id: number;
  name: string;
  grade: string;
  academic_year: string;
  class_type?: string;
}

export default function AdminClassroomsPanel({
  onCountChange,
}: {
  onCountChange?: (count: number) => void;
}) {
  const dialog = useDialog();
  const [classrooms, setClassrooms] = useState<AdminClassroom[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // List filters & tree view state
  const [typeFilter, setTypeFilter] = useState<"all" | ClassroomType>("all");
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "compact">("grid");
  const [nodeOpenMap, setNodeOpenMap] = useState<Record<string, boolean>>({});

  // Selected classroom detail
  const [selectedId, setSelectedIdState] = useState<number | null>(null);
  const [detailClassroom, setDetailClassroom] = useState<AdminClassroom | null>(null);
  const [detailStudents, setDetailStudents] = useState<StudentRow[]>([]);
  const [detailSubjects, setDetailSubjects] = useState<ClassroomSubject[]>([]);
  const [detailReviewTeachers, setDetailReviewTeachers] = useState<TeacherOption[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTabState] = useState<"students" | "subjects" | "stats">("students");

  const setSelectedId = useCallback((next: number | null) => {
    setSelectedIdState(next);
    pushUrlParams({
      classId: next === null ? null : String(next),
      ...(next === null ? { classTab: null } : {}),
    });
  }, []);

  const setDetailTab = useCallback((next: "students" | "subjects" | "stats") => {
    setDetailTabState(next);
    pushUrlParams({
      classTab: next === "students" ? null : next,
    });
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = getUrlSearchParams();
      const classIdRaw = params.get("classId");
      const classIdNum = classIdRaw ? Number(classIdRaw) : NaN;
      if (classIdRaw && Number.isInteger(classIdNum) && classIdNum > 0) {
        setSelectedIdState(classIdNum);
      } else {
        setSelectedIdState(null);
      }

      const tabParam = params.get("classTab");
      if (tabParam === "students" || tabParam === "subjects" || tabParam === "stats") {
        setDetailTabState(tabParam);
      } else {
        setDetailTabState("students");
      }
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  // Create classroom modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createType, setCreateType] = useState<ClassroomType>("regular");
  const [createName, setCreateName] = useState("");
  const [createGrade, setCreateGrade] = useState<string>("Khối 12");
  const [createYear, setCreateYear] = useState<string>(DEFAULT_ACADEMIC_YEAR);
  const [createReviewTeacherIds, setCreateReviewTeacherIds] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Edit classroom modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState("");
  const [editGrade, setEditGrade] = useState<string>("Khối 12");
  const [editYear, setEditYear] = useState<string>(DEFAULT_ACADEMIC_YEAR);
  const [savingEdit, setSavingEdit] = useState(false);

  // Add manual student
  const [showAddStudentForm, setShowAddStudentForm] = useState(false);
  const [stName, setStName] = useState("");
  const [stCode, setStCode] = useState("");
  const [stEmail, setStEmail] = useState("");
  const [stPassword, setStPassword] = useState("");
  const [addingStudent, setAddingStudent] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");

  // Excel import modal
  const [showImportModal, setShowImportModal] = useState(false);

  // Existing student picker modal
  const [showPickerModal, setShowPickerModal] = useState(false);
  const [pickerStudents, setPickerStudents] = useState<ExistingStudentOption[]>([]);
  const [pickerSources, setPickerSources] = useState<SourceClassroomOption[]>([]);
  const [pickerUnassignedCount, setPickerUnassignedCount] = useState<number>(0);
  const [pickerSourceId, setPickerSourceId] = useState<number>(0);
  const [pickerGrade, setPickerGrade] = useState<string>("");
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerSelectedKeys, setPickerSelectedKeys] = useState<string[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerSaving, setPickerSaving] = useState(false);

  // Subject management (regular class)
  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectTeacherId, setNewSubjectTeacherId] = useState<string>("");
  const [addingSubject, setAddingSubject] = useState(false);
  const [savingSubjectId, setSavingSubjectId] = useState<number | null>(null);

  // Review class teacher assignment
  const [addReviewTeacherId, setAddReviewTeacherId] = useState<string>("");
  const [addingReviewTeacher, setAddingReviewTeacher] = useState(false);

  // Reset student password modal
  const [pwTarget, setPwTarget] = useState<StudentRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState("");

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 4000);
  }, []);

  const loadClassrooms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/classrooms");
      if (res.ok) {
        const data = await res.json();
        const list: AdminClassroom[] = data.classrooms || [];
        setClassrooms(list);
        setTeachers(data.teachers || []);
        onCountChange?.(list.length);
      }
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  const loadDetail = useCallback(async (classroomId: number) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/classrooms/${classroomId}`);
      if (res.ok) {
        const data = await res.json();
        setDetailClassroom({
          ...data.classroom,
          student_count: (data.students || []).length,
          exam_count: 0,
          assignment_count: 0,
          subjects: data.subjects || [],
          review_teachers: data.review_teachers || [],
        });
        setDetailStudents(data.students || []);
        setDetailSubjects(data.subjects || []);
        setDetailReviewTeachers(data.review_teachers || []);
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClassrooms();
  }, [loadClassrooms]);

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
    }
  }, [selectedId, loadDetail]);

  const loadExistingStudentsForPicker = useCallback(
    async (targetClassId: number, srcClassId: number, grade: string, q: string) => {
      setPickerLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("excludeClassroomId", String(targetClassId));
        if (srcClassId !== 0) params.set("sourceClassroomId", String(srcClassId));
        if (grade && srcClassId !== -1) params.set("grade", grade);
        if (q.trim()) params.set("q", q.trim());
        const res = await fetch(`/api/classrooms/existing-students?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setPickerStudents(data.students || []);
          setPickerSources(data.sourceClassrooms || []);
          setPickerUnassignedCount(Number(data.unassigned_count || 0));
        }
      } finally {
        setPickerLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (showPickerModal && selectedId) {
      loadExistingStudentsForPicker(selectedId, pickerSourceId, pickerGrade, pickerSearch);
    }
  }, [
    showPickerModal,
    selectedId,
    pickerSourceId,
    pickerGrade,
    pickerSearch,
    loadExistingStudentsForPicker,
  ]);

  function openCreateModal(type: ClassroomType) {
    setCreateType(type);
    setCreateName("");
    setCreateGrade("Khối 12");
    setCreateYear(DEFAULT_ACADEMIC_YEAR);
    setCreateReviewTeacherIds([]);
    setCreateError("");
    setShowCreateModal(true);
  }

  async function handleCreateClassroom(e: React.FormEvent) {
    e.preventDefault();
    if (!createName.trim()) return;
    setCreateError("");
    setCreating(true);
    try {
      const res = await fetch("/api/classrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createName.trim(),
          grade: createGrade,
          academic_year: createYear,
          class_type: createType,
          teacher_ids: createType === "review" ? createReviewTeacherIds : [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(data.error || "Không thể tạo lớp học.");
        return;
      }
      setShowCreateModal(false);
      await loadClassrooms();
      if (data.classroom?.id) {
        setSelectedId(data.classroom.id);
        setDetailTab(createType === "review" ? "students" : "subjects");
      }
      showToast(
        createType === "regular"
          ? `Đã tạo lớp "${createName.trim()}" kèm đủ 13 môn học THPT mặc định.`
          : `Đã tạo lớp ôn tốt nghiệp "${createName.trim()}".`
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteClassroom(cl: { id: number; name: string }) {
    const ok = await dialog.confirm({
      title: "Xóa lớp học",
      message: `Bạn có chắc muốn xóa lớp "${cl.name}" và toàn bộ danh sách học sinh, phân công môn học trong lớp?`,
      confirmText: "Xóa lớp",
      variant: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/classrooms/${cl.id}`, { method: "DELETE" });
    if (res.ok) {
      if (selectedId === cl.id) {
        setSelectedId(null);
        setDetailClassroom(null);
      }
      await loadClassrooms();
      showToast(`Đã xóa lớp "${cl.name}".`);
    }
  }

  function openEditClassroom() {
    if (!detailClassroom) return;
    setEditName(detailClassroom.name);
    setEditGrade(
      (GRADE_OPTIONS as readonly string[]).includes(detailClassroom.grade)
        ? detailClassroom.grade
        : "Khối 12"
    );
    setEditYear(
      (ACADEMIC_YEAR_OPTIONS as readonly string[]).includes(detailClassroom.academic_year)
        ? detailClassroom.academic_year
        : DEFAULT_ACADEMIC_YEAR
    );
    setShowEditModal(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !editName.trim()) return;
    setSavingEdit(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/classrooms/${selectedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          grade: editGrade,
          academic_year: editYear,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Không thể cập nhật thông tin lớp.");
        return;
      }
      setShowEditModal(false);
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast("Đã cập nhật thông tin lớp học.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAddStudentManual(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !stName.trim()) return;
    setErrorMsg("");
    setAddingStudent(true);
    try {
      const res = await fetch(`/api/classrooms/${selectedId}/students`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: stName.trim(),
          student_code: stCode.trim(),
          email: stEmail.trim(),
          password: stPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Không thể thêm học sinh.");
        return;
      }
      setStName("");
      setStCode("");
      setStEmail("");
      setStPassword("");
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast(
        data.account_created
          ? `Đã thêm học sinh và tạo tài khoản đăng nhập mới.`
          : `Đã thêm học sinh vào lớp.`
      );
    } finally {
      setAddingStudent(false);
    }
  }

  async function handleRemoveStudent(studentId: number, fullName: string) {
    if (!selectedId) return;
    const ok = await dialog.confirm({
      title: "Xóa học sinh khỏi lớp",
      message: `Xóa học sinh "${fullName}" khỏi lớp này? (Tài khoản học sinh vẫn được giữ nguyên).`,
      confirmText: "Xóa khỏi lớp",
      variant: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/classrooms/${selectedId}/students?studentId=${studentId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast(`Đã xóa ${fullName} khỏi lớp.`);
    }
  }

  async function handleAddPickedStudents() {
    if (!selectedId || pickerSelectedKeys.length === 0) return;
    setPickerSaving(true);
    setErrorMsg("");
    try {
      const existingStudentIds: number[] = [];
      const existingUserIds: number[] = [];
      for (const key of pickerSelectedKeys) {
        if (key.startsWith("student:")) {
          const sid = Number(key.slice("student:".length));
          if (Number.isInteger(sid) && sid > 0) existingStudentIds.push(sid);
        } else if (key.startsWith("user:")) {
          const uid = Number(key.slice("user:".length));
          if (Number.isInteger(uid) && uid > 0) existingUserIds.push(uid);
        }
      }

      const res = await fetch(`/api/classrooms/${selectedId}/students`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          existing_student_ids: existingStudentIds,
          existing_user_ids: existingUserIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Không thể thêm học sinh đã chọn.");
        return;
      }
      setShowPickerModal(false);
      setPickerSelectedKeys([]);
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast(data.message || `Đã thêm ${data.added_count} học sinh vào lớp.`);
    } finally {
      setPickerSaving(false);
    }
  }

  async function handleAssignSubjectTeacher(subjectId: number, teacherIdStr: string) {
    if (!selectedId) return;
    setSavingSubjectId(subjectId);
    setErrorMsg("");
    try {
      const teacherId = teacherIdStr ? Number(teacherIdStr) : null;
      const res = await fetch(`/api/classrooms/${selectedId}/subjects`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject_id: subjectId, teacher_id: teacherId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Không thể phân công giáo viên.");
        return;
      }
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast(
        data.subject?.teacher_name
          ? `Đã phân công GV ${data.subject.teacher_name} dạy môn ${data.subject.name}.`
          : `Đã gỡ phân công giáo viên môn ${data.subject?.name || ""}.`
      );
    } finally {
      setSavingSubjectId(null);
    }
  }

  async function handleAddCustomSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !newSubjectName.trim()) return;
    setAddingSubject(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/classrooms/${selectedId}/subjects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSubjectName.trim(),
          teacher_id: newSubjectTeacherId ? Number(newSubjectTeacherId) : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Không thể thêm môn học.");
        return;
      }
      setNewSubjectName("");
      setNewSubjectTeacherId("");
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast(`Đã thêm môn "${data.subject?.name}" vào lớp.`);
    } finally {
      setAddingSubject(false);
    }
  }

  async function handleDeleteSubject(subj: ClassroomSubject) {
    if (!selectedId) return;
    const ok = await dialog.confirm({
      title: "Xóa môn học",
      message: `Xóa môn "${subj.name}" khỏi lớp này?`,
      confirmText: "Xóa môn",
      variant: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/classrooms/${selectedId}/subjects?subjectId=${subj.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast(`Đã xóa môn "${subj.name}".`);
    }
  }

  async function handleAddReviewTeacher(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !addReviewTeacherId) return;
    setAddingReviewTeacher(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/classrooms/${selectedId}/teachers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacher_id: Number(addReviewTeacherId) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || "Không thể thêm giáo viên.");
        return;
      }
      setAddReviewTeacherId("");
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast(`Đã thêm giáo viên ${data.teacher?.name || ""} vào lớp ôn tốt nghiệp.`);
    } finally {
      setAddingReviewTeacher(false);
    }
  }

  async function handleRemoveReviewTeacher(teacher: TeacherOption) {
    if (!selectedId) return;
    const res = await fetch(`/api/classrooms/${selectedId}/teachers?teacherId=${teacher.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await Promise.all([loadDetail(selectedId), loadClassrooms()]);
      showToast(`Đã gỡ giáo viên ${teacher.name} khỏi lớp.`);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !pwTarget) return;
    setPwError("");
    if (newPassword.length < 6) {
      setPwError("Mật khẩu mới phải có tối thiểu 6 ký tự.");
      return;
    }
    setSavingPw(true);
    try {
      const res = await fetch(`/api/classrooms/${selectedId}/students`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: pwTarget.id, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPwError(data.error || "Không thể đổi mật khẩu.");
        return;
      }
      setPwTarget(null);
      setNewPassword("");
      showToast(data.message || "Đã cập nhật mật khẩu học sinh.");
      loadDetail(selectedId);
    } finally {
      setSavingPw(false);
    }
  }

  const filteredClassrooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classrooms.filter((cl) => {
      if (typeFilter !== "all" && cl.class_type !== typeFilter) return false;
      if (gradeFilter !== "all" && cl.grade !== gradeFilter) return false;
      if (q) {
        const matchName = cl.name.toLowerCase().includes(q);
        const matchSubj = cl.subjects.some(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.teacher_name || "").toLowerCase().includes(q)
        );
        const matchRT = cl.review_teachers.some((t) => t.name.toLowerCase().includes(q));
        if (!matchName && !matchSubj && !matchRT) return false;
      }
      return true;
    });
  }, [classrooms, typeFilter, gradeFilter, searchQuery]);

  const classroomTree = useMemo(() => {
    const byYear = new Map<string, AdminClassroom[]>();
    for (const cl of filteredClassrooms) {
      const yr = (cl.academic_year || "").trim() || "Chưa rõ năm học";
      if (!byYear.has(yr)) byYear.set(yr, []);
      byYear.get(yr)!.push(cl);
    }

    const sortedYears = [...byYear.entries()].sort(([a], [b]) =>
      compareAcademicYearsDesc(a, b)
    );

    return sortedYears.map(([year, list]) => {
      const regularList = list.filter((c) => c.class_type !== "review");
      const reviewList = list
        .filter((c) => c.class_type === "review")
        .sort((a, b) => compareClassNamesAsc(a.name, b.name));

      const byGrade = new Map<string, AdminClassroom[]>();
      for (const cl of regularList) {
        const g = (cl.grade || "").trim() || "Khác";
        if (!byGrade.has(g)) byGrade.set(g, []);
        byGrade.get(g)!.push(cl);
      }

      const regularGrades = [...byGrade.entries()]
        .sort(([a], [b]) => compareGradesDesc(a, b))
        .map(([grade, gradeClasses]) => {
          const sorted = [...gradeClasses].sort((a, b) =>
            compareClassNamesAsc(a.name, b.name)
          );
          return {
            grade,
            classes: sorted,
            studentCount: sorted.reduce((sum, c) => sum + (c.student_count || 0), 0),
          };
        });

      return {
        year,
        totalClasses: list.length,
        totalStudents: list.reduce((sum, c) => sum + (c.student_count || 0), 0),
        regularCount: regularList.length,
        regularStudents: regularList.reduce((sum, c) => sum + (c.student_count || 0), 0),
        regularGrades,
        reviewClasses: reviewList,
        reviewStudents: reviewList.reduce((sum, c) => sum + (c.student_count || 0), 0),
      };
    });
  }, [filteredClassrooms]);

  const isSearching = searchQuery.trim().length > 0;

  function isTreeNodeOpen(key: string, defaultOpen: boolean): boolean {
    if (isSearching) return true;
    return nodeOpenMap[key] ?? defaultOpen;
  }

  function toggleTreeNode(key: string, defaultOpen: boolean) {
    setNodeOpenMap((prev) => ({
      ...prev,
      [key]: !(prev[key] ?? defaultOpen),
    }));
  }

  function setAllTreeNodes(open: boolean) {
    const next: Record<string, boolean> = {};
    for (const yr of classroomTree) {
      next[`year:${yr.year}`] = open;
      for (const gr of yr.regularGrades) {
        next[`grade:${yr.year}:${gr.grade}`] = open;
      }
      if (yr.reviewClasses.length > 0) {
        next[`review:${yr.year}`] = open;
      }
    }
    setNodeOpenMap(next);
  }

  const filteredDetailStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return detailStudents;
    return detailStudents.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        (s.student_code || "").toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q)
    );
  }, [detailStudents, studentSearch]);

  const selectablePickerStudents = useMemo(
    () => pickerStudents.filter((s) => !s.already_in_target),
    [pickerStudents]
  );

  // ==================== DETAIL VIEW ====================
  if (selectedId && detailClassroom) {
    const isReview = detailClassroom.class_type === "review";
    const assignedSubjectsCount = detailSubjects.filter((s) => s.teacher_id !== null).length;

    return (
      <div className="space-y-5">
        {toastMsg && (
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="flex items-center justify-between gap-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button onClick={() => setErrorMsg("")} className="text-red-500 hover:text-red-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Top Breadcrumb + Header */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setDetailClassroom(null);
                  setErrorMsg("");
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại danh sách lớp</span>
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">{detailClassroom.name}</h2>
                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                    isReview
                      ? "bg-amber-100 text-amber-800"
                      : "bg-blue-100 text-blue-700"
                  }`}
                >
                  {isReview ? "Lớp ôn tốt nghiệp" : "Lớp chính khóa"}
                </span>
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {detailClassroom.grade} · {detailClassroom.academic_year}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                {detailStudents.length} học sinh
                {isReview
                  ? ` · ${detailReviewTeachers.length} giáo viên phụ trách`
                  : ` · ${assignedSubjectsCount}/${detailSubjects.length} môn đã phân công giáo viên`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openEditClassroom}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Sửa lớp</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteClassroom(detailClassroom)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 hover:bg-red-50 text-xs font-semibold text-red-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa lớp</span>
              </button>
            </div>
          </div>

          {/* Detail Sub-tabs */}
          <div className="flex flex-wrap gap-1.5 mt-4 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setDetailTab("students")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                detailTab === "students"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Học sinh ({detailStudents.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setDetailTab("subjects")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                detailTab === "subjects"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {isReview ? <UserCheck className="w-3.5 h-3.5" /> : <BookOpen className="w-3.5 h-3.5" />}
              <span>
                {isReview
                  ? `Giáo viên phụ trách (${detailReviewTeachers.length})`
                  : `Môn học & Giáo viên (${assignedSubjectsCount}/${detailSubjects.length})`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setDetailTab("stats")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                detailTab === "stats"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Thống kê & Bảng điểm</span>
            </button>
          </div>
        </div>

        {/* TAB 1: STUDENTS */}
        {detailTab === "students" && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Tìm học sinh theo tên, mã HS, tài khoản..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPickerSelectedKeys([]);
                    setPickerSourceId(0);
                    setPickerGrade("");
                    setPickerSearch("");
                    setShowPickerModal(true);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    isReview
                      ? "bg-amber-500 hover:bg-amber-600 text-white shadow-xs"
                      : "bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Chọn HS từ hệ thống</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold transition cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Nhập từ Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddStudentForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Thêm HS thủ công</span>
                </button>
              </div>
            </div>

            {showAddStudentForm && (
              <form
                onSubmit={handleAddStudentManual}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Họ và tên *
                  </label>
                  <input
                    required
                    value={stName}
                    onChange={(e) => setStName(e.target.value)}
                    placeholder="VD: Nguyễn Văn An"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Mã HS</label>
                  <input
                    value={stCode}
                    onChange={(e) => setStCode(e.target.value)}
                    placeholder="VD: HS001"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tên đăng nhập / Email
                  </label>
                  <input
                    value={stEmail}
                    onChange={(e) => setStEmail(e.target.value)}
                    placeholder="VD: hs001"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Mật khẩu (mặc định 123456)
                  </label>
                  <input
                    value={stPassword}
                    onChange={(e) => setStPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={addingStudent}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold py-2 px-3 rounded-lg cursor-pointer"
                  >
                    {addingStudent ? "Đang thêm..." : "Lưu HS"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddStudentForm(false)}
                    className="px-2.5 py-2 text-xs text-slate-500 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </form>
            )}

            {detailLoading ? (
              <div className="py-10 text-center text-sm text-slate-400">Đang tải danh sách học sinh...</div>
            ) : filteredDetailStudents.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
                <Users className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-600">Chưa có học sinh nào trong lớp</p>
                <p className="text-xs text-slate-400 mt-1">
                  {isReview
                    ? 'Bấm "Chọn HS từ các lớp hiện có" để lấy học sinh từ các lớp chính khóa.'
                    : 'Bạn có thể nhập từ Excel, chọn HS có sẵn hoặc thêm thủ công.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold text-slate-500 border-b border-slate-200">
                      <th className="py-2.5 px-3 w-12">#</th>
                      <th className="py-2.5 px-3">Họ và tên</th>
                      <th className="py-2.5 px-3">Mã HS</th>
                      <th className="py-2.5 px-3">Tài khoản đăng nhập</th>
                      <th className="py-2.5 px-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDetailStudents.map((st, idx) => (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-xs text-slate-400">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">{st.full_name}</td>
                        <td className="py-2.5 px-3 text-xs font-mono text-slate-600">
                          {st.student_code || "—"}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">
                          {st.account_username || st.email || (
                            <span className="text-slate-400 italic">Chưa có tài khoản</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPwTarget(st);
                                setNewPassword("");
                                setPwError("");
                                setShowNewPw(false);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                              title="Đổi mật khẩu học sinh"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveStudent(st.id, st.full_name)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              title="Xóa khỏi lớp"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SUBJECTS & TEACHERS (regular) OR REVIEW TEACHERS (review) */}
        {detailTab === "subjects" && !isReview && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800">Danh sách môn học & Phân công giáo viên</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Giáo viên được gán vào môn nào sẽ chỉ xem và quản lý đề thi, bài tập, bảng điểm của đúng môn đó trong lớp.
                </p>
              </div>
            </div>

            {/* Add custom subject form */}
            <form
              onSubmit={handleAddCustomSubject}
              className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-100 flex flex-wrap items-end gap-3"
            >
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-semibold text-blue-900 mb-1">
                  Thêm môn học mới cho lớp
                </label>
                <input
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="VD: Giáo dục địa phương, Chuyên đề Hóa..."
                  className="w-full px-3 py-2 text-sm bg-white border border-blue-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="min-w-[200px]">
                <label className="block text-xs font-semibold text-blue-900 mb-1">
                  Giáo viên phụ trách (tùy chọn)
                </label>
                <select
                  value={newSubjectTeacherId}
                  onChange={(e) => setNewSubjectTeacherId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-blue-200 rounded-lg"
                >
                  <option value="">-- Chưa phân công --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.email})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={addingSubject || !newSubjectName.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addingSubject ? "Đang thêm..." : "Thêm môn"}</span>
              </button>
            </form>

            {/* Subjects grid/table */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {detailSubjects.map((subj) => (
                <div
                  key={subj.id}
                  className={`p-3.5 rounded-xl border transition ${
                    subj.teacher_id
                      ? "bg-white border-emerald-200 shadow-2xs"
                      : "bg-slate-50/70 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-sm text-slate-800 truncate">{subj.name}</span>
                      {!subj.is_default && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 shrink-0">
                          Môn mới
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSubject(subj)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                      title="Xóa môn này khỏi lớp"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Giáo viên giảng dạy
                  </label>
                  <select
                    value={subj.teacher_id ?? ""}
                    disabled={savingSubjectId === subj.id}
                    onChange={(e) => handleAssignSubjectTeacher(subj.id, e.target.value)}
                    className={`w-full px-2.5 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      subj.teacher_id
                        ? "bg-emerald-50/60 border-emerald-300 text-emerald-900 font-semibold"
                        : "bg-white border-slate-200 text-slate-600"
                    }`}
                  >
                    <option value="">-- Chưa phân công --</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.email})
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        {detailTab === "subjects" && isReview && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div>
              <h3 className="font-bold text-slate-800">Giáo viên phụ trách lớp ôn tốt nghiệp</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Lớp ôn tốt nghiệp không chia theo danh sách môn — giáo viên được gán vào đây sẽ quản lý đề thi, bài tập, đấu trường và điểm số của lớp này.
              </p>
            </div>

            <form
              onSubmit={handleAddReviewTeacher}
              className="flex flex-wrap items-center gap-2.5 p-3.5 rounded-xl bg-amber-50/60 border border-amber-200"
            >
              <select
                value={addReviewTeacherId}
                onChange={(e) => setAddReviewTeacherId(e.target.value)}
                className="flex-1 min-w-[220px] px-3 py-2 text-sm bg-white border border-amber-200 rounded-lg"
              >
                <option value="">-- Chọn giáo viên để phân công --</option>
                {teachers
                  .filter((t) => !detailReviewTeachers.some((rt) => rt.id === t.id))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.email})
                    </option>
                  ))}
              </select>
              <button
                type="submit"
                disabled={addingReviewTeacher || !addReviewTeacherId}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Thêm giáo viên</span>
              </button>
            </form>

            {detailReviewTeachers.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
                Chưa có giáo viên nào được phân công cho lớp ôn tốt nghiệp này.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {detailReviewTeachers.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between px-4 py-3 bg-white hover:bg-slate-50"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-800">{t.name}</div>
                      <div className="text-xs text-slate-500">{t.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveReviewTeacher(t)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Gỡ</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: STATISTICS */}
        {detailTab === "stats" && (
          <ClassroomStatisticsPanel classroomId={detailClassroom.id} />
        )}

        {/* MODAL: PICK EXISTING STUDENTS */}
        {showPickerModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">
                    Chọn học sinh hiện có vào lớp {detailClassroom.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Chọn từ tất cả học sinh trong hệ thống (bao gồm học sinh ở lớp khác và học sinh chưa thuộc lớp nào) mà không tạo mới tài khoản.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPickerModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Filters */}
              <div className="p-4 bg-slate-50 border-b border-slate-200 grid sm:grid-cols-3 gap-2.5">
                <select
                  value={pickerSourceId}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    setPickerSourceId(nextVal);
                    if (nextVal === -1) setPickerGrade("");
                  }}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                >
                  <option value={0}>Tất cả học sinh (gồm chưa có lớp)</option>
                  <option value={-1}>
                    Chưa thuộc lớp nào ({pickerUnassignedCount} HS)
                  </option>
                  {pickerSources
                    .filter((c) => !pickerGrade || c.grade === pickerGrade)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.grade}
                        {c.class_type === "review" ? " · Ôn TN" : ""} · {c.academic_year})
                      </option>
                    ))}
                </select>
                <select
                  value={pickerGrade}
                  disabled={pickerSourceId === -1}
                  onChange={(e) => {
                    setPickerGrade(e.target.value);
                    if (pickerSourceId > 0) setPickerSourceId(0);
                  }}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl disabled:opacity-50"
                >
                  <option value="">Tất cả khối</option>
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="Tìm tên, mã HS, tài khoản..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Select all bar */}
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-600">
                  Tìm thấy <strong>{pickerStudents.length}</strong> học sinh ({selectablePickerStudents.length} chưa vào lớp này)
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setPickerSelectedKeys(selectablePickerStudents.map((s) => s.selection_key))
                    }
                    className="font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    Chọn tất cả ({selectablePickerStudents.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerSelectedKeys([])}
                    className="font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>

              {/* Student list */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {pickerLoading ? (
                  <div className="py-12 text-center text-sm text-slate-400">Đang tải danh sách...</div>
                ) : pickerStudents.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    Không tìm thấy học sinh phù hợp.
                  </div>
                ) : (
                  pickerStudents.map((st) => {
                    const checked = pickerSelectedKeys.includes(st.selection_key);
                    return (
                      <label
                        key={st.selection_key}
                        className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm transition ${
                          st.already_in_target
                            ? "bg-slate-50 opacity-60 cursor-not-allowed"
                            : checked
                            ? "bg-blue-50/70 cursor-pointer"
                            : "hover:bg-slate-50 cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            disabled={st.already_in_target}
                            checked={checked || st.already_in_target}
                            onChange={() => {
                              if (st.already_in_target) return;
                              setPickerSelectedKeys((prev) =>
                                prev.includes(st.selection_key)
                                  ? prev.filter((x) => x !== st.selection_key)
                                  : [...prev, st.selection_key]
                              );
                            }}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">
                              {st.full_name}
                              {st.student_code && (
                                <span className="ml-2 text-xs font-mono text-slate-400">
                                  {st.student_code}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {st.email || "Chưa có tài khoản"}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                              st.is_unassigned
                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {st.classroom_name}
                          </span>
                          {st.already_in_target && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                              Đã trong lớp
                            </span>
                          )}
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Đã chọn: <strong className="text-blue-700">{pickerSelectedKeys.length}</strong> học sinh
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPickerModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={pickerSelectedKeys.length === 0 || pickerSaving}
                    onClick={handleAddPickedStudents}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {pickerSaving
                        ? "Đang thêm..."
                        : `Thêm ${pickerSelectedKeys.length} học sinh vào lớp`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: EXCEL IMPORT */}
        {showImportModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-slate-900">
                  Nhập danh sách học sinh từ Excel - Lớp {detailClassroom.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ExcelStudentImporter
                classroomId={detailClassroom.id}
                classroomName={detailClassroom.name}
                onImported={() => {
                  loadDetail(detailClassroom.id);
                  loadClassrooms();
                }}
              />
            </div>
          </div>
        )}

        {/* MODAL: EDIT CLASSROOM */}
        {showEditModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveEdit}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Chỉnh sửa thông tin lớp</h3>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tên lớp *</label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Khối *</label>
                  <select
                    value={editGrade}
                    onChange={(e) => setEditGrade(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {GRADE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Năm học *</label>
                  <select
                    value={editYear}
                    onChange={(e) => setEditYear(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {ACADEMIC_YEAR_OPTIONS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingEdit ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL: RESET STUDENT PASSWORD */}
        {pwTarget && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleResetPassword}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Đổi mật khẩu học sinh</h3>
                <button
                  type="button"
                  onClick={() => setPwTarget(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Học sinh: <strong>{pwTarget.full_name}</strong> ({pwTarget.email || "Chưa có tài khoản"})
              </p>
              {pwError && (
                <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {pwError}
                </div>
              )}
              <div className="relative">
                <input
                  type={showNewPw ? "text" : "password"}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)"
                  className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-200 rounded-xl"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPwTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingPw}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingPw ? "Đang lưu..." : "Cập nhật mật khẩu"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ==================== LIST VIEW ====================
  const regularCount = classrooms.filter((c) => c.class_type === "regular").length;
  const reviewCount = classrooms.filter((c) => c.class_type === "review").length;

  return (
    <div className="space-y-5">
      {toastMsg && (
        <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header + Create buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Quản lý Lớp học & Phân công Môn</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tạo lớp chính khóa (tự động có 13 môn THPT), phân công giáo viên từng môn, hoặc tạo lớp ôn tốt nghiệp ghép học sinh từ các lớp hiện có.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openCreateModal("regular")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo lớp chính khóa</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal("review")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Tạo lớp ôn tốt nghiệp</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all" as const, label: `Tất cả (${classrooms.length})` },
            { id: "regular" as const, label: `Lớp chính khóa (${regularCount})` },
            { id: "review" as const, label: `Ôn tốt nghiệp (${reviewCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                typeFilter === tab.id
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
          >
            <option value="all">Tất cả khối</option>
            {GRADE_OPTIONS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên lớp, môn, GV..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl w-48 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {classroomTree.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAllTreeNodes(true)}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                title="Mở tất cả các nhánh"
              >
                Mở tất cả
              </button>
              <button
                type="button"
                onClick={() => setAllTreeNodes(false)}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                title="Thu gọn tất cả các nhánh"
              >
                Thu gọn
              </button>
            </div>
          )}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200/80">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              title="Hiển thị dạng thẻ"
              className={`p-1.5 rounded-md transition cursor-pointer ${
                viewMode === "grid"
                  ? "bg-white text-blue-600 shadow-2xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("compact")}
              title="Hiển thị dạng dòng gọn"
              className={`p-1.5 rounded-md transition cursor-pointer ${
                viewMode === "compact"
                  ? "bg-white text-blue-600 shadow-2xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Classrooms Tree View */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filteredClassrooms.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
          <GraduationCap className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <div className="font-semibold text-slate-700">Chưa có lớp học nào</div>
          <p className="text-xs text-slate-500 mt-1">
            Hãy tạo lớp chính khóa hoặc lớp ôn tốt nghiệp để bắt đầu quản lý học sinh và phân công giáo viên.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {(() => {
            const renderClassroomItem = (cl: AdminClassroom) => {
              const isReview = cl.class_type === "review";
              const assignedSubjs = cl.subjects.filter((s) => s.teacher_id !== null);

              if (viewMode === "compact") {
                return (
                  <div
                    key={cl.id}
                    onClick={() => {
                      setSelectedId(cl.id);
                      setDetailTab("students");
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(cl.id);
                        setDetailTab("students");
                      }
                    }}
                    className={`group bg-white rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:shadow-xs transition cursor-pointer ${
                      isReview
                        ? "border-amber-200/80 hover:border-amber-400"
                        : "border-slate-200/90 hover:border-blue-300"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        className={`font-bold text-sm shrink-0 ${
                          isReview
                            ? "text-amber-900 group-hover:text-amber-700"
                            : "text-slate-900 group-hover:text-blue-700"
                        }`}
                      >
                        {cl.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {isReview ? (
                          cl.review_teachers.length > 0 ? (
                            cl.review_teachers.map((t) => (
                              <span
                                key={t.id}
                                className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200"
                              >
                                GV: {t.name}
                              </span>
                            ))
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">
                              Chưa phân công GV
                            </span>
                          )
                        ) : assignedSubjs.length > 0 ? (
                          <>
                            {assignedSubjs.slice(0, 3).map((s) => (
                              <span
                                key={s.id}
                                className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200"
                              >
                                {s.name}: {s.teacher_name}
                              </span>
                            ))}
                            {assignedSubjs.length > 3 && (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                +{assignedSubjs.length - 3} môn
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">
                            Chưa phân công GV
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
                      <span>
                        <strong className="text-slate-800">{cl.student_count}</strong> HS
                      </span>
                      <span className="hidden sm:inline text-slate-400">
                        {isReview
                          ? `${cl.review_teachers.length} GV`
                          : `${assignedSubjs.length}/${cl.subjects.length} môn`}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteClassroom(cl);
                        }}
                        className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Xóa lớp"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-semibold text-blue-600 group-hover:translate-x-0.5 transition">
                        Quản lý →
                      </span>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={cl.id}
                  onClick={() => {
                    setSelectedId(cl.id);
                    setDetailTab("students");
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(cl.id);
                      setDetailTab("students");
                    }
                  }}
                  className={`group bg-white rounded-2xl border p-4 flex flex-col justify-between hover:shadow-md transition cursor-pointer ${
                    isReview
                      ? "border-amber-200/90 hover:border-amber-400"
                      : "border-slate-200/90 hover:border-blue-300"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        className={`text-base font-bold transition ${
                          isReview
                            ? "text-amber-950 group-hover:text-amber-700"
                            : "text-slate-900 group-hover:text-blue-700"
                        }`}
                      >
                        {cl.name}
                      </h3>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteClassroom(cl);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-80 group-hover:opacity-100 cursor-pointer shrink-0"
                        title="Xóa lớp"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {isReview ? (
                        cl.review_teachers.length > 0 ? (
                          cl.review_teachers.map((t) => (
                            <span
                              key={t.id}
                              className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200"
                            >
                              GV: {t.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">
                            Chưa phân công giáo viên
                          </span>
                        )
                      ) : assignedSubjs.length > 0 ? (
                        <>
                          {assignedSubjs.slice(0, 3).map((s) => (
                            <span
                              key={s.id}
                              className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200"
                            >
                              {s.name}: {s.teacher_name}
                            </span>
                          ))}
                          {assignedSubjs.length > 3 && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                              +{assignedSubjs.length - 3} môn
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">
                          {cl.subjects.length} môn · Chưa phân công GV
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      <strong className="text-slate-800">{cl.student_count}</strong> học sinh
                    </span>
                    <span>
                      {isReview
                        ? `${cl.review_teachers.length} GV`
                        : `${assignedSubjs.length}/${cl.subjects.length} môn có GV`}
                    </span>
                    <span className="font-semibold text-blue-600 group-hover:translate-x-0.5 transition">
                      Quản lý →
                    </span>
                  </div>
                </div>
              );
            };

            return classroomTree.map((yr, yearIdx) => {
              const yearKey = `year:${yr.year}`;
              const yearOpen = isTreeNodeOpen(yearKey, yearIdx === 0);

              return (
                <div
                  key={yr.year}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
                >
                  {/* Level 1: Academic Year */}
                  <button
                    type="button"
                    onClick={() => toggleTreeNode(yearKey, yearIdx === 0)}
                    className="w-full px-5 py-3.5 bg-slate-50/90 hover:bg-slate-100/80 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      {yearOpen ? (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      {yearOpen ? (
                        <FolderOpen className="w-5 h-5 text-blue-600 shrink-0" />
                      ) : (
                        <Folder className="w-5 h-5 text-slate-400 shrink-0" />
                      )}
                      <span className="font-bold text-slate-900 text-sm sm:text-base">
                        Năm học {yr.year}
                      </span>
                      {yearIdx === 0 && (
                        <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                          Hiện tại
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {yr.regularCount > 0 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">
                          {yr.regularCount} lớp chính khóa
                        </span>
                      )}
                      {yr.reviewClasses.length > 0 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold border border-amber-200/70">
                          {yr.reviewClasses.length} lớp ôn tốt nghiệp
                        </span>
                      )}
                      <span className="text-slate-500 font-medium">
                        · {yr.totalStudents} học sinh
                      </span>
                    </div>
                  </button>

                  {yearOpen && (
                    <div className="p-4 sm:p-5 space-y-5">
                      {/* Branch A: Regular Classes grouped by Grade (12 -> 11 -> 10) */}
                      {yr.regularGrades.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700">
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>
                              Lớp chính khóa ({yr.regularCount} lớp · {yr.regularStudents} HS)
                            </span>
                          </div>

                          <div className="pl-3 sm:pl-4 border-l-2 border-blue-100 space-y-3">
                            {yr.regularGrades.map((gr) => {
                              const gradeKey = `grade:${yr.year}:${gr.grade}`;
                              const gradeOpen = isTreeNodeOpen(gradeKey, true);
                              return (
                                <div key={gr.grade} className="space-y-2.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleTreeNode(gradeKey, true)}
                                    className="w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-blue-50/60 hover:bg-blue-50 border border-blue-100 text-left transition cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2">
                                      {gradeOpen ? (
                                        <ChevronDown className="w-4 h-4 text-blue-600 shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-4 h-4 text-blue-600 shrink-0" />
                                      )}
                                      <span className="font-bold text-sm text-slate-800">
                                        {gr.grade}
                                      </span>
                                    </div>
                                    <span className="text-xs font-semibold text-blue-700">
                                      {gr.classes.length} lớp · {gr.studentCount} học sinh
                                    </span>
                                  </button>

                                  {gradeOpen && (
                                    <div
                                      className={
                                        viewMode === "compact"
                                          ? "pl-2 sm:pl-4 space-y-2"
                                          : "pl-2 sm:pl-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
                                      }
                                    >
                                      {gr.classes.map((cl) => renderClassroomItem(cl))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Branch B: Graduation Review Classes (separate amber branch) */}
                      {yr.reviewClasses.length > 0 && (
                        <div className="space-y-2.5">
                          {(() => {
                            const reviewKey = `review:${yr.year}`;
                            const reviewOpen = isTreeNodeOpen(reviewKey, true);
                            return (
                              <>
                                <button
                                  type="button"
                                  onClick={() => toggleTreeNode(reviewKey, true)}
                                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50/80 hover:bg-amber-100/70 border border-amber-200/80 text-left transition cursor-pointer"
                                >
                                  <div className="flex items-center gap-2">
                                    {reviewOpen ? (
                                      <ChevronDown className="w-4 h-4 text-amber-700 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4 text-amber-700 shrink-0" />
                                    )}
                                    <GraduationCap className="w-4 h-4 text-amber-700 shrink-0" />
                                    <span className="font-bold text-sm text-amber-900">
                                      Ôn thi tốt nghiệp
                                    </span>
                                  </div>
                                  <span className="text-xs font-semibold text-amber-800">
                                    {yr.reviewClasses.length} lớp · {yr.reviewStudents} học sinh
                                  </span>
                                </button>

                                {reviewOpen && (
                                  <div className="pl-3 sm:pl-4 border-l-2 border-amber-200/80">
                                    <div
                                      className={
                                        viewMode === "compact"
                                          ? "space-y-2"
                                          : "grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
                                      }
                                    >
                                      {yr.reviewClasses.map((cl) => renderClassroomItem(cl))}
                                    </div>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* MODAL: CREATE CLASSROOM */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateClassroom}
            className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {createType === "regular" ? "Tạo lớp chính khóa mới" : "Tạo lớp ôn tốt nghiệp mới"}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Type switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setCreateType("regular")}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  createType === "regular"
                    ? "bg-white text-blue-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Lớp chính khóa (có 13 môn)
              </button>
              <button
                type="button"
                onClick={() => setCreateType("review")}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  createType === "review"
                    ? "bg-white text-amber-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Lớp ôn tốt nghiệp (ghép HS)
              </button>
            </div>

            {createError && (
              <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                {createError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên lớp học *
              </label>
              <input
                required
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder={
                  createType === "regular"
                    ? "VD: 12A1, 11B2, 10A3..."
                    : "VD: Ôn TN Hóa 12 - Thầy Minh, Ôn TN Sinh 12 - Nhóm 1..."
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Khối *</label>
                <select
                  value={createGrade}
                  onChange={(e) => setCreateGrade(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Năm học *</label>
                <select
                  value={createYear}
                  onChange={(e) => setCreateYear(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {ACADEMIC_YEAR_OPTIONS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {createType === "regular" ? (
              <div className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-xl p-3 leading-relaxed">
                Sau khi tạo lớp, hệ thống tự động khởi tạo sẵn <strong>13 môn THPT chuẩn GDPT 2018</strong> (Toán, Ngữ văn, Tiếng Anh, Vật lý, Hóa học, Sinh học, Lịch sử, Địa lý, GDKT&PL, Tin học, Công nghệ, GDTC, GDQP-AN). Bạn có thể thêm môn mới và phân công giáo viên từng môn ngay sau đó.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed">
                  Lớp ôn tốt nghiệp không chia theo danh sách môn. Sau khi tạo lớp, bạn có thể <strong>chọn học sinh hiện có từ các lớp chính khóa</strong> để ghép vào lớp mà không cần tạo lại tài khoản.
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Chọn giáo viên phụ trách (có thể chọn nhiều hoặc thêm sau)
                  </label>
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {teachers.length === 0 ? (
                      <div className="p-3 text-xs text-slate-400">Chưa có tài khoản giáo viên nào.</div>
                    ) : (
                      teachers.map((t) => {
                        const checked = createReviewTeacherIds.includes(t.id);
                        return (
                          <label
                            key={t.id}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCreateReviewTeacherIds((prev) =>
                                  prev.includes(t.id)
                                    ? prev.filter((id) => id !== t.id)
                                    : [...prev, t.id]
                                )
                              }
                              className="w-3.5 h-3.5 rounded border-slate-300 text-amber-600"
                            />
                            <span className="font-medium text-slate-800">{t.name}</span>
                            <span className="text-slate-400">({t.email})</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creating}
                className={`px-4 py-2.5 rounded-xl text-white text-xs font-semibold cursor-pointer ${
                  createType === "regular"
                    ? "bg-blue-600 hover:bg-blue-700"
                    : "bg-amber-500 hover:bg-amber-600"
                }`}
              >
                {creating ? "Đang tạo..." : "Tạo lớp ngay"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

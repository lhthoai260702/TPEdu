import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  computeTeacherClassroomMetricsBatch,
  getTeacherAccessibleClassrooms,
} from "@/lib/classroom-access";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "teacher") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!user.permissions.classes) {
    return NextResponse.json(
      { error: "Tài khoản chưa được cấp quyền Quản lý lớp học." },
      { status: 403 }
    );
  }

  const db = await getDb();

  const classrooms = (await getTeacherAccessibleClassrooms(db, user.id)).sort((a, b) =>
    a.name.localeCompare(b.name, "vi")
  );

  const metricsByClass = await computeTeacherClassroomMetricsBatch(db, classrooms, user.id, {
    includeAssignmentStats: true,
  });

  const enriched = classrooms.map((cl) => {
    const m = metricsByClass.get(cl.id);
    return {
      id: cl.id,
      name: cl.name,
      grade: cl.grade,
      academic_year: cl.academic_year,
      join_code: cl.join_code,
      class_type: cl.class_type,
      assigned_subjects: cl.assigned_subjects,
      student_count: m?.student_count ?? 0,
      exam_count: m?.exam_count ?? 0,
      assignment_count: m?.assignment_count ?? 0,
      exam_submission_count: m?.exam_submission_count ?? 0,
      avg_exam_score: m?.avg_exam_score ?? null,
      assignment_submission_count: m?.assignment_submission_count ?? 0,
      avg_assignment_score: m?.avg_assignment_score ?? null,
    };
  });

  return NextResponse.json({ classrooms: enriched });
}

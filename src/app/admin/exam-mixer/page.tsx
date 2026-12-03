import { redirect } from "next/navigation";

export default function ExamMixerRedirectPage() {
  redirect("/admin/paper-exams?tab=mixer");
}

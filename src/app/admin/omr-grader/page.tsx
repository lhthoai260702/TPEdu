import { redirect } from "next/navigation";

export default function OmrGraderRedirectPage() {
  redirect("/admin/paper-exams?tab=omr");
}

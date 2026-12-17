"use client";

import AdminShell from "@/components/layout/AdminShell";
import QuestionBankManager from "@/components/exam/QuestionBankManager";

export default function AdminQuestionBankPage() {
  return (
    <AdminShell title="Kho đề">
      <QuestionBankManager />
    </AdminShell>
  );
}

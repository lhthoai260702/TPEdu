"use client";

import { useParams } from "next/navigation";
import AdminShell from "@/components/layout/AdminShell";
import QuestionBankFolderDetail from "@/components/exam/QuestionBankFolderDetail";

export default function AdminQuestionBankFolderDetailPage() {
  const params = useParams();
  const rawId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const folderId = Number(rawId || 0);

  return (
    <AdminShell title="Chi tiết thư mục kho đề">
      <QuestionBankFolderDetail folderId={folderId} />
    </AdminShell>
  );
}

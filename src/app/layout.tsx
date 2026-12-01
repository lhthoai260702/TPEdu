import type { Metadata } from "next";
import { DialogProvider } from "@/components/DialogProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "TPEdu — Nền tảng Học tập & Thi trắc nghiệm Tân Phước",
  description:
    "Hệ thống quản lý lớp học, tạo đề thi trắc nghiệm chấm điểm tự động và giao chấm bài tập trực tuyến dành cho học sinh Tân Phước.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="antialiased min-h-screen">
        <DialogProvider>{children}</DialogProvider>
      </body>
    </html>
  );
}

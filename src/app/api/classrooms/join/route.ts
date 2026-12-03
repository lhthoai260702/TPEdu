import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Tính năng tự tham gia lớp bằng mã đã bị khóa. Giáo viên sẽ thêm bạn trực tiếp vào danh sách lớp.",
    },
    { status: 403 }
  );
}

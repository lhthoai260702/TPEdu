import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Tính năng tự đăng ký tài khoản đã bị khóa. Vui lòng liên hệ giáo viên hoặc quản trị viên để được cấp tài khoản.",
    },
    { status: 403 }
  );
}

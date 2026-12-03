import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { convertDocxToAzota } from "@/lib/docx-to-azota";
import { parseAzotaMarkup } from "@/lib/azota-markup";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "teacher") {
      return NextResponse.json({ error: "Chưa đăng nhập tài khoản giáo viên." }, { status: 401 });
    }
    if (!user.permissions.exams && !user.permissions.classroom_games) {
      return NextResponse.json(
        { error: "Tài khoản chưa được cấp quyền tải đề Word." },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Vui lòng chọn tệp Word (.docx)." }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith(".docx")) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ định dạng tệp Word (.docx)." },
        { status: 400 }
      );
    }

    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json({ error: "Tệp tối đa 20MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const converted = await convertDocxToAzota(buffer, file.name);
    const parsed = parseAzotaMarkup(converted.markup);

    return NextResponse.json({
      title: converted.title,
      markup: converted.markup,
      assets: converted.assets,
      parsed,
    });
  } catch (err) {
    console.error("Parse docx error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không thể đọc nội dung tệp Word." },
      { status: 500 }
    );
  }
}

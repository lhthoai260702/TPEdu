import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { previewExamDocx } from "@/lib/docx-exam-mixer";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== "teacher") {
      return NextResponse.json(
        { error: "Chưa đăng nhập tài khoản giáo viên." },
        { status: 401 }
      );
    }
    if (!user.permissions.exam_mixer) {
      return NextResponse.json(
        { error: "Tài khoản chưa được cấp quyền Trộn đề Word." },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp Word (.docx)." },
        { status: 400 }
      );
    }

    if (!file.name.toLowerCase().endsWith(".docx")) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ định dạng tệp Word (.docx)." },
        { status: 400 }
      );
    }

    if (file.size > 25 * 1024 * 1024) {
      return NextResponse.json({ error: "Tệp tối đa 25MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const preview = await previewExamDocx(buffer);

    return NextResponse.json(
      {
        fileName: file.name,
        preview,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    console.error("Exam mixer parse error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Không thể đọc và phân tích đề thi từ tệp Word.",
      },
      { status: 400 }
    );
  }
}

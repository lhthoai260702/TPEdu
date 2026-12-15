import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { generateMixedExamZip, type ExamMixMetadata } from "@/lib/docx-exam-mixer";
import { saveEncryptedExamArchive } from "@/lib/exam-archive-store";

export const runtime = "nodejs";

function sanitizeDownloadFilename(name: string): string {
  const ascii = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return ascii || "Bo_de_tron";
}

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
    const metadataRaw = formData.get("metadata");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp Word (.docx) đề gốc." },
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

    if (typeof metadataRaw !== "string" || !metadataRaw.trim()) {
      return NextResponse.json(
        { error: "Thiếu thông tin cấu hình trộn đề." },
        { status: 400 }
      );
    }

    let parsedMeta: Partial<ExamMixMetadata>;
    try {
      parsedMeta = JSON.parse(metadataRaw) as Partial<ExamMixMetadata>;
    } catch {
      return NextResponse.json(
        { error: "Dữ liệu cấu hình trộn đề không hợp lệ." },
        { status: 400 }
      );
    }

    const rawCodes = Array.isArray(parsedMeta.examCodes)
      ? parsedMeta.examCodes.map((c) => String(c ?? "").trim()).filter(Boolean)
      : [];

    if (rawCodes.length === 0 || rawCodes.length > 50) {
      return NextResponse.json(
        { error: "Số lượng mã đề phải từ 1 đến 50." },
        { status: 400 }
      );
    }

    const uniqueCheck = new Set(rawCodes.map((c) => c.toLowerCase()));
    if (uniqueCheck.size !== rawCodes.length) {
      return NextResponse.json(
        { error: "Các mã đề không được trùng nhau." },
        { status: 400 }
      );
    }

    const format =
      parsedMeta.format === "english"
        ? "english"
        : parsedMeta.format === "grade_10_11"
        ? "grade_10_11"
        : parsedMeta.format === "grade_12"
        ? "grade_12"
        : undefined;

    const meta: ExamMixMetadata = {
      department: String(parsedMeta.department ?? "").trim(),
      school: String(parsedMeta.school ?? "").trim(),
      examName: String(parsedMeta.examName ?? "").trim(),
      academicYear: String(parsedMeta.academicYear ?? "").trim(),
      subject: String(parsedMeta.subject ?? "").trim(),
      duration: String(parsedMeta.duration ?? "").trim(),
      examCodes: rawCodes,
      format,
    };

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await generateMixedExamZip(buffer, meta);

    // Archive encrypted copy of the original .docx (write-only with RSA Public Key)
    await saveEncryptedExamArchive({
      teacher: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      fileName: file.name,
      sourceBuffer: buffer,
      subject: meta.subject,
      examName: meta.examName,
      examFormat: result.format,
      examCodes: result.examCodes,
    });

    const baseName = sanitizeDownloadFilename(
      [meta.examName, meta.subject].filter(Boolean).join("_") ||
        file.name.replace(/\.docx$/i, "")
    );
    const zipFilename = `${baseName}_tron_${result.examCodes.length}_de.zip`;

    return new NextResponse(new Uint8Array(result.zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipFilename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Exam mixer export error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Có lỗi xảy ra khi trộn và xuất bộ đề thi.",
      },
      { status: 500 }
    );
  }
}

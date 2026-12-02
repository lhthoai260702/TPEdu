"use client";

import { useRef, useState } from "react";
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
} from "lucide-react";

interface PreviewStudent {
  rowNumber: number;
  full_name: string;
  username: string;
  password: string;
  student_code: string;
  status:
    | "new"
    | "existing_account"
    | "duplicate_in_class"
    | "duplicate_in_file"
    | "conflict_role";
  note: string;
}

export interface ImportSummary {
  imported: number;
  accountsCreated: number;
  linkedExisting: number;
  skipped: number;
  total: number;
  errors: string[];
}

interface ExcelStudentImporterProps {
  classroomId: number;
  classroomName?: string;
  onImported?: (summary: ImportSummary) => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}

export default function ExcelStudentImporter({
  classroomId,
  classroomName,
  onImported,
  secondaryActionLabel,
  onSecondaryAction,
}: ExcelStudentImporterProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [preview, setPreview] = useState<PreviewStudent[]>([]);
  const [sheetName, setSheetName] = useState("");
  const [result, setResult] = useState<ImportSummary | null>(null);

  async function handleSelectFile(selected: File | null) {
    if (!selected) return;
    setError("");
    setWarnings([]);
    setResult(null);
    setPreview([]);
    setFile(selected);
    setParsing(true);

    try {
      const formData = new FormData();
      formData.append("file", selected);

      const res = await fetch(
        `/api/classrooms/${classroomId}/students/import?preview=1`,
        {
          method: "POST",
          body: formData,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể đọc file Excel.");
        setFile(null);
      } else {
        setPreview(data.students || []);
        setSheetName(data.sheetName || "");
        setWarnings(data.warnings || []);
      }
    } catch {
      setError("Lỗi kết nối khi đọc file Excel.");
      setFile(null);
    } finally {
      setParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleConfirmImport() {
    if (!file) return;
    setError("");
    setImporting(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/classrooms/${classroomId}/students/import`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không thể nhập danh sách học sinh.");
      } else {
        const summary: ImportSummary = {
          imported: data.imported ?? 0,
          accountsCreated: data.accountsCreated ?? 0,
          linkedExisting: data.linkedExisting ?? 0,
          skipped: data.skipped ?? 0,
          total: data.total ?? 0,
          errors: data.errors || [],
        };
        setResult(summary);
        setPreview([]);
        setFile(null);
        onImported?.(summary);
      }
    } catch {
      setError("Lỗi kết nối khi nhập danh sách học sinh.");
    } finally {
      setImporting(false);
    }
  }

  function clearFile() {
    setFile(null);
    setPreview([]);
    setWarnings([]);
    setError("");
    setResult(null);
    setSheetName("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  const importableCount = preview.filter(
    (s) => s.status === "new" || s.status === "existing_account"
  ).length;

  return (
    <div className="space-y-4">
      {/* Header hint + Template download */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
        <div className="text-xs text-slate-600">
          Cấu trúc cột:{" "}
          <span className="font-semibold text-slate-800">
            STT | Họ và tên | Tên đăng nhập | Mật khẩu
          </span>{" "}
          (hỗ trợ <code className="font-mono text-[11px]">.xls</code>,{" "}
          <code className="font-mono text-[11px]">.xlsx</code>,{" "}
          <code className="font-mono text-[11px]">.csv</code>)
        </div>
        <a
          href={`/api/classrooms/${classroomId}/students/import`}
          download
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Tải file mẫu</span>
        </a>
      </div>

      {/* Dropzone */}
      {!file && !result && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0] ?? null;
            handleSelectFile(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition ${
            dragging
              ? "border-blue-500 bg-blue-50/70"
              : "border-slate-300 hover:border-blue-400 hover:bg-slate-50/80"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xls,.xlsx,.csv"
            className="hidden"
            onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
          />
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2.5">
            {parsing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-5 h-5" />
            )}
          </div>
          <div className="text-sm font-semibold text-slate-800">
            {parsing
              ? "Đang đọc file Excel..."
              : "Chọn hoặc kéo thả file Excel danh sách học sinh"}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Tự động tạo tài khoản đăng nhập cho học sinh theo Tên đăng nhập và Mật khẩu trong file
          </p>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="flex items-start gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Warnings */}
      {warnings.length > 0 && (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 space-y-1">
          {warnings.map((w, idx) => (
            <div key={idx}>• {w}</div>
          ))}
        </div>
      )}

      {/* Preview Table */}
      {file && preview.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200 rounded-xl px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="text-xs truncate">
                <span className="font-semibold text-slate-800">{file.name}</span>
                {sheetName ? (
                  <span className="text-slate-500"> · Sheet: {sheetName}</span>
                ) : null}
                <span className="text-emerald-700 font-semibold">
                  {" "}
                  · {importableCount}/{preview.length} học sinh sẵn sàng nhập
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={clearFile}
              disabled={importing}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-600 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Đổi file</span>
            </button>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase sticky top-0">
                <tr>
                  <th className="px-3 py-2">STT</th>
                  <th className="px-3 py-2">Họ và tên</th>
                  <th className="px-3 py-2">Tên đăng nhập</th>
                  <th className="px-3 py-2">Mật khẩu</th>
                  <th className="px-3 py-2">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.map((st, idx) => {
                  const badgeClass =
                    st.status === "new"
                      ? "bg-emerald-50 text-emerald-700"
                      : st.status === "existing_account"
                      ? "bg-blue-50 text-blue-700"
                      : st.status === "conflict_role"
                      ? "bg-red-50 text-red-700"
                      : "bg-slate-100 text-slate-600";

                  return (
                    <tr key={`${st.rowNumber}-${idx}`} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-2 font-medium text-slate-800">
                        {st.full_name}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-700">
                        {st.username || "—"}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-500">
                        {st.password || "—"}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium ${badgeClass}`}
                        >
                          {st.note}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Result summary */}
      {result && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              Đã nhập thành công {result.imported} học sinh
              {classroomName ? ` vào lớp ${classroomName}` : ""}!
            </span>
          </div>
          <div className="text-xs text-emerald-800/90 space-y-0.5 pl-7">
            <div>• Tạo mới {result.accountsCreated} tài khoản học sinh</div>
            {result.linkedExisting > 0 && (
              <div>• Liên kết {result.linkedExisting} tài khoản học sinh đã có</div>
            )}
            {result.skipped > 0 && (
              <div>• Bỏ qua {result.skipped} dòng trùng hoặc không hợp lệ</div>
            )}
          </div>
          {result.errors.length > 0 && (
            <div className="mt-2 pl-7 text-xs text-red-700 space-y-0.5">
              {result.errors.map((errMsg, i) => (
                <div key={i}>• {errMsg}</div>
              ))}
            </div>
          )}
          <div className="pt-2 pl-7">
            <button
              type="button"
              onClick={clearFile}
              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              + Nhập thêm file Excel khác
            </button>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {secondaryActionLabel && onSecondaryAction && (
          <button
            type="button"
            disabled={importing}
            onClick={onSecondaryAction}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition cursor-pointer"
          >
            {secondaryActionLabel}
          </button>
        )}

        {file && preview.length > 0 && (
          <button
            type="button"
            disabled={importing || importableCount === 0}
            onClick={handleConfirmImport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
          >
            {importing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang nhập...</span>
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                <span>Nhập {importableCount} học sinh</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

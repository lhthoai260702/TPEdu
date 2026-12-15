"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Lock,
  Unlock,
  KeyRound,
  Download,
  Trash2,
  RefreshCw,
  Search,
  ShieldCheck,
  AlertTriangle,
  FileText,
  Loader2,
  X,
  Upload,
} from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import { useDialog } from "@/components/DialogProvider";
import {
  decryptArchiveEnvelope,
  importArchivePrivateKey,
} from "@/lib/exam-archive-crypto";

interface ExamArchiveItem {
  id: number;
  teacher_id: number;
  teacher_name: string;
  teacher_email: string;
  file_name: string;
  file_size: number;
  sha256: string;
  subject: string;
  exam_name: string;
  exam_format: string;
  exam_codes_json: string;
  algorithm: string;
  key_fingerprint: string;
  created_at: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatExamTypeLabel(fmt: string): string {
  if (fmt === "english") return "Tiếng Anh";
  if (fmt === "grade_10_11") return "Hóa 10-11";
  if (fmt === "grade_12") return "Hóa 12";
  return fmt || "Word";
}

function parseCodesCount(jsonStr: string): number {
  try {
    const arr = JSON.parse(jsonStr);
    return Array.isArray(arr) ? arr.length : 0;
  } catch {
    return 0;
  }
}

export default function SuperAdminExamArchivesPanel({
  onCountChange,
  onToast,
}: {
  onCountChange?: (count: number) => void;
  onToast?: (msg: string) => void;
}) {
  const { confirm } = useDialog();
  const keyInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [publicKeyFingerprint, setPublicKeyFingerprint] = useState<string | null>(null);
  const [ownerEmailLocked, setOwnerEmailLocked] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [archives, setArchives] = useState<ExamArchiveItem[]>([]);
  const [search, setSearch] = useState("");

  // Client-side private key state (strictly memory-only, never sent to server)
  const [privateKey, setPrivateKey] = useState<CryptoKey | null>(null);
  const [privateKeyName, setPrivateKeyName] = useState<string>("");
  const [privateKeyFingerprint, setPrivateKeyFingerprint] = useState<string>("");
  const [keyError, setKeyError] = useState<string | null>(null);

  // Per-row action states
  const [decryptingId, setDecryptingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const loadArchives = useCallback(
    async (queryText = "") => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (queryText.trim()) params.set("q", queryText.trim());
        const res = await fetch(`/api/admin/exam-archives?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Không thể tải danh sách kho đề mã hóa.");
        }
        setConfigured(Boolean(data.configured));
        setPublicKeyFingerprint(data.publicKeyFingerprint || null);
        setOwnerEmailLocked(Boolean(data.ownerEmailLocked));
        setConfigError(data.configError || null);
        setArchives(Array.isArray(data.archives) ? data.archives : []);
        if (typeof data.totalCount === "number") {
          onCountChange?.(data.totalCount);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Lỗi tải kho đề mã hóa.");
      } finally {
        setLoading(false);
      }
    },
    [onCountChange]
  );

  useEffect(() => {
    loadArchives("");
  }, [loadArchives]);

  async function handlePrivateKeyFile(file: File) {
    setKeyError(null);
    try {
      const text = await file.text();
      const { key, fingerprint } = await importArchivePrivateKey(text);
      setPrivateKey(key);
      setPrivateKeyName(file.name);
      setPrivateKeyFingerprint(fingerprint);
      onToast?.(`Đã nạp Private Key "${file.name}" vào bộ nhớ trình duyệt.`);
    } catch (err) {
      setKeyError(
        err instanceof Error
          ? err.message
          : "Tệp Private Key không hợp lệ (cần định dạng PKCS#8 PEM)."
      );
    }
  }

  function handleClearPrivateKey() {
    setPrivateKey(null);
    setPrivateKeyName("");
    setPrivateKeyFingerprint("");
    setKeyError(null);
  }

  async function handleDecryptAndDownload(item: ExamArchiveItem) {
    if (!privateKey) {
      setKeyError("Vui lòng nạp tệp Private Key (.pem) trước khi giải mã đề thi.");
      return;
    }

    setDecryptingId(item.id);
    setKeyError(null);
    try {
      const res = await fetch(`/api/admin/exam-archives/${item.id}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.archive) {
        throw new Error(data.error || "Không thể tải dữ liệu mã hóa từ máy chủ.");
      }

      const plaintext = await decryptArchiveEnvelope(
        {
          encryptedKeyB64: data.archive.encrypted_key_b64,
          ivB64: data.archive.iv_b64,
          ciphertextB64: data.archive.ciphertext_b64,
          sha256: data.archive.sha256,
        },
        privateKey
      );

      const copy = new Uint8Array(plaintext.byteLength);
      copy.set(plaintext);
      const blob = new Blob([copy.buffer], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = item.file_name.toLowerCase().endsWith(".docx")
        ? item.file_name
        : `${item.file_name}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      onToast?.(`Đã giải mã và tải về "${item.file_name}" thành công.`);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "OperationError"
          ? "Giải mã thất bại: Private Key không khớp với khoá đã dùng để mã hóa tệp này."
          : err instanceof Error
          ? err.message
          : "Giải mã thất bại.";
      setKeyError(msg);
    } finally {
      setDecryptingId(null);
    }
  }

  async function handleDeleteArchive(item: ExamArchiveItem) {
    const ok = await confirm({
      title: "Xóa bản lưu đề thi mã hóa?",
      message: `Bạn có chắc chắn muốn xóa vĩnh viễn bản lưu "${item.file_name}" của giáo viên ${item.teacher_name}?`,
      confirmText: "Xóa vĩnh viễn",
      variant: "danger",
    });
    if (!ok) return;

    setDeletingId(item.id);
    try {
      const res = await fetch(`/api/admin/exam-archives/${item.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể xóa bản lưu.");
      }
      setArchives((prev) => prev.filter((a) => a.id !== item.id));
      onCountChange?.(Math.max(0, archives.length - 1));
      onToast?.(`Đã xóa bản lưu "${item.file_name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi xóa bản lưu.");
    } finally {
      setDeletingId(null);
    }
  }

  const keyMatchesServer =
    Boolean(privateKeyFingerprint) &&
    Boolean(publicKeyFingerprint) &&
    privateKeyFingerprint === publicKeyFingerprint;

  return (
    <div className="space-y-5">
      {/* Status & Security Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Kho lưu trữ đề gốc mã hóa (End-to-End RSA-OAEP + AES-256-GCM)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
                Server chỉ giữ <strong>Public Key</strong> để mã hóa khi giáo viên xuất đề trộn và
                không có khả năng tự giải mã. Việc giải mã diễn ra hoàn toàn trên trình duyệt của
                bạn bằng tệp <strong>Private Key (.pem)</strong> lưu offline.
              </p>
            </div>
          </div>
        </div>

        {/* Status pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {configured ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Đang bật lưu mã hóa · Public Key:{" "}
              <code className="font-mono">{publicKeyFingerprint}</code>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              Chưa cấu hình biến môi trường EXAM_ARCHIVE_PUBLIC_KEY
            </span>
          )}

          {ownerEmailLocked ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-800 font-semibold">
              <Lock className="w-3.5 h-3.5 text-blue-600" />
              Đã khoá theo email chủ sở hữu (EXAM_ARCHIVE_OWNER_EMAIL)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 font-medium">
              Gợi ý: đặt thêm EXAM_ARCHIVE_OWNER_EMAIL để khoá cứng cho duy nhất email của bạn
            </span>
          )}
        </div>

        {configError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Lỗi cấu hình EXAM_ARCHIVE_PUBLIC_KEY: {configError}</span>
          </div>
        )}

        {/* Private Key Loader (Memory-Only) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            ref={keyInputRef}
            type="file"
            accept=".pem,.key,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handlePrivateKeyFile(f);
              e.target.value = "";
            }}
          />

          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                privateKey
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-200/80 text-slate-500"
              }`}
            >
              {privateKey ? <Unlock className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              {privateKey ? (
                <>
                  <div className="text-xs font-bold text-slate-900 truncate">
                    Private Key đã nạp: {privateKeyName}
                  </div>
                  <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2 mt-0.5">
                    <span>
                      Fingerprint:{" "}
                      <code className="font-mono font-semibold">
                        {privateKeyFingerprint || "N/A"}
                      </code>
                    </span>
                    {publicKeyFingerprint &&
                      (keyMatchesServer ? (
                        <span className="text-emerald-700 font-semibold">
                          ✓ Khớp với Public Key đang chạy
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold">
                          ⚠ Khác Public Key hiện tại (chỉ giải mã được file cũ cùng mã khoá)
                        </span>
                      ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xs font-bold text-slate-800">
                    Nạp Private Key (.pem) để giải mã đề gốc
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Khoá chỉ lưu tạm trong RAM trình duyệt và tự xoá khi bạn tải lại trang.
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => keyInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{privateKey ? "Đổi file .pem" : "Chọn file private.pem"}</span>
            </button>
            {privateKey && (
              <button
                type="button"
                onClick={handleClearPrivateKey}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 transition cursor-pointer"
                title="Gỡ Private Key khỏi bộ nhớ trình duyệt"
              >
                <X className="w-3.5 h-3.5" />
                <span>Gỡ khoá</span>
              </button>
            )}
          </div>
        </div>

        {keyError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{keyError}</span>
          </div>
        )}
      </div>

      {/* Archives Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadArchives(search);
            }}
            className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên file, giáo viên, môn học..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
            >
              Tìm
            </button>
          </form>

          <button
            type="button"
            onClick={() => loadArchives(search)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
        </div>

        {error && (
          <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Đang tải danh sách đề thi mã hóa...
          </div>
        ) : archives.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-600">
              Chưa có đề thi gốc nào được lưu trữ
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Sau khi cấu hình <code>EXAM_ARCHIVE_PUBLIC_KEY</code>, mỗi lần giáo viên xuất bộ đề
              trộn (.zip), bản đề gốc (.docx) sẽ tự động được mã hóa và lưu tại đây.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Tệp đề gốc</th>
                  <th className="py-3 px-4">Giáo viên</th>
                  <th className="py-3 px-4">Thông tin đề</th>
                  <th className="py-3 px-4">Thời gian</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {archives.map((item) => {
                  const codesCount = parseCodesCount(item.exam_codes_json);
                  const keyMismatch =
                    Boolean(privateKeyFingerprint) &&
                    Boolean(item.key_fingerprint) &&
                    privateKeyFingerprint !== item.key_fingerprint;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span className="truncate max-w-[260px]" title={item.file_name}>
                            {item.file_name}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                          <span>{formatBytes(item.file_size)}</span>
                          <span>·</span>
                          <span className="font-mono text-[10px] text-slate-400">
                            Key: {item.key_fingerprint || "—"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{item.teacher_name}</div>
                        <div className="text-[11px] text-slate-500">{item.teacher_email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800 font-medium">
                          {[item.subject, item.exam_name].filter(Boolean).join(" · ") || "—"}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-[10px]">
                            {formatExamTypeLabel(item.exam_format)}
                          </span>
                          {codesCount > 0 && <span>{codesCount} mã đề</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {formatDateTime(item.created_at)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDecryptAndDownload(item)}
                            disabled={!privateKey || decryptingId === item.id || keyMismatch}
                            title={
                              !privateKey
                                ? "Hãy nạp file Private Key (.pem) trước"
                                : keyMismatch
                                ? "Private Key hiện tại không khớp mã khoá của tệp này"
                                : "Giải mã cục bộ trên trình duyệt và tải tệp .docx gốc"
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold transition cursor-pointer disabled:cursor-not-allowed"
                          >
                            {decryptingId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            <span>Giải mã &amp; Tải</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteArchive(item)}
                            disabled={deletingId === item.id}
                            className="p-1.5 rounded-lg border border-slate-200 hover:border-red-200 hover:bg-red-50 text-slate-400 hover:text-red-600 transition cursor-pointer"
                            title="Xóa bản lưu này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { useDialog } from "@/components/DialogProvider";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  type AuditEntityType,
} from "@/lib/audit-log";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  Trash2,
  User,
} from "lucide-react";

interface AuditLogItem {
  id: number;
  actor_id: number | null;
  actor_name: string;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  entity_title: string;
  summary: string;
  details_json: string;
  created_at: string;
}

interface ActorOption {
  actor_id: number;
  actor_name: string;
  actor_role: string;
}

function formatDateTime(sqliteUtc: string): string {
  if (!sqliteUtc) return "—";
  const iso = sqliteUtc.includes("T") ? sqliteUtc : `${sqliteUtc.replace(" ", "T")}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return sqliteUtc;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getActionBadgeStyle(action: string): string {
  if (action.includes("delete") || action.includes("remove") || action.includes("prune")) {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (action.includes("password")) {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  if (action.includes("create") || action.includes("add") || action.includes("import")) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  return "bg-blue-50 text-blue-700 border-blue-200";
}

function getRoleBadge(role: string): { label: string; cls: string } {
  if (role === "superadmin") {
    return { label: "SuperAdmin", cls: "bg-purple-100 text-purple-700" };
  }
  if (role === "admin") {
    return { label: "Admin", cls: "bg-indigo-100 text-indigo-700" };
  }
  if (role === "teacher") {
    return { label: "Giáo viên", cls: "bg-blue-100 text-blue-700" };
  }
  return { label: role || "Hệ thống", cls: "bg-slate-100 text-slate-600" };
}

export default function SuperAdminAuditLogsPanel({
  onToast,
  onCountChange,
}: {
  onToast?: (msg: string) => void;
  onCountChange?: (total: number) => void;
}) {
  const dialog = useDialog();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [actors, setActors] = useState<ActorOption[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [pruning, setPruning] = useState(false);

  // Filters
  const [q, setQ] = useState("");
  const [actorId, setActorId] = useState<string>("");
  const [entityType, setEntityType] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "40");
      if (q.trim()) params.set("q", q.trim());
      if (actorId) params.set("actor_id", actorId);
      if (entityType) params.set("entity_type", entityType);
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setTotal(Number(data.total || 0));
        setTotalPages(Number(data.total_pages || 1));
        setActors(data.actors || []);
        onCountChange?.(Number(data.total || 0));
      }
    } finally {
      setLoading(false);
    }
  }, [page, q, actorId, entityType, fromDate, toDate, onCountChange]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  async function handlePruneOldLogs() {
    const ok = await dialog.confirm({
      title: "Dọn nhật ký cũ (> 90 ngày)",
      message:
        "Hệ thống sẽ xóa các bản ghi nhật ký cũ hơn 90 ngày để giữ cơ sở dữ liệu gọn nhẹ. Bạn có chắc muốn tiếp tục?",
      confirmText: "Dọn nhật ký cũ",
      variant: "danger",
    });
    if (!ok) return;
    setPruning(true);
    try {
      const res = await fetch("/api/admin/audit-logs?olderThanDays=90", {
        method: "DELETE",
      });
      if (res.ok) {
        const data = await res.json();
        onToast?.(`Đã dọn ${data.deleted ?? 0} bản ghi nhật ký cũ hơn 90 ngày.`);
        setPage(1);
        await loadLogs();
      }
    } finally {
      setPruning(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900 text-base">
              Nhật ký hoạt động hệ thống ({total.toLocaleString("vi-VN")})
            </h2>
            <p className="text-xs text-slate-500">
              Ghi nhận mọi thao tác tạo/sửa/xóa đề thi, đấu trường, lớp học, học sinh &amp; đổi mật khẩu của GV/Admin.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            disabled={pruning}
            onClick={handlePruneOldLogs}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 disabled:opacity-50 text-xs font-semibold transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Dọn log &gt; 90 ngày</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 bg-slate-50/80 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo tên GV, đề thi, nội dung thao tác..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <select
          value={actorId}
          onChange={(e) => {
            setActorId(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
        >
          <option value="">Tất cả người thực hiện</option>
          {actors.map((a) => (
            <option key={a.actor_id} value={a.actor_id}>
              {a.actor_name} ({getRoleBadge(a.actor_role).label})
            </option>
          ))}
        </select>

        <select
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
        >
          <option value="">Tất cả nhóm chức năng</option>
          {(Object.entries(AUDIT_ENTITY_LABELS) as Array<[AuditEntityType, string]>).map(
            ([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            )
          )}
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            title="Từ ngày"
            className="w-1/2 px-2 py-2 text-xs bg-white border border-slate-200 rounded-xl"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            title="Đến ngày"
            className="w-1/2 px-2 py-2 text-xs bg-white border border-slate-200 rounded-xl"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-100">
            <tr>
              <th className="px-4 py-3 whitespace-nowrap">Thời gian</th>
              <th className="px-4 py-3 whitespace-nowrap">Người thực hiện</th>
              <th className="px-4 py-3 whitespace-nowrap">Hành động</th>
              <th className="px-4 py-3 whitespace-nowrap">Nhóm</th>
              <th className="px-4 py-3">Chi tiết thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-slate-400 text-sm">
                  Đang tải nhật ký hoạt động...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-slate-400 text-sm">
                  Chưa có bản ghi nhật ký nào khớp bộ lọc.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const roleBadge = getRoleBadge(log.actor_role);
                const actionLabel = AUDIT_ACTION_LABELS[log.action] || log.action;
                const entityLabel =
                  AUDIT_ENTITY_LABELS[log.entity_type as AuditEntityType] || log.entity_type;
                return (
                  <tr key={log.id} className="hover:bg-slate-50/70 align-top">
                    <td className="px-4 py-3 text-xs font-mono text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                          <User className="w-3.5 h-3.5" />
                        </span>
                        <div>
                          <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <span>{log.actor_name || "Hệ thống"}</span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${roleBadge.cls}`}
                            >
                              {roleBadge.label}
                            </span>
                          </div>
                          {log.actor_email && (
                            <div className="text-[11px] text-slate-400">{log.actor_email}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-block text-[11px] font-bold px-2.5 py-1 rounded-lg border ${getActionBadgeStyle(
                          log.action
                        )}`}
                      >
                        {actionLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                        {entityLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 leading-relaxed max-w-md">
                      <div className="font-medium text-slate-800">{log.summary}</div>
                      {log.entity_title && !log.summary.includes(log.entity_title) && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Đối tượng: <strong>{log.entity_title}</strong>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
          <span>
            Trang <strong>{page}</strong> / {totalPages} · Tổng{" "}
            <strong>{total.toLocaleString("vi-VN")}</strong> bản ghi
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Trước</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
            >
              <span>Sau</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

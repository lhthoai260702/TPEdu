"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/AdminShell";
import ExamMixerPanel from "@/components/ExamMixerPanel";
import OmrGraderPanel from "@/components/OmrGraderPanel";
import { Shuffle, ScanLine } from "lucide-react";

type PaperTab = "mixer" | "omr";

export default function PaperExamsPage() {
  const [activeTab, setActiveTab] = useState<PaperTab>("mixer");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (tab === "omr" || tab === "mixer") {
        setActiveTab(tab);
      }
    }
  }, []);

  function switchTab(next: PaperTab) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState({}, "", url.toString());
    }
  }

  return (
    <AdminShell title="Thi giấy & Chấm phiếu OMR">
      <div className="space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => switchTab("mixer")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === "mixer"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Shuffle className="w-4 h-4" />
            <span>Trộn đề Word (.docx)</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab("omr")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeTab === "omr"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <ScanLine className="w-4 h-4" />
            <span>Chấm phiếu OMR</span>
          </button>
        </div>

        <div className={activeTab === "mixer" ? "block" : "hidden"}>
          <ExamMixerPanel />
        </div>
        <div className={activeTab === "omr" ? "block" : "hidden"}>
          <OmrGraderPanel />
        </div>
      </div>
    </AdminShell>
  );
}

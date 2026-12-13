"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import AdminShell, { useTeacherAuth } from "@/components/AdminShell";
import { getUrlSearchParams, pushUrlParams } from "@/lib/url-history";
import { Shuffle, ScanLine } from "lucide-react";

const ExamMixerPanel = dynamic(() => import("@/components/ExamMixerPanel"), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center text-sm text-slate-400">Đang tải công cụ trộn đề...</div>
  ),
});

const OmrGraderPanel = dynamic(() => import("@/components/OmrGraderPanel"), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center text-sm text-slate-400">Đang tải công cụ chấm phiếu OMR...</div>
  ),
});

type PaperTab = "mixer" | "omr";

function PaperExamsContent() {
  const { permissions, loaded } = useTeacherAuth();
  const canMixer = Boolean(permissions.exam_mixer);
  const canOmr = Boolean(permissions.omr_grader);
  const [activeTab, setActiveTab] = useState<PaperTab>("mixer");

  useEffect(() => {
    if (!loaded) return;
    const syncFromUrl = () => {
      let preferred: PaperTab = canMixer ? "mixer" : "omr";
      const params = getUrlSearchParams();
      const tab = params.get("tab");
      if (tab === "omr" && canOmr) {
        preferred = "omr";
      } else if (tab === "mixer" && canMixer) {
        preferred = "mixer";
      }
      setActiveTab(preferred);
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [loaded, canMixer, canOmr]);

  function switchTab(next: PaperTab) {
    setActiveTab(next);
    pushUrlParams({ tab: next });
  }

  if (!loaded) {
    return (
      <div className="p-8 text-center text-sm text-slate-400">
        Đang tải công cụ thi giấy...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-1.5 flex flex-wrap items-center gap-1.5">
        {canMixer && (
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
        )}

        {canOmr && (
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
        )}
      </div>

      {canMixer && activeTab === "mixer" && <ExamMixerPanel />}
      {canOmr && activeTab === "omr" && <OmrGraderPanel />}
    </div>
  );
}

export default function PaperExamsPage() {
  return (
    <AdminShell title="Thi giấy & Chấm phiếu OMR">
      <PaperExamsContent />
    </AdminShell>
  );
}

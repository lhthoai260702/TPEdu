"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, HelpCircle } from "lucide-react";

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "primary";
}

interface AlertOptions {
  title?: string;
  message: string;
  buttonText?: string;
  variant?: "info" | "error" | "success";
}

interface DialogContextValue {
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
  alert: (options: AlertOptions | string) => Promise<void>;
}

const DialogContext = createContext<DialogContextValue | null>(null);

interface ActiveDialog {
  kind: "confirm" | "alert";
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  variant: "danger" | "primary" | "info" | "error" | "success";
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const resolverRef = useRef<((val: boolean) => void) | null>(null);

  const close = useCallback((result: boolean) => {
    setDialog(null);
    const resolve = resolverRef.current;
    resolverRef.current = null;
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((options: ConfirmOptions | string) => {
    const opts = typeof options === "string" ? { message: options } : options;
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        kind: "confirm",
        title: opts.title || "Xác nhận thao tác",
        message: opts.message,
        confirmText: opts.confirmText || "Xác nhận",
        cancelText: opts.cancelText || "Hủy",
        variant: opts.variant || "primary",
      });
    });
  }, []);

  const alert = useCallback((options: AlertOptions | string) => {
    const opts = typeof options === "string" ? { message: options } : options;
    return new Promise<void>((resolve) => {
      resolverRef.current = () => resolve();
      setDialog({
        kind: "alert",
        title: opts.title || "Thông báo",
        message: opts.message,
        confirmText: opts.buttonText || "Đã hiểu",
        cancelText: "",
        variant: opts.variant || "info",
      });
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, close]);

  return (
    <DialogContext.Provider value={{ confirm, alert }}>
      {children}

      {dialog && (
        <div
          className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => close(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6">
              <div className="flex items-start gap-4">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    dialog.variant === "danger" || dialog.variant === "error"
                      ? "bg-red-50 text-red-600"
                      : dialog.variant === "success"
                      ? "bg-emerald-50 text-emerald-600"
                      : "bg-blue-50 text-blue-600"
                  }`}
                >
                  {dialog.variant === "danger" || dialog.variant === "error" ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : dialog.variant === "success" ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : dialog.kind === "confirm" ? (
                    <HelpCircle className="w-5 h-5" />
                  ) : (
                    <Info className="w-5 h-5" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-base leading-snug">
                      {dialog.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => close(false)}
                      className="p-1 -mt-1 -mr-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed whitespace-pre-line">
                    {dialog.message}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              {dialog.kind === "confirm" && (
                <button
                  type="button"
                  autoFocus={dialog.variant === "danger"}
                  onClick={() => close(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
                >
                  {dialog.cancelText}
                </button>
              )}
              <button
                type="button"
                autoFocus={dialog.variant !== "danger"}
                onClick={() => close(true)}
                className={`px-5 py-2 rounded-xl text-sm font-semibold text-white shadow-sm transition cursor-pointer ${
                  dialog.variant === "danger" || dialog.variant === "error"
                    ? "bg-red-600 hover:bg-red-700"
                    : dialog.variant === "success"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function useDialog(): DialogContextValue {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error("useDialog must be used inside DialogProvider");
  }
  return ctx;
}

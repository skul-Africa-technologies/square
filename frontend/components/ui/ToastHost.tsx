"use client";

import { useEffect, useState } from "react";

type ToastType = "info" | "success" | "error" | "warning";
type Toast = { id: number; message: string; type: ToastType };

const MAX_TOASTS = 3;

export function ToastHost() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    let counter = 0;
    const timers = new Map<number, ReturnType<typeof setTimeout>>();
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; type?: string }>).detail;
      if (!detail?.message) return;
      const type = (detail.type as ToastType) || "info";
      const id = ++counter;
      setToasts((prev) => {
        const next = [...prev, { id, message: detail.message!, type }];
        return next.slice(-MAX_TOASTS);
      });
      const duration = type === "error" ? 5000 : 3500;
      timers.set(
        id,
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
          timers.delete(id);
        }, duration),
      );
    };
    window.addEventListener("square:toast", onToast);
    return () => {
      window.removeEventListener("square:toast", onToast);
      timers.forEach((t) => clearTimeout(t));
    };
  }, []);

  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-toast -translate-x-1/2 flex flex-col items-center gap-2" style={{ maxWidth: "min(300px, 92vw)" }}>
      {toasts.map((toast) => {
        const accent =
          toast.type === "error"
            ? "#ef4444"
            : toast.type === "warning"
              ? "#f59e0b"
              : "#38c0ff";
        return (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-full border bg-[#101410] px-3 py-2 shadow-[0_6px_24px_rgba(56,192,255,0.18)]"
            style={{ borderColor: `${accent}59`, height: 40, maxWidth: "100%" }}
          >
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} aria-hidden="true" />
            <span className="text-[13px] text-[#F5F7F2] truncate">{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
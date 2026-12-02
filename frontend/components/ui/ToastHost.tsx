"use client";

import { useEffect, useState } from "react";

export function ToastHost() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (!detail?.message) return;
      setMessage(detail.message);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setMessage(""), 4000);
    };
    window.addEventListener("square:toast", onToast);
    return () => {
      window.removeEventListener("square:toast", onToast);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!message) return null;
  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 left-1/2 z-[110] -translate-x-1/2 rounded-lg border border-blue-border bg-blue-soft px-4 py-2 text-[13px] text-blue shadow-xl">
      {message}
    </div>
  );
}
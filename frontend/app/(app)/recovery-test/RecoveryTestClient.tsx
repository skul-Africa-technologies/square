"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export default function RecoveryTestClient({ mode }: { mode: "once" | "loop" | "render" }) {
  const router = useRouter();
  const started = useRef(false);

  if (mode === "render" && typeof window !== "undefined") {
    throw new Error("Simulated render error");
  }

  useEffect(() => {
    if (started.current || mode === "render") return;
    started.current = true;
    const timer = window.setTimeout(() => {
      const script = document.createElement("script");
      script.src = "/__test-old-chunk.js";
      script.onload = () => {
        if (mode === "once") router.replace("/home");
      };
      script.onerror = () => {
        window.dispatchEvent(new ErrorEvent("error", { message: "Loading chunk 42 failed." }));
      };
      document.head.append(script);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [mode, router]);

  return <div className="sr-only">Recovery test fixture</div>;
}

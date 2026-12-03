"use client";

import { useEffect, useState } from "react";
import { appConfig } from "@/lib/config";

/**
 * When the real backend is selected but unreachable, show a small banner so the
 * app never spins forever with no explanation. The API URL is shown in dev only.
 */
export function ServerBanner() {
  const [status, setStatus] = useState<"checking" | "waking" | "down" | "up">("checking");

  useEffect(() => {
    if (Object.values(appConfig.mockFeatureFlags).every(Boolean)) return;
    let cancelled = false;
    let completedInitialCheck = false;
    const check = () => {
      const wakingTimer = completedInitialCheck
        ? undefined
        : window.setTimeout(() => {
          if (!cancelled) setStatus("waking");
        }, 4_000);
      fetch(`${appConfig.apiUrl}/healthz`, { credentials: "include", cache: "no-store" })
        .then((response) => {
          if (!response.ok) throw new Error(`Health check failed with status ${response.status}`);
          if (!cancelled) setStatus("up");
        })
        .catch(() => { if (!cancelled) setStatus("down"); })
        .finally(() => {
          completedInitialCheck = true;
          if (wakingTimer !== undefined) window.clearTimeout(wakingTimer);
        });
    };
    check();
    const id = window.setInterval(check, 15_000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, []);

  if (status === "checking" || status === "up") return null;
  const showUrl = process.env.NODE_ENV === "development" && appConfig.apiUrl;
  return (
    <div
      role="status"
      className="fixed bottom-2 left-1/2 z-[100] -translate-x-1/2 rounded-lg border border-red-500/40 bg-red-950/90 px-3 py-1.5 text-xs text-red-200"
    >
      {status === "waking" ? "Waking up the server..." : "Cannot reach the server"}{showUrl ? ` (${appConfig.apiUrl})` : ""}
    </div>
  );
}
"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cachePolicyFor } from "@/lib/query/cache-policy";
import { appConfig } from "@/lib/config";

function scheduleIdle(callback: () => void) {
  if (typeof window === "undefined") return;
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(callback, { timeout: 4000 });
  } else {
    window.setTimeout(callback, 1000);
  }
}

export function CacheWarmup() {
  const qc = useQueryClient();
  useEffect(() => {
    if (appConfig.useMock && process.env.NODE_ENV !== "production") {
      // Still warm in dev; no harm.
    }
    const warm = () => {
      const keys: Array<{ key: unknown[]; fn: () => Promise<unknown> }> = [
        { key: ["my-communities"], fn: () => api.myCommunities() },
        { key: ["conversations"], fn: () => api.listConversations() },
      ];
      let index = 0;
      const runNext = () => {
        if (index >= keys.length) return;
        const item = keys[index++];
        void qc.prefetchQuery({
          queryKey: item.key,
          queryFn: item.fn,
          staleTime: cachePolicyFor(item.key).staleTime,
        }).finally(() => scheduleIdle(runNext));
      };
      runNext();
    };
    scheduleIdle(warm);
    return () => {};
  }, [qc]);
  return null;
}
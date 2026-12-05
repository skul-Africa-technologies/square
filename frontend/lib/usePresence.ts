"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function usePresence(userIds: Array<string | undefined>) {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))].sort();
  const key = ids.join("\0");

  return useQuery({
    queryKey: ["presence", key],
    queryFn: () => api.getPresence(ids),
    enabled: ids.length > 0,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible"
        ? 30_000
        : false,
  });
}

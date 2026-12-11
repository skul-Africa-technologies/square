"use client";

import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { cachePolicyFor } from "./cache-policy";

/** Prefetch a small first page, unless it is already cached or in flight. */
export function prefetchIfNeeded(
  qc: QueryClient,
  queryKey: QueryKey,
  queryFn: () => Promise<unknown>,
  enabled = true,
): void {
  if (!enabled) return;
  const state = qc.getQueryState(queryKey);
  if (state?.fetchStatus === "fetching") return;
  void qc.prefetchQuery({
    queryKey,
    queryFn,
    staleTime: cachePolicyFor(queryKey).staleTime,
  });
}

/**
 * Warm the cache when the user shows intent (hover, focus or touch), using
 * the same query and cache policy as the page itself.
 */
export function useIntentPrefetch(options: {
  queryKey: QueryKey;
  queryFn: () => Promise<unknown>;
  enabled?: boolean;
}) {
  const qc = useQueryClient();
  const prefetch = () => {
    if (options.enabled === false) return;
    void qc.prefetchQuery({
      queryKey: options.queryKey,
      queryFn: options.queryFn,
      staleTime: cachePolicyFor(options.queryKey).staleTime,
    });
  };
  return {
    onMouseEnter: prefetch,
    onFocus: prefetch,
    onTouchStart: prefetch,
  };
}

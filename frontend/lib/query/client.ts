"use client";

import { QueryClient, focusManager } from "@tanstack/react-query";
import { ClientApiError, shouldRetryApiQuery } from "@/lib/api/errors";
import { HOUR, cachePolicyFor } from "./cache-policy";
import { clearPersistedQueryCache } from "./persistence";

const FOCUS_REFRESH_GAP = 15_000;
const RECONNECT_REFRESH_GAP = 15_000;

let activeClient: QueryClient | null = null;
let listenersBound = false;
let lastFocusRefresh = 0;
let lastReconnectRefresh = 0;

/**
 * Focus and reconnect only revalidate stale queries. The gap stops a burst of
 * requests when the user tabs back and forth.
 */
function bindRefreshThrottle() {
  if (listenersBound || typeof window === "undefined") return;
  listenersBound = true;
  focusManager.setEventListener((setFocused) => {
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusRefresh < FOCUS_REFRESH_GAP) {
        setFocused(true);
        return;
      }
      lastFocusRefresh = now;
      setFocused(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") onFocus();
      else setFocused(false);
    };
    window.addEventListener("focus", onFocus, false);
    window.addEventListener("visibilitychange", onVisibility, false);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("visibilitychange", onVisibility);
    };
  });
  window.addEventListener("online", () => {
    const now = Date.now();
    if (now - lastReconnectRefresh < RECONNECT_REFRESH_GAP) return;
    lastReconnectRefresh = now;
  });
}

export function createQueryClient(): QueryClient {
  bindRefreshThrottle();
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: (query) => cachePolicyFor(query.queryKey).staleTime,
        gcTime: 12 * HOUR,
        refetchOnMount: false,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: shouldRetryApiQuery,
        retryDelay: () => 1_000,
        // Identical keys share one request and one cache entry by default.
        networkMode: "online",
      },
      mutations: { retry: 0 },
    },
  });
  // A deleted, blocked or revoked resource must not stay in the cache.
  client.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "error") return;
    const status = event.action.error instanceof ClientApiError ? event.action.error.status : undefined;
    if (status === 401) {
      void clearQueryCache();
      return;
    }
    if (status !== 403 && status !== 404) return;
    const key = event.query.queryKey;
    if (event.query.getObserversCount() > 0) {
      client.setQueryData(key, undefined);
    } else {
      client.removeQueries({ queryKey: key, exact: true });
    }
  });
  activeClient = client;
  return client;
}

/** The live client, for logout and session changes outside React. */
export function getActiveQueryClient(): QueryClient | null {
  return activeClient;
}

/** Remove all user data from memory and from the persisted cache. */
export async function clearQueryCache(): Promise<void> {
  activeClient?.clear();
  await clearPersistedQueryCache();
}

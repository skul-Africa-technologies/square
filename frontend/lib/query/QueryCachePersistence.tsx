"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  PERSIST_FORMAT,
  appVersion,
  clearPersistedQueryCache,
  getActiveUserId,
  isPayloadUsable,
  readPersistedCache,
  selectPersistableEntries,
  setActiveUserId,
  writePersistedCache,
} from "./persistence";

type Me = { id?: string };

/**
 * Hydrates the query cache from disk, then saves successful responses (max
 * 24h, capped size) under the current app version and user id.
 */
export function QueryCachePersistence() {
  const qc = useQueryClient();
  const userIdRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const version = appVersion();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastSaved = "";

    const save = (userId: string) => {
      const savedAt = Date.now();
      // Identity is always checked with the server at boot, never restored.
      const queries = qc.getQueryCache().getAll().filter((query) => query.queryKey[0] !== "me");
      const entries = selectPersistableEntries(queries, savedAt);
      if (entries.length === 0) return;
      const signature = JSON.stringify(entries);
      if (signature === lastSaved) return;
      lastSaved = signature;
      void writePersistedCache({ format: PERSIST_FORMAT, version, userId, savedAt, entries });
    };

    const persist = () => {
      if (!hydratedRef.current) return;
      const userId = qc.getQueryData<Me>(["me"])?.id;
      if (!userId) return;
      const previous = userIdRef.current;
      if (previous && previous !== userId) {
        // Another account signed in: nothing of the old user may stay around.
        qc.clear();
        userIdRef.current = userId;
        setActiveUserId(userId);
        void clearPersistedQueryCache().then(() => {
          setActiveUserId(userId);
          save(userId);
        });
        return;
      }
      userIdRef.current = userId;
      setActiveUserId(userId);
      save(userId);
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(persist, 1_000);
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") persist();
    };

    const cleanupRef = { current: () => {} };

    void (async () => {
      const storedUserId = getActiveUserId();
      if (storedUserId) {
        const payload = await readPersistedCache(storedUserId, version);
        if (cancelled) return;
        if (isPayloadUsable(payload, { version, userId: storedUserId })) {
          for (const entry of payload.entries) {
            qc.setQueryData(entry.key, entry.data, { updatedAt: entry.updatedAt });
          }
          userIdRef.current = storedUserId;
        } else {
          // Wrong user, old app version, expired or corrupt: drop everything.
          await clearPersistedQueryCache();
        }
      }
      if (cancelled) return;
      hydratedRef.current = true;
      // Now that hydration is done, start persisting and run an initial save.
      const unsubscribe = qc.getQueryCache().subscribe(schedule);
      document.addEventListener("visibilitychange", onVisibility);
      schedule();
      // Store cleanup via a ref so the outer cleanup can reach them.
      cleanupRef.current = () => {
        if (timer) clearTimeout(timer);
        unsubscribe();
        document.removeEventListener("visibilitychange", onVisibility);
      };
    })();

    return () => {
      cancelled = true;
      cleanupRef.current();
    };
  }, [qc]);

  return null;
}
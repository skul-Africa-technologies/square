"use client";

/**
 * Small persisted-cache layer for the Query cache. It stores only API response
 * data, never tokens. Everything is keyed by app version and user id, and is
 * removed on logout or when another user signs in.
 */
import { HOUR } from "./cache-policy";

export const PERSIST_PREFIX = "square:query-cache";
export const PERSIST_FORMAT = 2;
export const PERSIST_MAX_AGE = 14 * 24 * HOUR;
export const PERSIST_MAX_ENTRIES = 500;
export const PERSIST_MAX_BYTES = 25_000_000;
const DB_NAME = "square-query-cache";
const STORE = "entries";
const ACTIVE_USER_KEY = `${PERSIST_PREFIX}:active-user`;

export type PersistedEntry = { key: readonly unknown[]; data: unknown; updatedAt: number };

export type PersistedPayload = {
  format: number;
  version: string;
  userId: string;
  savedAt: number;
  entries: PersistedEntry[];
};

export function appVersion(): string {
  return process.env.NEXT_PUBLIC_APP_VERSION || "dev";
}

export function persistenceKey(version: string, userId: string): string {
  return `${PERSIST_PREFIX}:${version}:${userId}`;
}

/** A payload is only usable for the same app version, user and age window. */
export function isPayloadUsable(
  payload: PersistedPayload | null | undefined,
  expected: { version: string; userId: string; now?: number },
): payload is PersistedPayload {
  if (!payload) return false;
  if (payload.format !== PERSIST_FORMAT) return false;
  if (payload.version !== expected.version) return false;
  if (payload.userId !== expected.userId) return false;
  if (!Array.isArray(payload.entries)) return false;
  const now = expected.now ?? Date.now();
  return now - payload.savedAt <= PERSIST_MAX_AGE;
}

export function isEntryFresh(entry: PersistedEntry, savedAt: number, now = Date.now()): boolean {
  if (!Array.isArray(entry.key) || entry.data === undefined) return false;
  return now - Math.max(entry.updatedAt, savedAt) <= PERSIST_MAX_AGE;
}

type QueryLike = {
  queryKey: readonly unknown[];
  state: { status: string; data: unknown; dataUpdatedAt: number; error: unknown };
};

/** Newest first, successful only, capped by count and serialized size. */
export function selectPersistableEntries(queries: QueryLike[], savedAt: number, now = Date.now()): PersistedEntry[] {
  const candidates = queries
    .filter((query) => query.state.status === "success" && query.state.error == null && query.state.data !== undefined)
    .map((query) => ({ key: query.queryKey, data: query.state.data, updatedAt: query.state.dataUpdatedAt }))
    .filter((entry) => isEntryFresh(entry, savedAt, now))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, PERSIST_MAX_ENTRIES);

  const kept: PersistedEntry[] = [];
  let bytes = 0;
  for (const entry of candidates) {
    let size = 0;
    try {
      size = JSON.stringify(entry).length;
    } catch {
      continue;
    }
    if (bytes + size > PERSIST_MAX_BYTES) continue;
    bytes += size;
    kept.push(entry);
  }
  return kept;
}

export function getActiveUserId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_USER_KEY);
  } catch {
    return null;
  }
}

export function setActiveUserId(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACTIVE_USER_KEY, userId);
  } catch {
    /* Storage can be full or blocked. */
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

function localFallbackKey(key: string): string {
  return `local:${key}`;
}

export async function readPersistedCache(userId: string, version = appVersion()): Promise<PersistedPayload | null> {
  const key = persistenceKey(version, userId);
  const db = await openDb();
  if (db) {
    const payload = await new Promise<PersistedPayload | null>((resolve) => {
      try {
        const tx = db.transaction(STORE, "readonly");
        const request = tx.objectStore(STORE).get(key);
        request.onsuccess = () => resolve((request.result as PersistedPayload | undefined) ?? null);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    db.close();
    if (payload) return payload;
  }
  try {
    const raw = window.localStorage.getItem(localFallbackKey(key));
    return raw ? (JSON.parse(raw) as PersistedPayload) : null;
  } catch {
    return null;
  }
}

export async function writePersistedCache(payload: PersistedPayload): Promise<void> {
  const key = persistenceKey(payload.version, payload.userId);
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(payload, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
    return;
  }
  try {
    window.localStorage.setItem(localFallbackKey(key), JSON.stringify(payload));
  } catch {
    /* Storage can be full or blocked. */
  }
}

function removeLocalKeys(shouldRemove: (key: string) => boolean): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key && shouldRemove(key)) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    /* Storage can be blocked. */
  }
}

export async function deletePersistedCache(userId: string, version = appVersion()): Promise<void> {
  const key = persistenceKey(version, userId);
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }
  removeLocalKeys((candidate) => candidate === localFallbackKey(key) || candidate === key);
  try {
    if (window.localStorage.getItem(ACTIVE_USER_KEY) === userId) {
      window.localStorage.removeItem(ACTIVE_USER_KEY);
    }
  } catch {
    /* ignore */
  }
}

/** Logout, user switch and version bump all use this. */
export async function clearPersistedQueryCache(): Promise<void> {
  if (typeof window === "undefined") return;
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }
  removeLocalKeys((key) => key.startsWith(PERSIST_PREFIX) || key.startsWith(`local:${PERSIST_PREFIX}`));
}

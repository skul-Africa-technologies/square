const BUILD_ID = process.env.NEXT_PUBLIC_APP_VERSION || "development";
const BUILD_MARKER = "square:runtime-build";
const RECOVERY_MARKER = "square:pwa-recovery-attempted";
const APP_CACHE_PREFIXES = ["square-pwa-shell-", "square-pwa-runtime-"];

function didBuildChange(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const previousBuild = window.sessionStorage.getItem(BUILD_MARKER);
    window.sessionStorage.setItem(BUILD_MARKER, BUILD_ID);
    return previousBuild !== null && previousBuild !== BUILD_ID;
  } catch {
    return false;
  }
}

const BUILD_CHANGED = didBuildChange();

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "";
}

export function isRecoverableClientError(error: unknown): boolean {
  const message = errorMessage(error);
  if (/ChunkLoadError|Loading (?:CSS )?chunk .+ failed|CSS_CHUNK_LOAD_FAILED|Failed to fetch dynamically imported module|Importing a module script failed|Unexpected token ['"]?</i.test(message)) {
    return true;
  }
  return BUILD_CHANGED &&
    /Hydration failed|Hydration mismatch|Text content does not match server-rendered HTML|Minified React error #(?:418|423)/i.test(message);
}

function isSquareServiceWorker(registration: ServiceWorkerRegistration): boolean {
  return [registration.active, registration.waiting, registration.installing].some((worker) => {
    if (!worker) return false;
    try {
      const script = new URL(worker.scriptURL);
      return script.origin === window.location.origin && script.pathname === "/sw.js";
    } catch {
      return false;
    }
  });
}

export async function clearAppShellData(): Promise<void> {
  const failures: string[] = [];
  if ("serviceWorker" in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      const appRegistrations = registrations.filter(isSquareServiceWorker);
      const results = await Promise.allSettled(appRegistrations.map((registration) => registration.unregister()));
      if (results.some((result) => result.status === "rejected")) {
        failures.push("Could not unregister the Square service worker.");
      }
    } catch {
      failures.push("Could not inspect service worker registrations.");
    }
  }

  if ("caches" in window) {
    try {
      const keys = await window.caches.keys();
      const appCaches = keys.filter((key) => APP_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)));
      const results = await Promise.allSettled(appCaches.map((key) => window.caches.delete(key)));
      if (results.some((result) => result.status === "rejected")) {
        failures.push("Could not clear Square app-shell caches.");
      }
    } catch {
      failures.push("Could not inspect browser caches.");
    }
  }

  if (failures.length > 0) throw new Error(failures.join(" "));
}

export type AutomaticRecoveryOutcome =
  | "not-needed"
  | "reloading"
  | "in-progress"
  | "already-attempted"
  | "storage-unavailable";

let automaticRecoveryStarted = false;

export async function attemptAutomaticRecovery(error: unknown): Promise<AutomaticRecoveryOutcome> {
  const pathname = typeof window !== "undefined" ? window.location.pathname : "";
  if (pathname === "/login" || pathname === "/signup" || pathname.startsWith("/signup/setup") || pathname.startsWith("/complete-profile")) {
    return "not-needed";
  }
  if (!isRecoverableClientError(error)) return "not-needed";
  if (automaticRecoveryStarted) return "in-progress";

  let storage: Storage;
  try {
    storage = window.sessionStorage;
    if (storage.getItem(RECOVERY_MARKER)) return "already-attempted";
    storage.setItem(RECOVERY_MARKER, "1");
  } catch {
    return "storage-unavailable";
  }

  automaticRecoveryStarted = true;
  await clearAppShellData();
  window.location.reload();
  return "reloading";
}

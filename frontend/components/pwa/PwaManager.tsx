"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { Logo } from "@/components/brand/Logo";
import {
  brandForSeason,
  resolveBrandSeason,
  seasonIconNotificationsEnabled,
  syncBrandHeadLinks,
  type BrandSeason,
} from "@/lib/brand-season";
import brandAssets from "@/lib/brand-assets.generated.json";
import { reconcileIconVersion, type IconVersionState } from "@/lib/icon-version";

const VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0";
const DEFERRED_KEY = "square:pwa-update-deferred";
const UPDATED_KEY = "square:pwa-updated-version";
type IconNoticePlatform = "android" | "ios" | "desktop";

type PwaContextValue = {
  appVersion: string;
  updateDeferred: boolean;
  updateError: string;
  checking: boolean;
  checkForUpdates: () => Promise<void>;
};

const PwaContext = createContext<PwaContextValue>({
  appVersion: VERSION,
  updateDeferred: false,
  updateError: "",
  checking: false,
  checkForUpdates: async () => {},
});

function compareVersions(left: string, right: string): number {
  const parts = (value: string) => value.split(/[+-]/, 1)[0].split(".").map(Number);
  const a = parts(left);
  const b = parts(right);
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] || 0) - (b[index] || 0);
    if (difference) return difference;
  }
  return 0;
}

function isInstalledApp() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith("android-app://");
}

function iconNoticePlatform(): IconNoticePlatform {
  const userAgent = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(userAgent) && /Chrome/i.test(userAgent)) return "android";
  return "desktop";
}

function iconVersionState(season: BrandSeason): IconVersionState {
  return {
    season,
    normalHash: brandAssets.normal.hash,
    christmasHash: brandAssets.christmas.hash,
  };
}

function serviceWorkerUrl(season: BrandSeason) {
  return `/sw.js?season=${season}&icon=${brandForSeason(season).hash}`;
}

export function usePwa() {
  return useContext(PwaContext);
}

export function PwaManager({ children }: { children: ReactNode }) {
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [deferred, setDeferred] = useState(false);
  const [forced, setForced] = useState(false);
  const [offline, setOffline] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState("");
  const [checking, setChecking] = useState(false);
  const [success, setSuccess] = useState("");
  const [iconNotice, setIconNotice] = useState<IconNoticePlatform | null>(null);
  const [latestVersion, setLatestVersion] = useState(VERSION.split("+")[0]);
  const [closingCard, setClosingCard] = useState(false);

  const readClientVersion = useCallback(async () => {
    const versionInfo = await api.getClientVersion();
    setLatestVersion(versionInfo.latestVersion);
    setForced(compareVersions(VERSION, versionInfo.minClientVersion) < 0);
  }, []);

  const checkForUpdates = useCallback(async () => {
    setChecking(true);
    setUpdateError("");
    try {
      await readClientVersion();
      const current = registration.current;
      if (!current) throw new Error("Service worker registration is unavailable");
      await current.update();
      const deadline = Date.now() + 5_000;
      while (!current.waiting && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 200));
      }
      if (current.waiting) {
        setWaiting(true);
        setDeferred(false);
        try {
          sessionStorage.removeItem(DEFERRED_KEY);
        } catch {
          setDeferred(false);
        }
      }
      else if (!forced) setSuccess("Square is up to date");
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : "Could not check for updates.");
    } finally {
      setChecking(false);
    }
  }, [forced, readClientVersion]);

  const activateWaitingWorker = useCallback(async () => {
    let worker = registration.current?.waiting;
    if (!worker) {
      await checkForUpdates();
      worker = registration.current?.waiting;
      if (!worker) {
        if (forced) setUpdateError("No update is available yet. Retry when you have a connection.");
        return;
      }
    }
    setUpdating(true);
    setUpdateError("");
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
          reject(new Error("The update did not finish. Check your connection and retry."));
        }, 20_000);
        const onControllerChange = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        navigator.serviceWorker.addEventListener("controllerchange", onControllerChange, { once: true });
        worker.postMessage({ type: "SKIP_WAITING" });
      });
      try {
        sessionStorage.setItem(UPDATED_KEY, latestVersion);
        sessionStorage.removeItem(DEFERRED_KEY);
      } catch {
        setSuccess(`Updated to v${VERSION}`);
      }
      window.location.reload();
    } catch (error) {
      setUpdating(false);
      setUpdateError(error instanceof Error ? error.message : "The update could not be installed.");
    }
  }, [checkForUpdates, forced, latestVersion]);

  useEffect(() => {
    setOffline(!navigator.onLine);
    let activeSeason = resolveBrandSeason();
    const reconcileCurrentIcon = (season: BrandSeason) => {
      let storage: Storage | undefined;
      try {
        storage = window.localStorage;
      } catch {
        storage = undefined;
      }
      if (reconcileIconVersion(
        storage,
        iconVersionState(season),
        isInstalledApp(),
        seasonIconNotificationsEnabled(),
      )) {
        setIconNotice(iconNoticePlatform());
      }
    };
    const registerForSeason = async (season: BrandSeason) => {
      try {
        const registered = await navigator.serviceWorker.register(serviceWorkerUrl(season), {
          scope: "/",
          updateViaCache: "none",
        });
        registration.current = registered;
        if (registered.waiting) setWaiting(true);
        const observeInstalling = () => {
          const worker = registered.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && registered.waiting) setWaiting(true);
          });
        };
        registered.addEventListener("updatefound", observeInstalling);
        void registered.update();
      } catch {
        setUpdateError("Square could not enable offline support on this connection.");
      }
    };
    const reconcileSeason = () => {
      const nextSeason = resolveBrandSeason();
      if (nextSeason === activeSeason) return;
      activeSeason = nextSeason;
      syncBrandHeadLinks(nextSeason);
      reconcileCurrentIcon(nextSeason);
      if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
        void registerForSeason(nextSeason);
      }
    };
    syncBrandHeadLinks(activeSeason);
    reconcileCurrentIcon(activeSeason);
    try {
      setDeferred(sessionStorage.getItem(DEFERRED_KEY) === "1");
      const updatedVersion = sessionStorage.getItem(UPDATED_KEY);
      if (updatedVersion) {
        sessionStorage.removeItem(UPDATED_KEY);
        setSuccess(`Updated to v${updatedVersion}`);
      }
    } catch {
      setDeferred(false);
    }

    const handleOnline = () => {
      setOffline(false);
      reconcileSeason();
      void readClientVersion().catch(() => {});
      void registration.current?.update().catch(() => {});
    };
    const handleOffline = () => setOffline(true);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        reconcileSeason();
        void readClientVersion().catch(() => {});
        void registration.current?.update().catch(() => {});
      }
    };
    const handleRequired = () => setForced(true);
    const handleChunkError = (event: ErrorEvent | PromiseRejectionEvent) => {
      const reason = "reason" in event ? event.reason : event.message;
      const message = reason instanceof Error ? reason.message : String(reason || "");
      if (/ChunkLoadError|Loading chunk [\d]+ failed|CSS_CHUNK_LOAD_FAILED/i.test(message)) {
        setWaiting(true);
        setUpdateError("A newer version is available. Update Square to continue.");
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("square:client-upgrade-required", handleRequired);
    window.addEventListener("error", handleChunkError);
    window.addEventListener("unhandledrejection", handleChunkError);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void registerForSeason(activeSeason);
    }

    void readClientVersion().catch(() => {});
    const timer = window.setInterval(() => {
      reconcileSeason();
      void registration.current?.update().catch(() => {});
      void readClientVersion().catch(() => {});
    }, 60_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("square:client-upgrade-required", handleRequired);
      window.removeEventListener("error", handleChunkError);
      window.removeEventListener("unhandledrejection", handleChunkError);
    };
  }, [readClientVersion]);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => setSuccess(""), 4_000);
    return () => window.clearTimeout(timer);
  }, [success]);

  const deferUpdate = () => {
    setClosingCard(true);
    try {
      sessionStorage.setItem(DEFERRED_KEY, "1");
    } catch {}
    window.setTimeout(() => {
      setWaiting(false);
      setDeferred(true);
      setClosingCard(false);
    }, 150);
  };

  const value = useMemo(
    () => ({ appVersion: VERSION, updateDeferred: deferred, updateError, checking, checkForUpdates }),
    [deferred, updateError, checking, checkForUpdates],
  );

  return (
    <PwaContext.Provider value={value}>
      {children}
      {offline && (
        <div className="pwa-offline-screen" role="status" aria-live="polite">
          <section className="pwa-offline-card">
            <Logo size={56} alt="" />
            <h1>You&apos;re offline</h1>
            <p>Check your connection, then try again.</p>
            <button type="button" onClick={() => window.location.reload()}>Retry</button>
          </section>
        </div>
      )}
      {!forced && waiting && !deferred && !offline && (
        <aside className={`pwa-update-card${closingCard ? " pwa-fade-out" : ""}`} role="status" aria-live="polite">
          <Logo size={56} alt="" />
          <div className="pwa-update-copy">
            <strong>Update available</strong>
            <span>{updateError || "A new version of Square is ready."}</span>
            <div className="pwa-update-actions">
              <button
                type="button"
                className="pwa-update-primary"
                onClick={() => void activateWaitingWorker()}
                disabled={updating || checking}
              >
                {updating ? "Updating..." : updateError ? "Retry" : "Update now"}
              </button>
              <button type="button" className="pwa-update-later" onClick={deferUpdate}>Later</button>
            </div>
          </div>
        </aside>
      )}
      {forced && (
        <div className="pwa-required-screen" role="dialog" aria-modal="true" aria-labelledby="pwa-required-title">
          <section className="pwa-required-card">
            <Logo size={72} alt="" />
            <h1 id="pwa-required-title">Update required</h1>
            <p>This version of Square is no longer supported. Update to continue.</p>
            {updateError && <p className="pwa-update-error" role="alert">{updateError}</p>}
            <button type="button" onClick={() => void activateWaitingWorker()} disabled={updating || checking}>
              {updating ? "Updating..." : checking ? "Checking..." : "Update now"}
            </button>
          </section>
        </div>
      )}
      {iconNotice && (
        <div className="install-sheet-overlay fixed inset-0 z-[140] flex items-end justify-center bg-black/65 p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:items-center">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="icon-update-title"
            className="w-full max-w-md rounded-t-[24px] border border-border bg-bg-2 p-5 shadow-2xl sm:rounded-2xl"
          >
            <h2 id="icon-update-title" className="font-heading text-lg font-semibold">Square has a new app icon</h2>
            <p className="mt-3 text-sm text-muted">
              {iconNotice === "android"
                ? "Square has a new app icon. It will refresh on your home screen within a day or two. Want it now? Remove Square from your home screen and install it again."
                : iconNotice === "ios"
                  ? "Square has a new app icon. To see it, remove Square from your home screen and add it again (Share, then Add to Home Screen)."
                  : "Square has a new app icon. It will update automatically soon."}
            </p>
            {iconNotice === "ios" && (
              <ol className="mt-4 space-y-3">
                <li className="flex items-center gap-3 text-sm text-muted">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-blue">1</span>
                  <span>Open Square in Safari.</span>
                </li>
                <li className="flex items-center gap-3 text-sm text-muted">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-blue">2</span>
                  <span>Tap <strong>Share</strong> in Safari.</span>
                </li>
                <li className="flex items-center gap-3 text-sm text-muted">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-blue">3</span>
                  <span>Tap <strong>Add to Home Screen</strong>, then confirm <strong>Add</strong>.</span>
                </li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setIconNotice(null)}
              className="mt-5 min-h-11 w-full rounded-lg bg-lime px-4 text-sm font-semibold text-bg hover:bg-lime/90"
            >
              Got it
            </button>
          </section>
        </div>
      )}
      {success && !offline && (
        <div className="pwa-success-toast" role="status" aria-live="polite">{success}</div>
      )}
      {checking && !waiting && !forced && (
        <span className="sr-only" role="status">
          <RefreshCw aria-hidden="true" /> Checking for updates
        </span>
      )}
    </PwaContext.Provider>
  );
}

"use client";

import { usePathname } from "next/navigation";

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
import { RefreshCw, X } from "lucide-react";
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
import { RecoveryErrorScreen } from "@/components/pwa/RecoveryErrorScreen";
import { reportClientError } from "@/lib/client-error-reporting";
import { attemptAutomaticRecovery, isRecoverableClientError } from "@/lib/pwa-recovery";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

const VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0";
const DEFERRED_KEY = "square:pwa-update-deferred";
const UPDATED_KEY = "square:pwa-updated-version";
type IconNoticePlatform = "android" | "desktop";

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
  const parts = (value?: string | null) =>
    String(value ?? "").split(/[+-]/, 1)[0].split(".").map(Number);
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
  const pathname = usePathname();
  const isAuthRoute = pathname === '/login' || pathname === '/signup' || pathname?.startsWith('/signup/setup') || pathname?.startsWith('/complete-profile');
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
  const [runtimeError, setRuntimeError] = useState<Error | null>(null);
  const [latestVersion, setLatestVersion] = useState(VERSION.split("+")[0]);
  const [closingCard, setClosingCard] = useState(false);

  const readClientVersion = useCallback(async () => {
    const versionInfo = await api.getClientVersion();
    setLatestVersion(versionInfo.latestVersion);
    setForced(compareVersions(VERSION, versionInfo.minClientVersion) < 0);
  }, []);

  const checkBuildId = useCallback(async () => {
    try {
      const res = await fetch('/api/version', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { buildId?: string };
      if (data.buildId && data.buildId !== VERSION) {
        setWaiting(true);
        setDeferred(false);
      }
    } catch {}
  }, []);

  const checkForUpdates = useCallback(async () => {
    setChecking(true);
    setUpdateError("");
    try {
      await readClientVersion();
      await checkBuildId();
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
  }, [forced, readClientVersion, checkBuildId]);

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
        const lastReload = sessionStorage.getItem('square:pwa-reload-at');
        if (lastReload && Date.now() - Number(lastReload) < 30_000) {
          setUpdating(false);
          setUpdateError('Could not update, try again');
          return;
        }
        sessionStorage.setItem('square:pwa-reload-at', String(Date.now()));
        sessionStorage.setItem(UPDATED_KEY, latestVersion);
        sessionStorage.removeItem(DEFERRED_KEY);
      } catch {
        setSuccess(`Updated to v${VERSION}`);
      }
      if (isAuthRoute) {
        setSuccess(`Updated to v${VERSION}`);
        setUpdating(false);
        return;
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
      void checkBuildId().catch(() => {});
      void registration.current?.update().catch(() => {});
    };
    const handleOffline = () => setOffline(true);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        reconcileSeason();
        void readClientVersion().catch(() => {});
        void checkBuildId().catch(() => {});
        void registration.current?.update().catch(() => {});
      }
    };
    const handleFocus = () => {
      void readClientVersion().catch(() => {});
      void checkBuildId().catch(() => {});
      void registration.current?.update().catch(() => {});
    };
    const handleRequired = () => setForced(true);
    const handleClientFailure = (event: ErrorEvent | PromiseRejectionEvent) => {
      let reason: unknown;
      if (event.type === "unhandledrejection") {
        reason = (event as PromiseRejectionEvent).reason;
      } else {
        const errorEvent = event as ErrorEvent;
        if (errorEvent.error) reason = errorEvent.error;
        else if (/ChunkLoadError|Loading (?:CSS )?chunk .+ failed|CSS_CHUNK_LOAD_FAILED/i.test(errorEvent.message)) {
          reason = errorEvent.message;
        } else {
          return;
        }
      }

      const error = reason instanceof Error
        ? reason
        : new Error(typeof reason === "string" ? reason : "Unhandled client error");
      reportClientError(error);
      if (/ChunkLoadError|Loading (?:CSS )?chunk .+ failed|CSS_CHUNK_LOAD_FAILED/i.test(error.message)) {
        setWaiting(true);
        setDeferred(false);
        return;
      }
      if (!isRecoverableClientError(error)) {
        setRuntimeError(error);
        return;
      }
      void attemptAutomaticRecovery(error).then((outcome) => {
        if (outcome !== "reloading" && outcome !== "in-progress") setRuntimeError(error);
      }).catch((recoveryError: unknown) => {
        reportClientError(recoveryError);
        setRuntimeError(error);
      });
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("square:client-upgrade-required", handleRequired);
    window.addEventListener("error", handleClientFailure);
    window.addEventListener("unhandledrejection", handleClientFailure);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void registerForSeason(activeSeason);
    }

    void readClientVersion().catch(() => {});
    void checkBuildId().catch(() => {});
    const timer = window.setInterval(() => {
      const jitter = Math.floor(Math.random() * 60_000);
      window.setTimeout(() => {
        reconcileSeason();
        void registration.current?.update().catch(() => {});
        void readClientVersion().catch(() => {});
        void checkBuildId().catch(() => {});
        void checkForUpdates().catch(() => {});
      }, jitter);
    }, 600_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("square:client-upgrade-required", handleRequired);
      window.removeEventListener("error", handleClientFailure);
      window.removeEventListener("unhandledrejection", handleClientFailure);
    };
  }, [readClientVersion, checkForUpdates, checkBuildId]);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => setSuccess(""), 4_000);
    return () => window.clearTimeout(timer);
  }, [success]);

  const deferUpdate = () => {
    setClosingCard(true);
    try {
      sessionStorage.setItem(DEFERRED_KEY, "1");
      sessionStorage.setItem('square:pwa-update-snooze', String(Date.now() + 30 * 60 * 1000));
    } catch {}
    window.setTimeout(() => {
      setWaiting(false);
      setDeferred(true);
      setClosingCard(false);
    }, 150);
    window.setTimeout(() => {
      setDeferred(false);
      setWaiting(true);
    }, 30 * 60 * 1000);
  };

  const value = useMemo(
    () => ({ appVersion: VERSION, updateDeferred: deferred, updateError, checking, checkForUpdates }),
    [deferred, updateError, checking, checkForUpdates],
  );

  return (
    <PwaContext.Provider value={value}>
      {children}
      {offline && (
        <OverlayPortal>
          <div className="pwa-offline-screen" role="status" aria-live="polite">
            <section className="pwa-offline-card">
              <Logo size={56} alt="" />
              <h1>You&apos;re offline</h1>
              <p>Check your connection, then try again.</p>
              <button type="button" onClick={() => window.location.reload()}>Retry</button>
            </section>
          </div>
        </OverlayPortal>
      )}
      {!forced && waiting && !deferred && !offline && !isAuthRoute && (
        <div
          role="status"
          aria-live="polite"
          onTouchStart={(e) => { (window as unknown as { __pwaTouchStart?: number }).__pwaTouchStart = e.touches[0].clientY; }}
          onTouchEnd={(e) => {
            const start = (window as unknown as { __pwaTouchStart?: number }).__pwaTouchStart;
            const end = e.changedTouches[0]?.clientY;
            if (typeof start === 'number' && typeof end === 'number' && end - start > 50) deferUpdate();
          }}
          className={`fixed left-1/2 z-toast -translate-x-1/2 flex items-center gap-2 rounded-full border border-[#38c0ff]/35 bg-[#101410] px-3 py-2 shadow-[0_6px_24px_rgba(56,192,255,0.18)] ${closingCard ? "opacity-0 translate-y-2" : "opacity-100 translate-y-0"} transition-all duration-200`}
          style={{ bottom: 'calc(16px + env(safe-area-inset-bottom))', maxWidth: 'min(300px, 92vw)', width: 'auto', height: 40 }}
        >
          <RefreshCw className="h-4 w-4 text-[#38c0ff] motion-safe:animate-pulse" aria-hidden="true" />
          <span className="text-[13px] text-[#F5F7F2] whitespace-nowrap">New version ready</span>
          <button
            type="button"
            onClick={() => void activateWaitingWorker()}
            disabled={updating || checking}
            className="h-7 rounded-full bg-[#38c0ff] px-3 text-[13px] font-semibold text-[#0B0D0B] hover:bg-[#2ab0ef] disabled:opacity-60"
          >
            {updating ? (
              <span className="flex items-center gap-1"><RefreshCw className="h-3 w-3 animate-spin" />Updating...</span>
            ) : (
              "Update"
            )}
          </button>
          <button
            type="button"
            aria-label="Later"
            onClick={deferUpdate}
            className="flex h-8 w-8 items-center justify-center text-[#7f8c85]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      {forced && (
        <OverlayPortal>
          <div className="fixed inset-0 z-toast flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="pwa-required-title">
            <section className="w-full max-w-sm rounded-2xl border border-[#38c0ff]/35 bg-[#101410] p-6 text-center shadow-[0_6px_24px_rgba(56,192,255,0.18)]">
              <h1 id="pwa-required-title" className="text-[17px] font-semibold text-[#F5F7F2]">Update required</h1>
              <p className="mt-2 text-[13px] text-[#7f8c85]">This version of Square is no longer supported. Update to continue.</p>
              {updateError && <p className="mt-2 text-[13px] text-red-400" role="alert">{updateError}</p>}
              <button
                type="button"
                onClick={() => void activateWaitingWorker()}
                disabled={updating || checking}
                className="mt-4 h-9 w-full rounded-full bg-[#38c0ff] text-[13px] font-semibold text-[#0B0D0B] disabled:opacity-60"
              >
                {updating ? 'Updating...' : checking ? 'Checking...' : 'Update'}
              </button>
            </section>
          </div>
        </OverlayPortal>
      )}
      {iconNotice && (
        <OverlayPortal>
          <div className="install-sheet-overlay flex min-h-0 flex-1 items-end justify-center bg-black/65 p-3 sm:items-center">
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
                  : "Square has a new app icon. It will update automatically soon."}
              </p>
              <button
                type="button"
                onClick={() => setIconNotice(null)}
                className="mt-5 min-h-11 w-full rounded-lg bg-lime px-4 text-sm font-semibold text-bg hover:bg-lime/90"
              >
                Got it
              </button>
            </section>
          </div>
        </OverlayPortal>
      )}
      {success && !offline && (
        <div
          className="fixed left-1/2 z-toast -translate-x-1/2 flex items-center gap-2 rounded-full border border-[#38c0ff]/35 bg-[#101410] px-3 py-2 shadow-[0_6px_24px_rgba(56,192,255,0.18)]"
          style={{ bottom: 'calc(16px + env(safe-area-inset-bottom))', maxWidth: 'min(300px, 92vw)', height: 40 }}
          role="status"
          aria-live="polite"
        >
          <span className="text-[13px] text-[#F5F7F2]">{success === `Updated to v${VERSION}` ? 'Updated to the latest version' : success}</span>
        </div>
      )}
      {runtimeError && <RecoveryErrorScreen error={runtimeError} />}
      {checking && !waiting && !forced && (
        <span className="sr-only" role="status">
          <RefreshCw aria-hidden="true" /> Checking for updates
        </span>
      )}
    </PwaContext.Provider>
  );
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Download, X } from "lucide-react";
import {
  clearPendingInstallPrompt,
  getPendingInstallPrompt,
} from "@/lib/install-prompt";
import {
  resolveInstallButtonState,
  userAgentFamily,
  type InstallButtonState,
} from "@/lib/install-state";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { readAuthReason } from "@/lib/auth-reason";

type InstallContextValue = {
  buttonState: InstallButtonState;
  promptInstall: () => Promise<void>;
  dismissInstructions: () => void;
};

type InstalledRelatedAppsNavigator = Navigator & {
  getInstalledRelatedApps?: () => Promise<unknown[]>;
};

type PwaDebugInfo = {
  userAgentFamily: string;
  standalone: boolean;
  eventCaptured: boolean;
  installedRelatedApps: "yes" | "no" | "unavailable" | "error";
  manifestUrl: string;
  manifestFetched: string;
  firstInstallabilityProblem: string;
};

const InstallContext = createContext<InstallContextValue | null>(null);

function isStandalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches ?? false;
}

async function findInstalledRelatedApp(): Promise<{
  result: PwaDebugInfo["installedRelatedApps"];
  error?: string;
}> {
  const lookup = (navigator as InstalledRelatedAppsNavigator).getInstalledRelatedApps;
  if (typeof lookup !== "function") return { result: "unavailable" };
  try {
    const apps = await lookup.call(navigator);
    return { result: apps.length > 0 ? "yes" : "no" };
  } catch (error) {
    return {
      result: "error",
      error: error instanceof Error ? error.message : "The installed-app query failed.",
    };
  }
}

async function inspectInstallability(
  installedRelatedApps: PwaDebugInfo["installedRelatedApps"],
  relatedAppsError?: string,
): Promise<PwaDebugInfo> {
  const uaFamily = userAgentFamily(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  const standalone = isStandalone();
  const eventCaptured = Boolean(getPendingInstallPrompt());
  const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  const manifestUrl = manifestLink?.href || "Not linked";
  let manifestFetched = "No";
  let firstInstallabilityProblem = relatedAppsError
    ? `Installed-app lookup failed: ${relatedAppsError}`
    : "";

  if (manifestLink) {
    try {
      const response = await fetch(manifestUrl, { cache: "no-store", redirect: "manual" });
      manifestFetched = response.ok && !response.redirected
        ? `Yes (HTTP ${response.status})`
        : `No (HTTP ${response.status}${response.type === "opaqueredirect" ? ", redirect" : ""})`;
      if (!response.ok || response.redirected) {
        firstInstallabilityProblem ||= "The web app manifest did not load directly.";
      } else {
        const manifest = await response.json() as {
          display?: string;
          id?: string;
          scope?: string;
          start_url?: string;
          icons?: Array<{ sizes?: string; type?: string; purpose?: string }>;
        };
        const icons = manifest.icons ?? [];
        if (manifest.display !== "standalone") {
          firstInstallabilityProblem ||= "Manifest display is not standalone.";
        } else if (!manifest.id || !manifest.start_url || !manifest.scope) {
          firstInstallabilityProblem ||= "The manifest is missing app identity or launch URLs.";
        } else if (
          !icons.some((icon) => icon.sizes === "192x192" && icon.type === "image/png" && icon.purpose?.includes("any")) ||
          !icons.some((icon) => icon.sizes === "512x512" && icon.type === "image/png" && icon.purpose?.includes("any")) ||
          !icons.some((icon) => icon.sizes === "512x512" && icon.type === "image/png" && icon.purpose?.includes("maskable"))
        ) {
          firstInstallabilityProblem ||= "The manifest is missing a required PNG app icon.";
        }
      }
    } catch (error) {
      manifestFetched = "No (request failed)";
      firstInstallabilityProblem ||= error instanceof Error
        ? `The manifest request failed: ${error.message}`
        : "The manifest request failed.";
    }
  } else {
    firstInstallabilityProblem ||= "No web app manifest link is present.";
  }

  if (!firstInstallabilityProblem) {
    const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    if (!registration?.active) {
      firstInstallabilityProblem = "No active service worker is registered.";
    } else {
      try {
        const response = await fetch(registration.active.scriptURL, {
          cache: "no-store",
          redirect: "manual",
        });
        if (!response.ok || response.redirected) {
          firstInstallabilityProblem = "The service worker script did not load directly.";
        } else if (!/\baddEventListener\s*\(\s*["']fetch["']/.test(await response.text())) {
          firstInstallabilityProblem = "The active service worker has no fetch handler.";
        }
      } catch {
        firstInstallabilityProblem = "The service worker script could not be inspected.";
      }
    }
  }

  return {
    userAgentFamily: uaFamily,
    standalone,
    eventCaptured,
    installedRelatedApps,
    manifestUrl,
    manifestFetched,
    firstInstallabilityProblem: firstInstallabilityProblem || "The browser has not reported an installability problem.",
  };
}

export function InstallProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [userAgent, setUserAgent] = useState("");
  const [platform, setPlatform] = useState("");
  const [maxTouchPoints, setMaxTouchPoints] = useState(0);
  const [standalone, setStandalone] = useState(false);
  const [installedRelatedApp, setInstalledRelatedApp] = useState(false);
  const [installedByEvent, setInstalledByEvent] = useState(false);
  const [promptAvailable, setPromptAvailable] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [installError, setInstallError] = useState("");
  const [debugEnabled, setDebugEnabled] = useState(false);
  const [debugInfo, setDebugInfo] = useState<PwaDebugInfo | null>(null);
  const [authReason, setAuthReason] = useState<string>("");

  const isInstalled = standalone || installedRelatedApp || installedByEvent;
  const buttonState = ready
    ? resolveInstallButtonState({
        userAgent,
        platform,
        maxTouchPoints,
        standalone,
        installed: isInstalled,
        promptAvailable,
      })
    : "hidden";

  useEffect(() => {
    const showDebug = new URLSearchParams(window.location.search).get("pwa-debug") === "1";
    const appleMobileUa = navigator.userAgent;
    setUserAgent(appleMobileUa);
    setPlatform(navigator.platform);
    setMaxTouchPoints(navigator.maxTouchPoints);
    setStandalone(isStandalone());
    setPromptAvailable(Boolean(getPendingInstallPrompt()));
    setDebugEnabled(showDebug);
    if (showDebug) {
      const reason = readAuthReason();
      setAuthReason(reason ? `${reason.code} (${reason.at})` : "none recorded");
    }

    let active = true;
    void findInstalledRelatedApp().then(({ result, error }) => {
      if (!active) return;
      setInstalledRelatedApp(result === "yes");
      setReady(true);
      window.__squareInstallProviderReady = true;
      if (showDebug) {
        void inspectInstallability(result, error).then((info) => {
          if (active) setDebugInfo(info);
        });
      }
    });

    const updatePrompt = () => setPromptAvailable(Boolean(getPendingInstallPrompt()));
    const handleAppInstalled = () => {
      setInstalledByEvent(true);
      setPromptAvailable(false);
    };
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const updateStandalone = () => setStandalone(isStandalone());
    window.addEventListener("square:install-prompt-state-change", updatePrompt);
    window.addEventListener("square:install-prompt-available", updatePrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    displayMode.addEventListener?.("change", updateStandalone);

    return () => {
      active = false;
      window.removeEventListener("square:install-prompt-state-change", updatePrompt);
      window.removeEventListener("square:install-prompt-available", updatePrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      displayMode.removeEventListener?.("change", updateStandalone);
    };
  }, []);

  const dismissInstructions = useCallback(() => {
    setInstructionsOpen(false);
  }, []);

  const promptInstall = useCallback(async () => {
    setInstallError("");
    const prompt = getPendingInstallPrompt();
    if (!prompt) {
      setInstructionsOpen(true);
      return;
    }
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      clearPendingInstallPrompt();
      setPromptAvailable(false);
      if (choice.outcome === "accepted") setInstalledByEvent(true);
    } catch (error) {
      setInstallError(error instanceof Error
        ? error.message
        : "Square could not open the browser install prompt.");
    }
  }, []);

  const value = useMemo(
    () => ({ buttonState, promptInstall, dismissInstructions }),
    [buttonState, promptInstall, dismissInstructions],
  );

  return (
    <InstallContext.Provider value={value}>
      {children}
      {instructionsOpen && (
        <OverlayPortal>
          <div
            className="install-sheet-overlay flex min-h-0 flex-1 items-end justify-center p-3 sm:items-center"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) dismissInstructions();
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="install-square-title"
              className="w-full max-w-md rounded-t-[24px] border border-[rgba(255,255,255,0.08)] glass-surface p-5 sm:rounded-2xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 id="install-square-title" className="font-heading text-lg font-semibold">Install Square</h2>
                <button
                  type="button"
                  aria-label="Close install instructions"
                  onClick={dismissInstructions}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="text-sm text-muted">
                Open the browser menu (three dots) and tap Install app or Add to Home screen.
              </p>
              <button
                type="button"
                onClick={dismissInstructions}
                className="mt-5 min-h-11 w-full rounded-lg border border-border bg-surface px-4 text-sm font-medium text-text hover:bg-surface-hi"
              >
                Not now
              </button>
            </section>
          </div>
        </OverlayPortal>
      )}
      {installError && (
        <div
          role="alert"
          className="fixed bottom-20 left-1/2 z-toast -translate-x-1/2 rounded-lg border border-border bg-panel px-4 py-3 text-sm text-text shadow-xl"
        >
          {installError}
        </div>
      )}
      {debugEnabled && (
        <aside className="fixed left-2 top-2 z-system max-h-[45vh] max-w-[min(94vw,560px)] overflow-auto rounded-lg border border-border bg-bg-2 p-3 font-mono text-xs text-text shadow-xl">
          <strong>PWA debug</strong>
          <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
            <dt>User agent</dt><dd>{debugInfo?.userAgentFamily ?? "Checking..."}</dd>
            <dt>Standalone</dt><dd>{standalone ? "yes" : "no"}</dd>
            <dt>Event captured</dt><dd>{promptAvailable ? "yes" : "no"}</dd>
            <dt>Installed (related apps)</dt><dd>{debugInfo?.installedRelatedApps ?? "Checking..."}</dd>
            <dt>Manifest URL</dt><dd className="break-all">{debugInfo?.manifestUrl ?? "Checking..."}</dd>
            <dt>Manifest fetched</dt><dd>{debugInfo?.manifestFetched ?? "Checking..."}</dd>
            <dt>First installability problem</dt><dd>{debugInfo?.firstInstallabilityProblem ?? "Checking..."}</dd>
            <dt>Last session end</dt><dd>{authReason}</dd>
          </dl>
        </aside>
      )}
    </InstallContext.Provider>
  );
}

export function useInstall() {
  const context = useContext(InstallContext);
  if (!context) throw new Error("useInstall must be used within InstallProvider");
  return context;
}

export function InstallButton({
  variant = "login",
  onActivate,
}: {
  variant?: "login" | "menu";
  onActivate?: () => void;
}) {
  const { buttonState, promptInstall } = useInstall();
  // iOS install instructions are intentionally disabled for now so they can be added back later.
  if (buttonState === "hidden") return null;

  const buttonClass = variant === "login"
    ? "install-square-button flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-[#303A2D] bg-[#101410] px-4 text-sm font-medium text-[#F5F7F2] hover:bg-[#1a1f17]"
    : "flex min-h-11 w-full items-center gap-2 rounded-lg border border-[#303A2D] bg-[#101410] px-3 py-2 text-sm font-medium text-[#F5F7F2] hover:bg-[#1a1f17]";

  return (
    <button
      type="button"
      role={variant === "menu" ? "menuitem" : undefined}
      onClick={() => {
        void promptInstall();
        onActivate?.();
      }}
      className={buttonClass}
    >
      <Download className="h-4 w-4 text-[#B6FF3B]" aria-hidden="true" />
      Install Square
    </button>
  );
}

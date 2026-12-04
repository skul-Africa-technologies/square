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
import { Download, Plus, Share, X } from "lucide-react";

const DISMISSED_KEY = "square:pwa-install-dismissed-until";
const DISMISS_DURATION = 7 * 24 * 60 * 60 * 1000;

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type InstallWindow = Window & {
  __squareInstallPrompt?: BeforeInstallPromptEvent | null;
};

type InstallContextValue = {
  canInstall: boolean;
  isInstalled: boolean;
  isIos: boolean;
  promptInstall: () => Promise<void>;
  dismissInstructions: () => void;
};

const InstallContext = createContext<InstallContextValue | null>(null);

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function rememberDismissal() {
  try {
    localStorage.setItem(DISMISSED_KEY, String(Date.now() + DISMISS_DURATION));
  } catch {
    // Keep the dismissal for the current page lifetime if storage is unavailable.
  }
}

export function InstallProvider({ children }: { children: ReactNode }) {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [installError, setInstallError] = useState("");

  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIos(ios);
    setIsInstalled(isStandalone());

    try {
      const dismissedUntil = Number(localStorage.getItem(DISMISSED_KEY) || 0);
      setDismissed(dismissedUntil > Date.now());
    } catch {
      setDismissed(false);
    }

    const syncPrompt = () => {
      const event = (window as InstallWindow).__squareInstallPrompt;
      if (event) setInstallPrompt(event);
    };
    const capturePrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      (window as InstallWindow).__squareInstallPrompt = promptEvent;
      setInstallPrompt(promptEvent);
    };
    const handleInstalled = () => {
      (window as InstallWindow).__squareInstallPrompt = null;
      setInstallPrompt(null);
      setIsInstalled(true);
    };

    syncPrompt();
    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("square:install-prompt-available", syncPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const handleDisplayModeChange = () => {
      const installed = isStandalone();
      setIsInstalled(installed);
      if (installed) setInstallPrompt(null);
    };
    displayMode.addEventListener?.("change", handleDisplayModeChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("square:install-prompt-available", syncPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
      displayMode.removeEventListener?.("change", handleDisplayModeChange);
    };
  }, []);

  const dismissInstructions = useCallback(() => {
    rememberDismissal();
    setDismissed(true);
    setInstructionsOpen(false);
  }, []);

  const promptInstall = useCallback(async () => {
    setInstallError("");
    if (installPrompt) {
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        (window as InstallWindow).__squareInstallPrompt = null;
        setInstallPrompt(null);
        if (choice.outcome === "accepted") {
          setIsInstalled(true);
        } else {
          rememberDismissal();
          setDismissed(true);
        }
      } catch {
        setInstallError("Square could not open the install prompt. Please try again.");
      }
      return;
    }
    if (isIos && !isInstalled) setInstructionsOpen(true);
  }, [installPrompt, isInstalled, isIos]);

  const canInstall = !isInstalled && !dismissed && Boolean(installPrompt || isIos);
  const value = useMemo(
    () => ({ canInstall, isInstalled, isIos, promptInstall, dismissInstructions }),
    [canInstall, isInstalled, isIos, promptInstall, dismissInstructions],
  );

  return (
    <InstallContext.Provider value={value}>
      {children}
      {instructionsOpen && (
        <div
          className="install-sheet-overlay fixed inset-0 z-[130] flex items-end justify-center bg-black/65 p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) dismissInstructions();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-square-title"
            className="w-full max-w-md rounded-t-[24px] border border-border bg-bg-2 p-5 shadow-2xl sm:rounded-2xl"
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
            <p className="mb-4 text-sm text-muted">Open this page in Safari to add Square to your Home Screen.</p>
            <ol className="space-y-3">
              <li className="flex items-center gap-3 text-sm text-muted">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-blue">
                  <Share className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Tap <strong>Share</strong> in Safari.</span>
              </li>
              <li className="flex items-center gap-3 text-sm text-muted">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-blue">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Tap <strong>Add to Home Screen</strong>, then confirm <strong>Add</strong>.</span>
              </li>
            </ol>
            <button
              type="button"
              onClick={dismissInstructions}
              className="mt-5 min-h-11 w-full rounded-lg border border-border bg-surface px-4 text-sm font-medium text-text hover:bg-surface-hi"
            >
              Not now
            </button>
          </section>
        </div>
      )}
      {installError && (
        <div
          role="alert"
          className="fixed bottom-20 left-1/2 z-[140] -translate-x-1/2 rounded-lg border border-border bg-panel px-4 py-3 text-sm text-text shadow-xl"
        >
          {installError}
        </div>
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
  const { canInstall, isIos, promptInstall } = useInstall();
  if (!canInstall) return null;

  const buttonClass = variant === "login"
    ? "install-square-button fixed bottom-[max(72px,calc(env(safe-area-inset-bottom)+48px))] left-1/2 z-20 flex min-h-11 w-[min(360px,calc(100vw-48px))] -translate-x-1/2 items-center justify-center gap-2 rounded-lg border border-[#B8F230] bg-[#B8F230] px-4 text-sm font-semibold text-black shadow-lg hover:bg-[#a8df24]"
    : "flex min-h-11 w-full items-center gap-2 rounded-lg bg-[#B8F230] px-3 py-2 text-sm font-semibold text-black hover:bg-[#a8df24]";

  return (
    <button
      type="button"
      role={variant === "menu" ? "menuitem" : undefined}
      aria-haspopup={isIos ? "dialog" : undefined}
      onClick={() => {
        void promptInstall();
        onActivate?.();
      }}
      className={buttonClass}
    >
      <Download className="h-4 w-4" aria-hidden="true" />
      Install Square
    </button>
  );
}

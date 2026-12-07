export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

declare global {
  interface Window {
    __squareInstallPrompt?: BeforeInstallPromptEvent | null;
    __squareInstallProviderReady?: boolean;
  }
}

let pendingInstallPrompt: BeforeInstallPromptEvent | null =
  typeof window === "undefined" ? null : window.__squareInstallPrompt ?? null;

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pendingInstallPrompt = event as BeforeInstallPromptEvent;
    window.__squareInstallPrompt = pendingInstallPrompt;
    window.dispatchEvent(new Event("square:install-prompt-state-change"));
  });
  window.addEventListener("square:install-prompt-available", () => {
    pendingInstallPrompt = window.__squareInstallPrompt ?? null;
    window.dispatchEvent(new Event("square:install-prompt-state-change"));
  });
  window.addEventListener("appinstalled", () => {
    pendingInstallPrompt = null;
    window.__squareInstallPrompt = null;
    window.dispatchEvent(new Event("square:install-prompt-state-change"));
  });
}

export function getPendingInstallPrompt(): BeforeInstallPromptEvent | null {
  return pendingInstallPrompt;
}

export function clearPendingInstallPrompt(): void {
  pendingInstallPrompt = null;
  if (typeof window !== "undefined") {
    window.__squareInstallPrompt = null;
    window.dispatchEvent(new Event("square:install-prompt-state-change"));
  }
}

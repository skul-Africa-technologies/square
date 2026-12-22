import { isConnectionDown } from "@/lib/connection-state";

type ErrorWithCode = { code?: unknown; issues?: unknown };

const FRIENDLY: Record<string, string> = {
  reaction_limit_reached: "This message has too many different reactions.",
  emoji_not_allowed: "That reaction isn't available.",
  rate_limited: "Slow down a little.",
  too_many_requests: "Slow down a little.",
};

export function friendlyErrorMessage(error: unknown, fallback = "Something went wrong."): string {
  if (error && typeof error === "object") {
    const code = (error as ErrorWithCode).code;
    if (typeof code === "string") {
      const normalizedCode = code.toLowerCase().replaceAll("-", "_");
      if (FRIENDLY[normalizedCode]) return FRIENDLY[normalizedCode];
    }
  }
  return fallback;
}

let lastMessage = "";
let lastAt = 0;

export function showErrorToast(message: string): void {
  if (typeof window === "undefined") return;
  if (/cannot reach|no internet|no connection|offline|network/i.test(message)) {
    try {
      if (isConnectionDown()) return;
    } catch {
      /* ignore */
    }
  }
  const now = Date.now();
  if (message === lastMessage && now - lastAt < 4000) return;
  lastMessage = message;
  lastAt = now;
  window.dispatchEvent(new CustomEvent("square:toast", { detail: { message, type: "error" } }));
}
export function showInfoToast(message: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("square:toast", { detail: { message, type: "info" } }));
}
export function showSuccessToast(message: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("square:toast", { detail: { message, type: "success" } }));
}

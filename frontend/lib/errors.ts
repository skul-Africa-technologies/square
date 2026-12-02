type ErrorWithCode = { code?: unknown; issues?: unknown };

const FRIENDLY: Record<string, string> = {
  reaction_limit_reached: "This message has too many different reactions.",
  emoji_not_allowed: "That reaction isn't available.",
  rate_limited: "Slow down a little.",
  too_many_requests: "Slow down a little.",
};

export function friendlyErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const code = (error as ErrorWithCode).code;
    if (typeof code === "string" && FRIENDLY[code]) return FRIENDLY[code];
    if (Array.isArray((error as ErrorWithCode).issues)) return "Something went wrong.";
  }
  return "Something went wrong.";
}

let lastMessage = "";
let lastAt = 0;

export function showErrorToast(message: string): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  if (message === lastMessage && now - lastAt < 4000) return;
  lastMessage = message;
  lastAt = now;
  window.dispatchEvent(new CustomEvent("square:toast", { detail: { message } }));
  if (process.env.NODE_ENV !== "production") {
    // Technical details stay in the console, never in the UI.
    console.debug("[square] reaction error", message);
  }
}
export function showInfoToast(message: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("square:toast", { detail: { message } }));
}

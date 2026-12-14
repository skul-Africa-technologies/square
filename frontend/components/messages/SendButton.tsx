"use client";

import { useEffect, useRef, useState } from "react";
import { Ellipsis, SendHorizontal } from "lucide-react";
import clsx from "clsx";

/**
 * Composer send button.
 * - Empty: three dots, muted, disabled (does nothing).
 * - Has text: paper plane in the active lime state (120ms crossfade/rotate in).
 * - On send: plane flies out (translate up-right, scale 0.8, fade, ~220ms ease-in),
 *   then fresh dots fade in (~150ms) because the composer is empty again.
 * CSS transforms/opacity only; fixed box, no layout shift. With
 * prefers-reduced-motion the flight is replaced by a quick fade (handled by
 * the motion-reduce variants below). The send itself is triggered by the
 * caller via `onSend` and is guarded so a double-tap cannot double-send.
 */
export function SendButton({
  hasText,
  onSend,
  disabled = false,
  className,
}: {
  hasText: boolean;
  onSend: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const [phase, setPhase] = useState<"idle" | "sending">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSentAt = useRef(0);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const flying = phase === "sending";

  const handleClick = () => {
    if (!hasText || disabled || flying) return;
    const now = Date.now();
    if (lastSentAt.current && now - lastSentAt.current < 400) return;
    lastSentAt.current = now;
    setPhase("sending");
    onSend();
    timerRef.current = setTimeout(() => setPhase("idle"), 220);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={!hasText || disabled}
      aria-label={hasText ? "Send message" : "Nothing to send"}
      data-send-state={flying ? "sending" : hasText ? "ready" : "empty"}
      className={clsx(
        "relative inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg transition-colors duration-150",
        hasText || flying
          ? "bg-lime text-bg hover:bg-lime-hover"
          : "bg-surface text-muted",
        "disabled:cursor-not-allowed",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          "absolute inset-0 flex items-center justify-center transition-all duration-150 ease-out motion-reduce:transition-opacity",
          hasText || flying ? "rotate-0 scale-100 opacity-100" : "rotate-90 scale-75 opacity-0",
        )}
      >
        <SendHorizontal
          className={clsx(
            "h-4 w-4 transition-all ease-in motion-reduce:transition-opacity",
            flying
              ? "translate-x-6 -translate-y-6 scale-[0.8] opacity-0 duration-[220ms] motion-reduce:translate-x-0 motion-reduce:translate-y-0 motion-reduce:scale-100"
              : "translate-x-0 translate-y-0 scale-100 opacity-100 duration-150",
          )}
          aria-hidden="true"
        />
      </span>
      <span
        aria-hidden="true"
        className={clsx(
          "absolute inset-0 flex items-center justify-center transition-all duration-150 ease-out motion-reduce:transition-opacity",
          hasText || flying ? "-rotate-90 scale-75 opacity-0" : "rotate-0 scale-100 opacity-100",
        )}
      >
        <Ellipsis className="h-4 w-4" aria-hidden="true" />
      </span>
    </button>
  );
}

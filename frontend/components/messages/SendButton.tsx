"use client";

import { useEffect, useRef, useState } from "react";
import { Ellipsis, SendHorizontal } from "lucide-react";
import clsx from "clsx";

export function SendButton({
  hasText,
  onSend,
  disabled = false,
  className,
  trigger = 0,
}: {
  hasText: boolean;
  onSend: () => void;
  disabled?: boolean;
  className?: string;
  trigger?: number;
}) {
  const [phase, setPhase] = useState<"idle" | "sending">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  useEffect(() => {
    if (!trigger) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    setPhase("sending");
    timerRef.current = setTimeout(() => setPhase("idle"), 240);
  }, [trigger]);

  const flying = phase === "sending";

  const handleClick = () => {
    if (!hasText || disabled) return;
    onSend();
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
          key={flying ? `fly-${trigger}` : "plane"}
          className={clsx(
            "h-4 w-4",
            flying ? "send-button-fly" : "transition-all duration-150",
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
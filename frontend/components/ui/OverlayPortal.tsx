"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

let activeOverlayCount = 0;
let previousBodyOverflow = "";
let previousInertStates: Array<{ element: HTMLElement; inert: boolean }> = [];

export function OverlayPortal({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    activeOverlayCount += 1;
    if (activeOverlayCount === 1) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      previousInertStates = Array.from(document.querySelectorAll<HTMLElement>(".mobile-shell, .shell-grid"))
        .map((element) => ({ element, inert: element.inert }));
      for (const { element } of previousInertStates) element.inert = true;
    }
    document.body.dataset.overlayOpen = "true";

    const updateViewport = () => {
      const viewport = window.visualViewport;
      root.style.top = `${viewport?.offsetTop ?? 0}px`;
      root.style.bottom = "auto";
      root.style.height = `${viewport?.height ?? window.innerHeight}px`;
    };
    updateViewport();
    window.visualViewport?.addEventListener("resize", updateViewport);
    window.visualViewport?.addEventListener("scroll", updateViewport);
    window.addEventListener("resize", updateViewport);

    return () => {
      window.visualViewport?.removeEventListener("resize", updateViewport);
      window.visualViewport?.removeEventListener("scroll", updateViewport);
      window.removeEventListener("resize", updateViewport);
      activeOverlayCount = Math.max(0, activeOverlayCount - 1);
      if (activeOverlayCount === 0) {
        delete document.body.dataset.overlayOpen;
        document.body.style.overflow = previousBodyOverflow;
        for (const { element, inert } of previousInertStates) element.inert = inert;
        previousInertStates = [];
      }
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div ref={rootRef} className="overlay-portal-root">{children}</div>,
    document.body,
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { showInfoToast } from "@/lib/errors";

const PTR_FLAG = "square:ptr-reloading";
const PTR_FLAG_TTL = 10_000;
const MAX_PULL = 96;
const RESISTANCE = 0.5;
const THRESHOLD = 72;
const SETTLE_OFFSET = 64;
const MIN_LOADING_MS = 600;
const SETTLE_DURATION = 280;

function isInstalledApp() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith("android-app://")
  );
}

function isMobile() {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 768;
}

function findScrollContainer(target: EventTarget | null): HTMLElement | null {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
      return node;
    }
    node = node.parentElement;
  }
  // fallback to main mobile sheet content / main content
  return document.querySelector(".mobile-sheet-content, .main-content") as HTMLElement | null;
}

function atTop(container: HTMLElement | null) {
  if (!container) return true;
  if (container.scrollHeight <= container.clientHeight + 1) return true;
  return container.scrollTop <= 0;
}

function isInteractiveBlocked() {
  if (document.body.getAttribute("data-overlay-open") === "true") return true;
  if (document.querySelector("[role='dialog'], [role='alertdialog']")) return true;
  const active = document.activeElement;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.getAttribute("contenteditable") === "true")) return true;
  if (window.getSelection && window.getSelection()?.toString()) return true;
  return false;
}

export function PullToRefresh() {
  const [pulling, setPulling] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [settling, setSettling] = useState(false);
  const [reloading, setReloading] = useState(false);

  const startRef = useRef<{ y: number; x: number; container: HTMLElement | null } | null>(null);
  const offsetRef = useRef(0);
  const cancelledRef = useRef(false);

  // Post-reload settle
  useEffect(() => {
    if (typeof window === "undefined") return;
    let flag: string | null = null;
    try {
      flag = sessionStorage.getItem(PTR_FLAG);
    } catch {
      flag = null;
    }
    if (!flag) return;
    const ts = Number(flag);
    try {
      sessionStorage.removeItem(PTR_FLAG);
    } catch {}
    if (!Number.isFinite(ts) || Date.now() - ts > PTR_FLAG_TTL) return;

    const shell = document.querySelector(".mobile-shell") as HTMLElement | null;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (shell && !reduced) {
      shell.style.transition = "none";
      shell.style.transform = `translateY(${SETTLE_OFFSET}px)`;
    }
    setReloading(true);
    // wait for first screen render then slide up
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (shell && !reduced) {
          shell.style.transition = `transform ${SETTLE_DURATION}ms ease-out`;
          shell.style.transform = "translateY(0px)";
        }
        window.setTimeout(() => {
          if (shell) {
            shell.style.transition = "";
            shell.style.transform = "";
          }
          setReloading(false);
        }, SETTLE_DURATION);
      });
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isInstalledApp() || !isMobile()) return;

    const shell = () => document.querySelector(".mobile-shell") as HTMLElement | null;

    const applyTransform = (value: number) => {
      offsetRef.current = value;
      const el = shell();
      if (el) el.style.transform = value > 0 ? `translateY(${value}px)` : "";
    };

    const reset = (animate: boolean) => {
      const el = shell();
      if (el) {
        if (animate) el.style.transition = "transform 220ms ease-out";
        else el.style.transition = "none";
        el.style.transform = "translateY(0px)";
        window.setTimeout(() => {
          if (el) el.style.transition = "";
        }, animate ? 220 : 0);
      }
      setOffset(0);
      setPulling(false);
      offsetRef.current = 0;
      const el2 = shell();
      if (el2) el2.style.pointerEvents = "";
    };

    const onTouchStart = (e: TouchEvent) => {
      if (loading || reloading || settling) return;
      if (isInteractiveBlocked()) return;
      if (e.touches.length !== 1) return;
      const container = findScrollContainer(e.target);
      if (!atTop(container)) return;
      startRef.current = { y: e.touches[0].clientY, x: e.touches[0].clientX, container };
      cancelledRef.current = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!startRef.current || cancelledRef.current) return;
      if (loading) return;
      const touch = e.touches[0];
      const dx = touch.clientX - startRef.current.x;
      const dy = touch.clientY - startRef.current.y;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
        cancelledRef.current = true;
        reset(false);
        return;
      }
      if (dy <= 0) return;
      // vertical dominant
      if (Math.abs(dy) < 4) return;
      const raw = dy * RESISTANCE;
      const value = Math.min(MAX_PULL, raw);
      if (value > 0) {
        // prevent native scroll only while gesture active at top
        if (startRef.current.container && startRef.current.container.scrollTop <= 0) {
          e.preventDefault();
        }
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          applyTransform(value);
        }
        setPulling(true);
        setOffset(value);
      }
    };

    const onTouchEnd = () => {
      if (!startRef.current) return;
      const finalOffset = offsetRef.current;
      startRef.current = null;
      if (cancelledRef.current) {
        cancelledRef.current = false;
        reset(true);
        return;
      }
      if (finalOffset < THRESHOLD) {
        reset(true);
        return;
      }
      // loading state
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        applyTransform(SETTLE_OFFSET);
      }
      setOffset(SETTLE_OFFSET);
      setLoading(true);
      setPulling(false);
      const shellEl = shell();
      if (shellEl) shellEl.style.pointerEvents = "none";

      const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const finishReload = async () => {
        // minimum display
        await new Promise((r) => window.setTimeout(r, MIN_LOADING_MS));
        if (!navigator.onLine) {
          setLoading(false);
          reset(true);
                     /* connection banner covers offline state */
          return;
        }
        try {
          sessionStorage.setItem(PTR_FLAG, String(Date.now()));
        } catch {}
        // apply waiting update if any
        const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
        const waiting = reg?.waiting;
        if (waiting) {
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(() => resolve(), 5000);
            const onChange = () => {
              window.clearTimeout(timeout);
              navigator.serviceWorker.removeEventListener("controllerchange", onChange);
              resolve();
            };
            navigator.serviceWorker.addEventListener("controllerchange", onChange, { once: true });
            waiting.postMessage({ type: "SKIP_WAITING" });
          });
        }
        window.location.reload();
      };

      if (prefersReduced) {
        // simple fade handled by opacity only; still reload
        void finishReload();
      } else {
        void finishReload();
      }
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", () => {
      startRef.current = null;
      reset(true);
    }, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, [loading, reloading, settling]);

  if (typeof window === "undefined") return null;
  if (!isInstalledApp()) return null;

  const progress = Math.min(1, offset / THRESHOLD);
  const logoOpacity = loading ? undefined : 0.6 + 0.4 * progress;
  const logoScale = 0.6 + 0.4 * progress;

  return (
    <>
      {/* logo revealed above content */}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          top: "calc(env(safe-area-inset-top) + 12px)",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 200,
          pointerEvents: "none",
          opacity: loading ? 1 : offset > 0 ? logoOpacity : 0,
          transition: pulling ? "none" : "opacity 200ms ease-out",
        }}
      >
        <div
          style={{
            width: 36,
            height: 36,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: loading ? undefined : `scale(${logoScale})`,
            transition: pulling ? "none" : "transform 200ms ease-out",
            animation: loading ? "ptr-shine 1.2s ease-in-out infinite" : undefined,
          }}
        >
          <Logo size={36} variant="normal" alt="" />
        </div>
      </div>
      <style>{`
        @keyframes ptr-shine {
          0%, 100% { opacity: 0.35; }
          50% { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          @keyframes ptr-shine { 0%, 100% { opacity: 1; } }
        }
      `}</style>
    </>
  );
}

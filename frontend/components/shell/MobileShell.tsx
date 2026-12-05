"use client";

import { ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { TouchEvent as ReactTouchEvent } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { getInitials } from "@square/shared";
import { useBack } from "@/lib/navigation";
import { CommunityStrip } from "./CommunityStrip";
import { MobileUserBar } from "./MobileUserBar";
import {
  STRIP_ANIMATION_MS,
  STRIP_EXPAND_GESTURE,
  STRIP_WIDTH_FULL,
  isRoomRoute,
  stripWidthForViewport,
} from "./mobileShell";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

type RoomShellValue = {
  openStrip: () => void;
  back: () => void;
  unreadCount: number;
  switcherInitials: string;
  switcherLabel: string;
};

export const RoomShellContext = createContext<RoomShellValue | null>(null);

export function useRoomShell(): RoomShellValue | null {
  return useContext(RoomShellContext);
}

import { PageTransition } from "./PageTransition";

export function MobileShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const back = useBack();
  const isRoom = isRoomRoute(pathname);
  const hasComposer = /^\/dm\/[^/]+(?:\/|$)/.test(pathname) || /^\/c\/[^/]+\/[^/]+(?:\/|$)/.test(pathname);
  const showUserBar = !hasComposer;
  const isMobileDashboard = pathname === "/home" || pathname === "/dm" || pathname === "/messages" || pathname === "/inbox";

  const [open, setOpen] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [stripW, setStripW] = useState(STRIP_WIDTH_FULL);

  useEffect(() => {
    const check = () => setStripW(stripWidthForViewport(window.innerWidth));
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const stripRef = useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const gesture = useRef<{ startX: number; startY: number; horizontal: boolean; active: boolean } | null>(null);

  const { data: myCommunities } = useQuery({
    queryKey: ["my-communities"],
    queryFn: () => api.myCommunities(),
    staleTime: 30_000,
  });
  const { data: unread } = useQuery({
    queryKey: ["unread"],
    queryFn: () => api.unreadCount(),
    staleTime: 5_000,
    refetchInterval: (query) => query.state.error !== null ? false : 15_000,
  });

  const offset = open ? stripW : dragOffset;
  const curved = !isRoom || offset > 0;
  const unreadCount = unread?.unread || 0;

  const close = useCallback(() => {
    setOpen(false);
    setDragOffset(0);
    setDragging(false);
    const target = restoreFocusRef.current;
    restoreFocusRef.current = null;
    if (target && document.contains(target)) target.focus();
  }, []);

  const openStrip = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      restoreFocusRef.current = active;
      active.blur();
    }
    setOpen(true);
    setDragOffset(0);
  }, []);

  // Close on route change.
  useEffect(() => {
    setOpen(false);
    setDragOffset(0);
    setDragging(false);
    restoreFocusRef.current = null;
  }, [pathname]);

  // Escape + focus trap while the strip is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const root = stripRef.current;
      if (!root) return;
      const focusables = root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    // Move focus into the strip.
    const first = stripRef.current?.querySelector<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    first?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  const onTouchStart = (event: ReactTouchEvent) => {
    if (!isRoom || !STRIP_EXPAND_GESTURE || open) return;
    const target = event.target as HTMLElement;
    if (target.closest("[data-no-drag]")) return;
    const touch = event.touches[0];
    if (!touch || touch.clientX > 24) return;
    gesture.current = { startX: touch.clientX, startY: touch.clientY, horizontal: false, active: true };
  };

  const onTouchMove = (event: ReactTouchEvent) => {
    const g = gesture.current;
    if (!g?.active) return;
    const touch = event.touches[0];
    if (!touch) return;
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;
    if (!g.horizontal) {
      if (Math.abs(dx) < Math.abs(dy) || dx <= 0) {
        g.active = false;
        return;
      }
      g.horizontal = true;
      setDragging(true);
    }
    setDragOffset(clamp(dx, 0, stripW));
  };

  const onTouchEnd = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g?.horizontal) {
      setDragging(false);
      setDragOffset(0);
      return;
    }
    if (dragOffset > stripW / 2) openStrip();
    else close();
    setDragging(false);
    setDragOffset(0);
  };

  const transition = dragging ? "none" : `transform ${STRIP_ANIMATION_MS}ms ease-out, border-radius ${STRIP_ANIMATION_MS}ms ease-out`;

  // Current room's community icon (Square mark for DMs).
  const communitySlug = pathname.startsWith("/c/") ? pathname.split("/")[2] : undefined;
  const current = (myCommunities || []).find((c) => c.slug === communitySlug);
  const switcherInitials = current ? current.avatar || getInitials(current.name) : "S";
  const switcherLabel = current ? current.name : "Square";

  return (
    <div
      className="mobile-shell"
      data-room={isRoom ? "true" : "false"}
      data-open={open ? "true" : "false"}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <div
        ref={stripRef}
        className="mobile-strip"
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-label={open ? "Communities" : undefined}
        style={
          isRoom
            ? { transform: `translateX(${-stripW + offset}px)`, transition, zIndex: 30 }
            : undefined
        }
        onClickCapture={(event) => {
          if (open && (event.target as HTMLElement).closest("a[href]")) close();
        }}
      >
        <CommunityStrip variant="mobile" />
      </div>

      {isRoom && offset > 0 && (
        <div
          className="mobile-strip-scrim"
          style={{ left: stripW, opacity: Math.min(0.2, (offset / stripW) * 0.2), transition: dragging ? "none" : `opacity ${STRIP_ANIMATION_MS}ms ease-out` }}
          onClick={close}
          aria-hidden="true"
        />
      )}

      <div
        className="mobile-sheet"
        data-testid="mobile-sheet"
        data-mobile-user-bar={showUserBar ? "true" : undefined}
        style={
          isRoom
            ? {
                transform: `translateX(${offset}px)`,
                transition,
                borderTopLeftRadius: curved ? 24 : 0,
                borderLeftWidth: offset === 0 ? 0 : undefined,
                zIndex: 20,
              }
            : undefined
        }
      >
        <RoomShellContext.Provider value={{ openStrip, back, unreadCount, switcherInitials, switcherLabel }}>
          <div
            className="mobile-sheet-content min-h-0 flex-1 overflow-y-auto"
            data-mobile-dashboard={isMobileDashboard ? "true" : undefined}
            data-testid="mobile-content-scroll"
          >
            <PageTransition className={isMobileDashboard ? "h-full min-h-0 flex-1" : undefined}>{children}</PageTransition>
          </div>
          {showUserBar && <MobileUserBar includeInstall={pathname === "/home"} />}
        </RoomShellContext.Provider>
      </div>
    </div>
  );
}
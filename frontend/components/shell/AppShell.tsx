"use client";

import { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CommunityStrip } from "./CommunityStrip";
import { PageTransition } from "./PageTransition";
import { MobileShell } from "./MobileShell";
import { AppSidebar } from "./AppSidebar";
import { ClusterAccessProvider } from "@/lib/cluster-access";
import { MessagesPanel } from "@/features/dm/MessagesPanel";
import { MobileHub } from "@/features/dm/MobileHub";
import { MobileHomeHub } from "@/features/home/MobileHomeHub";
import { api } from "@/lib/api";
import { ConnectionBanner } from "./ConnectionBanner";
import { ToastHost } from "@/components/ui/ToastHost";
import { markNavigation } from "@/lib/navigation";
import { useEffect, useRef, useState } from "react";

export function AppShell({ children, rightRail }: { children: ReactNode; rightRail?: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const isRoomScreen = /^\/dm\/[^/]+/.test(pathname) || /^\/c\/[^/]+\/[^/]+/.test(pathname) || /^\/explore\/[^/]+\/[^/]+/.test(pathname);
  const isPreviewRoute = /^\/explore\/[^/]+/.test(pathname);
  const isHub = pathname === "/home" || pathname === "/dm" || pathname === "/messages" || pathname === "/inbox";
  const isProfileView = /^\/u\/[^/]+$/.test(pathname);
  const showMessagesPanel = pathname === "/home" || pathname === "/messages" || pathname.startsWith("/dm") || isProfileView;
  const [isMobile, setIsMobile] = useState(false);
  const [toast, setToast] = useState("");
  const [profileBanner, setProfileBanner] = useState("");
  const presenceClientId = useRef<string | null>(null);
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let clientId = window.crypto.randomUUID();
    try {
      const saved = window.sessionStorage.getItem("square:presence-client-id");
      if (saved) clientId = saved;
      else window.sessionStorage.setItem("square:presence-client-id", clientId);
    } catch {}
    presenceClientId.current = clientId;
    const heartbeat = (active: boolean) => {
      const id = presenceClientId.current;
      if (!id) return;
      void api.heartbeatPresence(active, id).catch((error: unknown) => {
        console.warn("Presence heartbeat failed", error);
      });
    };
    const syncPresence = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
      const active = document.visibilityState === "visible";
      heartbeat(active);
      if (active) timer = setInterval(() => heartbeat(true), 35_000);
    };
    syncPresence();
    document.addEventListener("visibilitychange", syncPresence);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", syncPresence);
      heartbeat(false);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (pathname === "/home" && params.get("toast") === "account-exists") {
      setToast("You already have an account. We signed you in.");
      router.replace("/home");
      const timer = window.setTimeout(() => setToast(""), 4000);
      return () => window.clearTimeout(timer);
    }
    if (pathname === "/settings/profile" && params.get("banner") === "profile-incomplete") {
      setProfileBanner("Your profile is missing required information. Please complete it here.");
      router.replace("/settings/profile");
    }
  }, [pathname, router]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (pathname.startsWith("/search")) {
          document.querySelector<HTMLInputElement>('[role="searchbox"]')?.focus();
        } else {
          router.push("/search?focus=1");
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pathname, router]);

  // Track in-app navigation for the shared back mechanism.
  useEffect(() => {
    markNavigation();
  }, [pathname]);

  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const isBackNavigation = useRef(false);
  const lastPathnameRef = useRef(pathname);

  useEffect(() => {
    const handlePopState = () => {
      isBackNavigation.current = true;
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (pathname !== lastPathnameRef.current) {
      if (!isBackNavigation.current) {
        const mainContent = document.querySelector(".main-content");
        if (mainContent) {
          const position = (mainContent as HTMLElement).scrollTop;
          scrollPositionsRef.current.set(lastPathnameRef.current, position);
          try {
            window.sessionStorage.setItem(`square:scroll:${lastPathnameRef.current}`, String(position));
          } catch {
            /* Storage can be blocked. */
          }
        }
        setTimeout(() => {
          const newMainContent = document.querySelector(".main-content");
          if (newMainContent) {
            (newMainContent as HTMLElement).scrollTop = 0;
          }
        }, 0);
      } else {
        let savedPosition = scrollPositionsRef.current.get(pathname);
        if (savedPosition === undefined) {
          try {
            const stored = window.sessionStorage.getItem(`square:scroll:${pathname}`);
            if (stored !== null) savedPosition = Number(stored);
          } catch {
            /* Storage can be blocked. */
          }
        }
        if (savedPosition !== undefined) {
          setTimeout(() => {
            const mainContent = document.querySelector(".main-content");
            if (mainContent) {
              (mainContent as HTMLElement).scrollTop = savedPosition;
            }
          }, 0);
        }
        isBackNavigation.current = false;
      }
      lastPathnameRef.current = pathname;
    }
  }, [pathname]);

  return (
    <ClusterAccessProvider value={isPreviewRoute ? "preview" : "member"}>
    <div className="bg-bg text-text" suppressHydrationWarning>
      <ConnectionBanner />
      <ToastHost />
      {toast && <div role="status" aria-live="polite" className="fixed left-1/2 top-4 z-toast -translate-x-1/2 rounded-lg border border-lime/40 bg-surface px-4 py-3 text-sm shadow-xl">{toast}</div>}
      {profileBanner && <div role="status" aria-live="polite" className="fixed left-1/2 top-4 z-toast -translate-x-1/2 rounded-lg border border-lime/40 bg-surface px-4 py-3 text-sm shadow-xl">{profileBanner}</div>}
      {!isMobile ? (
        <div className={`shell-grid ${rightRail ? "with-right-rail" : ""}`}>
          <div className="strip-fixed">
            <CommunityStrip />
          </div>
          <div className="left-panel-fixed">
            {showMessagesPanel ? <MessagesPanel /> : <AppSidebar />}
          </div>
          <main className="main-area min-w-0 min-h-0">
            <PageTransition className={isRoomScreen ? "flex min-h-0 flex-1 flex-col" : undefined}>{children}</PageTransition>
          </main>
          {rightRail ? <aside className="right-rail h-[100dvh] overflow-y-auto border-l bg-bg-2 p-4">{rightRail}</aside> : null}
        </div>
      ) : (
        <MobileShell>
          {pathname === "/home" ? <MobileHomeHub /> : isHub ? <MobileHub /> : children}
        </MobileShell>
      )}
    </div>
    </ClusterAccessProvider>
  );
}

"use client";

import type { ConnectionState } from "@/lib/connection-state";
import { useEffect, useRef, useState } from "react";
import { Wifi, WifiOff, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getConnectionState,
  isConnectionDown,
  setConnectionState,
  subscribeConnectionState,
} from "@/lib/connection-state";

const HEALTHZ_TIMEOUT_MS = 4000;
const DEBOUNCE_MS = 1000;
const BACK_ONLINE_MS = 2000;
const BACKOFF = [2000, 4000, 8000, 15000];

async function pingHealthz(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HEALTHZ_TIMEOUT_MS);
    const res = await fetch("/healthz", { cache: "no-store", signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export function ConnectionBanner() {
  const qc = useQueryClient();
  const [state, setState] = useState<ConnectionState>(() => getConnectionState());
  const [visible, setVisible] = useState(false);

  const deviceOnlineRef = useRef<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const apiFailingRef = useRef<boolean>(false);
  const serverReachableRef = useRef<boolean | null>(null);
  const desiredRef = useRef<ConnectionState>("online");
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backOnlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffIndexRef = useRef(0);
  const backoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const healthzInFlightRef = useRef(false);

  useEffect(() => {
    const unsub = subscribeConnectionState(() => setState(getConnectionState()));
    return unsub;
  }, []);

  // Listen to device online/offline
  useEffect(() => {
    const onOnline = () => {
      deviceOnlineRef.current = true;
      runHealthz();
    };
    const onOffline = () => {
      deviceOnlineRef.current = false;
      runHealthz();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen to API failure/success events
  useEffect(() => {
    const onFailure = () => {
      apiFailingRef.current = true;
      runHealthz();
    };
    const onSuccess = () => {
      apiFailingRef.current = false;
      runHealthz();
    };
    window.addEventListener("square:api-failure", onFailure);
    window.addEventListener("square:api-success", onSuccess);
    return () => {
      window.removeEventListener("square:api-failure", onFailure);
      window.removeEventListener("square:api-success", onSuccess);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyDesired(next: ConnectionState) {
    if (desiredRef.current === next) return;
    desiredRef.current = next;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      const prev = getConnectionState();
      if (next === "online" && (prev === "offline" || prev === "reconnecting")) {
        setConnectionState("back-online");
        setVisible(true);
        if (backOnlineTimerRef.current) clearTimeout(backOnlineTimerRef.current);
        backOnlineTimerRef.current = setTimeout(() => {
          setConnectionState("online");
          setVisible(false);
          // quiet background refresh
          void qc.invalidateQueries();
        }, BACK_ONLINE_MS);
      } else if (next === "online") {
        setConnectionState("online");
        setVisible(false);
      } else {
        setConnectionState(next);
        setVisible(true);
      }
    }, DEBOUNCE_MS);
  }

  async function runHealthz() {
    if (healthzInFlightRef.current) return;
    healthzInFlightRef.current = true;
    const ok = await pingHealthz();
    healthzInFlightRef.current = false;
    serverReachableRef.current = ok;
    if (ok) apiFailingRef.current = false;

    if (!deviceOnlineRef.current) {
      // offline candidate; confirm
      if (!ok) applyDesired("offline");
      else applyDesired("online");
    } else if (apiFailingRef.current || !ok) {
      applyDesired("reconnecting");
    } else {
      applyDesired("online");
    }

    // backoff while disconnected
    const down = !deviceOnlineRef.current || apiFailingRef.current || !ok;
    if (down) {
      if (backoffTimerRef.current) clearTimeout(backoffTimerRef.current);
      const delay = BACKOFF[Math.min(backoffIndexRef.current, BACKOFF.length - 1)];
      backoffIndexRef.current = Math.min(backoffIndexRef.current + 1, BACKOFF.length - 1);
      backoffTimerRef.current = setTimeout(() => {
        void runHealthz();
      }, delay);
    } else {
      backoffIndexRef.current = 0;
      if (backoffTimerRef.current) {
        clearTimeout(backoffTimerRef.current);
        backoffTimerRef.current = null;
      }
    }
  }

  // initial
  useEffect(() => {
    void runHealthz();
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (backOnlineTimerRef.current) clearTimeout(backOnlineTimerRef.current);
      if (backoffTimerRef.current) clearTimeout(backoffTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setConnectionState(state);
  }, [state]);

  if (!visible && state === "online") return null;

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const heightStyle = reducedMotion
    ? { transition: "opacity 180ms ease" }
    : { transition: "height 180ms ease, opacity 180ms ease" };

  let content: React.ReactNode = null;
  let bg = "#18211c";
  let color = "#FFB02E";
  if (state === "offline") {
    bg = "#18211c";
    color = "#FFB02E";
    content = (
      <>
        <WifiOff className="h-4 w-4 shrink-0" style={{ color }} aria-hidden="true" />
        <span>No internet connection. Turn on Wi-Fi or mobile data.</span>
      </>
    );
  } else if (state === "reconnecting") {
    bg = "#18211c";
    color = "#38c0ff";
    content = (
      <>
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color }} aria-hidden="true" />
        <span>Reconnecting… this can take a few seconds</span>
      </>
    );
  } else if (state === "back-online") {
    bg = "#18211c";
    color = "#7BE05A";
    content = (
      <>
        <Wifi className="h-4 w-4 shrink-0" style={{ color }} aria-hidden="true" />
        <span>Back online</span>
      </>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full border-b border-[#222c27]"
      style={{
        backgroundColor: bg,
        color,
        height: visible ? 36 : 0,
        opacity: visible ? 1 : 0,
        overflow: "hidden",
        ...heightStyle,
      }}
    >
      <div className="flex h-9 items-center justify-center gap-2 px-3 text-xs font-medium">
        {content}
      </div>
    </div>
  );
}

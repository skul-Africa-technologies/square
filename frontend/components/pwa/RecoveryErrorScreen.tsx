"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, WifiOff, ChevronDown, Copy } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { reportClientError } from "@/lib/client-error-reporting";
import { attemptAutomaticRecovery, clearAppShellData, isRecoverableClientError } from "@/lib/pwa-recovery";
import { clearPersistedQueryCache } from "@/lib/query/persistence";
import { GlassSurface } from "@/components/ui/GlassSurface";

type Props = {
  error: Error & { digest?: string };
  reset?: () => void;
};

const RELOAD_GUARD_KEY = "square:chunk-reload-at";

function isChunkError(error: Error): boolean {
  const msg = error?.message || "";
  const name = (error as { name?: string })?.name || "";
  return /ChunkLoadError|Loading (?:CSS )?chunk .+ failed|CSS_CHUNK_LOAD_FAILED|Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg + " " + name);
}

function isOffline(): boolean {
  if (typeof navigator === "undefined") return false;
  return !navigator.onLine;
}

function genRef(error: Error & { digest?: string }): string {
  if (error?.digest) return error.digest;
  return `err_${Date.now().toString(36)}`;
}

export function RecoveryErrorScreen({ error, reset }: Props) {
  const router = useRouter();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetFailed, setResetFailed] = useState(false);
  const [resetPopover, setResetPopover] = useState(false);
  const [copied, setCopied] = useState(false);
  const reloadedRef = useRef(false);
  const ref = genRef(error);

  const chunk = isChunkError(error);
  const offline = isOffline();

  useEffect(() => {
    reportClientError(error);

    // Chunk load: auto reload once with guard
    if (chunk && !reloadedRef.current) {
      reloadedRef.current = true;
      try {
        const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
        const now = Date.now();
        if (!last || now - last > 10_000) {
          sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
          window.location.reload();
          return;
        }
      } catch {
        window.location.reload();
        return;
      }
    }

    if (isRecoverableClientError(error)) {
      void attemptAutomaticRecovery(error).catch((recoveryError: unknown) => {
        reportClientError(recoveryError);
      });
    }
  }, [error, chunk]);

  const handleReload = () => {
    const now = Date.now();
    // if reset throws/repeats within 2s, full reload
    try {
      reset?.();
    } catch {
      window.location.reload();
      return;
    }
    const timer = setTimeout(() => {
      // if still here after 2s? Actually spec: if error repeats within 2s do full reload.
    }, 2000);
    // Track repeat: store timestamp
    try {
      const last = Number(sessionStorage.getItem("square:last-reset-at") || 0);
      if (last && now - last < 2000) {
        window.location.reload();
        return;
      }
      sessionStorage.setItem("square:last-reset-at", String(now));
    } catch {}
    clearTimeout(timer);
  };

  const handleResetApp = async () => {
    setResetting(true);
    setResetFailed(false);
    try {
      await clearPersistedQueryCache();
      await clearAppShellData();
      // clear SW caches (already in clearAppShellData) + localStorage cache keys
      try {
        const keys = Object.keys(localStorage);
        for (const k of keys) {
          if (k.startsWith("square:") && !k.startsWith("square:auth")) {
            // keep auth; remove cache keys
            if (k.includes("cache") || k.includes("persist")) localStorage.removeItem(k);
          }
        }
      } catch {}
      window.location.reload();
    } catch (e) {
      setResetFailed(true);
      setResetting(false);
      reportClientError(e);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ref);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const heading = offline ? "You're offline" : "Something went wrong";
  const subline = offline
    ? "Reconnect to continue."
    : "We hit a problem loading this page. Your data is safe.";

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-6 py-10">
      <div className="w-full max-w-[360px] text-center">
        <div className="mb-4 flex justify-center">
          <Logo size={40} variant="normal" alt="" />
        </div>
        <h1
          className="font-heading text-[22px] font-semibold text-[#F5F7F2]"
          style={reducedMotion ? {} : { animation: "squarePulse 3s ease-in-out infinite" }}
        >
          {heading}
        </h1>
        <p className="mt-2 text-[14px] text-[#7f8c85]">{subline}</p>

        {resetFailed && (
          <p role="alert" className="mt-3 text-sm text-[#FF5C6C]">
            Square could not be reset. Please try Reload.
          </p>
        )}

        <button
          type="button"
          onClick={handleReload}
          className="mt-6 h-11 w-full rounded-[10px] bg-[#38c0ff] text-[14px] font-semibold text-[#0B0D0B] hover:bg-[#2ab0ef]"
        >
          Reload
        </button>
        <button
          type="button"
          onClick={() => router.push("/home")}
          className="mt-2 h-11 w-full rounded-[10px] border border-[#222c27] bg-[#18211c] text-[14px] font-medium text-[#F5F7F2] hover:bg-[#121a16]"
        >
          Go to Home
        </button>

        <button
          type="button"
          onClick={() => setResetPopover(true)}
          className="mt-4 text-[13px] text-[#7f8c85] underline-offset-2 hover:underline"
          style={{ color: "#7f8c85" }}
        >
          Reset app
        </button>

        <div className="mt-4">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="flex w-full items-center justify-center gap-1 text-[12px] text-[#7f8c85]"
            aria-expanded={detailsOpen}
          >
            <ChevronDown className={`h-3 w-3 transition-transform ${detailsOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            Details
          </button>
          {detailsOpen && (
            <div className="mt-2 flex items-center justify-center gap-2 text-[12px] text-[#7f8c85]">
              <span className="font-mono">{ref}</span>
              <button type="button" onClick={handleCopy} className="text-[#38c0ff] hover:underline">
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          )}
        </div>
      </div>

      {resetPopover && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-black/40 p-4">
          <GlassSurface className="w-full max-w-[360px] rounded-2xl border border-[rgba(255,255,255,0.08)] p-5">
            <p className="text-[13px] text-[#F5F7F2]">
              This clears saved data on this device and reloads Square. You will stay signed in. Unsent drafts will be lost.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetPopover(false)}
                className="rounded-lg border border-[#222c27] bg-[#18211c] px-3 py-2 text-[13px] text-[#F5F7F2]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetApp}
                disabled={resetting}
                className="rounded-lg bg-[#38c0ff] px-3 py-2 text-[13px] font-semibold text-[#0B0D0B] disabled:opacity-60"
              >
                {resetting ? "Resetting…" : "Reset"}
              </button>
            </div>
          </GlassSurface>
        </div>
      )}
    </div>
  );
}
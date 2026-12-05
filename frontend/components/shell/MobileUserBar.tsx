"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { RobotAvatar } from "@/components/ui/redesign";
import { Username } from "@/components/ui/Username";
import { InstallButton } from "@/components/pwa/InstallProvider";

export function MobileUserBar({ includeInstall = false }: { includeInstall?: boolean }) {
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api.me(), staleTime: 30_000 });
  const [open, setOpen] = useState(false);

  return (
    <div
      data-testid="mobile-user-bar"
      className="mobile-user-bar relative z-40 flex-shrink-0 px-4 pt-2"
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}
    >
      {open && (
        <div role="menu" className="mb-2 rounded-xl border bg-surface p-1 shadow-xl">
          <Link href={`/u/${me?.username || "amaka-eze"}`} prefetch={false} role="menuitem" className="block rounded-lg px-3 py-2 text-sm hover:bg-surface-hi">Profile</Link>
          {includeInstall && <InstallButton variant="menu" onActivate={() => setOpen(false)} />}
          <Link href="/settings" prefetch={false} role="menuitem" className="block rounded-lg px-3 py-2 text-sm hover:bg-surface-hi">Settings</Link>
        </div>
      )}
      <div className="flex items-center gap-2 rounded-full border bg-bg/95 p-1.5 pl-2 shadow-lg backdrop-blur">
        <span className="relative flex-shrink-0">
          {me ? <RobotAvatar id={me.id} avatar={me.avatar} size={32} online /> : <span className="block h-8 w-8 rounded-[12px] bg-surface" />}
        </span>
        <button
          type="button"
          onClick={() => setOpen(value => !value)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-1 text-left"
        >
          <span className="min-w-0 truncate text-sm">{me ? <Username user={me} size={14} /> : "…"}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={`shrink-0 text-muted transition${open ? " rotate-180" : ""}`} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <button type="button" disabled aria-label="Notifications coming soon" title="Coming soon" className="flex h-8 w-8 items-center justify-center rounded-full text-muted/60">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" /><path d="M10 19a2 2 0 0 0 4 0" /></svg>
        </button>
      </div>
    </div>
  );
}

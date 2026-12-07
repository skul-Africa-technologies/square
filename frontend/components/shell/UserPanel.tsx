"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PresenceDot } from "./PresenceDot";
import clsx from "clsx";
import { clearSession } from "@/lib/session";
import { useRouter } from "next/navigation";
import { RobotAvatar } from "@/components/ui/redesign";
import { Username } from "@/components/ui/Username";
import { InstallButton } from "@/components/pwa/InstallProvider";
import { showErrorToast, friendlyErrorMessage } from "@/lib/errors";
import type { UserSettings } from "@square/shared";
import { Menu } from "@/components/ui/dropdown";

export function UserPanel({ onOpenProfile, className }: { onOpenProfile?: () => void; className?: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { data: me, isError, error, refetch } = useQuery({ queryKey: ["me"], queryFn: () => api.me(), staleTime: 30_000, retry: 1 });
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: () => api.getSettings(), staleTime: 30_000 });
  const [open, setOpen] = useState(false);

  // The session/me query must resolve to a user or a redirect to /login. Only
  // an unauthenticated response redirects; transient failures show Retry.
  useEffect(() => {
    const code = error && typeof error === "object" && "code" in error ? (error as { code?: string }).code : undefined;
    if (isError && code === "unauthenticated") router.replace("/login");
  }, [isError, error, router]);

  const appearOffline = !(settings?.showOnline ?? true);
  const status = appearOffline ? "offline" : "online";
  const updatePresence = useMutation({
    mutationFn: (showOnline: boolean) => api.updateSettings({ showOnline }),
    onMutate: async (showOnline) => {
      await qc.cancelQueries({ queryKey: ["settings"] });
      const previous = qc.getQueryData<UserSettings>(["settings"]);
      if (previous) qc.setQueryData<UserSettings>(["settings"], { ...previous, showOnline });
      return { previous };
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["settings"] }),
        qc.invalidateQueries({ queryKey: ["presence"] }),
      ]);
    },
    onError: (reason, _showOnline, context) => {
      if (context?.previous) qc.setQueryData(["settings"], context.previous);
      showErrorToast(friendlyErrorMessage(reason));
    },
  });
  function choose(mode: "online" | "offline") {
    setOpen(false);
    updatePresence.mutate(mode === "online");
  }

  return (
    <div className={clsx("relative border-t bg-bg-2 p-2", className)}>
      <div className="flex items-center gap-1">
        {isError ? (
          <button type="button" onClick={() => refetch()} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-2 text-left hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]">
            <span className="block h-8 w-8 rounded-[12px] bg-surface" />
            <span className="truncate text-sm text-red-400">Retry</span>
          </button>
        ) : (
          <Link href="/profile" prefetch={false} aria-label="My profile" title="My profile" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-2 text-left hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]">
            <span className="relative">
              {me ? <RobotAvatar id={me.id} avatar={me.avatar} size={32} online={status === "online"} /> : <span className="block h-8 w-8 rounded-[12px] bg-surface" />}
            </span>
            <span className="min-w-0">
              <span className="block min-w-0 truncate text-sm">{me ? <Username user={me} size={14} /> : "…"}</span>
            </span>
          </Link>
        )}
        <Menu
          ariaLabel="Account and presence menu"
          open={open}
          onOpenChange={setOpen}
          placement="top"
          align="end"
          minWidth={220}
          trigger={(triggerProps) => (
            <button
              ref={triggerProps.ref}
              type="button"
              onClick={triggerProps.onClick}
              onKeyDown={triggerProps.onKeyDown}
              title="Presence"
              aria-label="Presence"
              aria-haspopup={triggerProps.hasPopup}
              aria-expanded={triggerProps.open}
              aria-controls={triggerProps.open ? triggerProps.controls : undefined}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
            >
              <PresenceDot status={status} />
            </button>
          )}
        >
          {(closeMenu) => (
            <>
              <div className="px-2 py-1.5 text-[11px] uppercase tracking-wide text-muted">Presence</div>
              <button type="button" role="menuitemradio" aria-checked={!appearOffline} disabled={updatePresence.isPending} onClick={() => { closeMenu(); choose("online"); }} className={clsx("flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-sm disabled:cursor-not-allowed disabled:opacity-60 md:min-h-10", !appearOffline ? "bg-surface-hi" : "hover:bg-surface-hi")}>
                <PresenceDot status="online" /> Online
              </button>
              <button type="button" role="menuitemradio" aria-checked={appearOffline} disabled={updatePresence.isPending} onClick={() => { closeMenu(); choose("offline"); }} className={clsx("flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-sm disabled:cursor-not-allowed disabled:opacity-60 md:min-h-10", appearOffline ? "bg-surface-hi" : "hover:bg-surface-hi")}>
                <PresenceDot status="offline" /> Appear offline
              </button>
              <div role="separator" className="my-1 border-t border-border" />
              <InstallButton variant="menu" onActivate={() => closeMenu()} />
              <Link href="/settings" prefetch={false} role="menuitem" onClick={() => closeMenu()} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-sm hover:bg-surface-hi md:min-h-10">Settings</Link>
              {onOpenProfile && <button type="button" role="menuitem" onClick={() => { closeMenu(); onOpenProfile(); }} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-sm hover:bg-surface-hi md:min-h-10">Profile</button>}
              <button type="button" role="menuitem" onClick={async () => { closeMenu(); await clearSession(); router.replace("/login"); }} className="flex min-h-11 w-full items-center rounded-lg px-2 text-sm hover:bg-surface-hi md:min-h-10">Log out</button>
            </>
          )}
        </Menu>
        <Link href="/settings" prefetch={false} title="Settings" aria-label="Settings" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a7.6 7.6 0 0 0 .1-1 7.6 7.6 0 0 0-.1-1l2-1.6-2-3.4-2.4 1a7.7 7.7 0 0 0-1.7-1L15 4h-4l-.3 2.6a7.7 7.7 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 13a7.6 7.6 0 0 0-.1 1 7.6 7.6 0 0 0 .1 1l-2 1.6 2 3.4 2.4-1a7.7 7.7 0 0 0 1.7 1L11 20h4l.3-2.6a7.7 7.7 0 0 0 1.7-1l2.4 1 2-3.4Z" /></svg>
        </Link>
      </div>
    </div>
  );
}

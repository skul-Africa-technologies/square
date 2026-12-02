"use client";

import { ReactNode } from "react";
import { HexBadge } from "@/components/ui/redesign";
import { useRoomShell } from "./MobileShell";

export function RoomHeader({
  avatar,
  title,
  subtitle,
  actions,
}: {
  avatar: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  actions?: ReactNode;
}) {
  const shell = useRoomShell();
  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b bg-bg-2 px-2">
      {shell && (
        <button
          type="button"
          data-no-drag
          onClick={shell.openStrip}
          aria-label={`Open communities${shell.unreadCount ? `, ${shell.unreadCount} unread` : ""}`}
          className="relative flex h-8 w-8 items-center justify-center rounded-full"
        >
          <HexBadge label={shell.switcherLabel} initials={shell.switcherInitials} unread={0} size={30} />
          {shell.unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg-2 bg-blue-strong" aria-hidden="true" />
          )}
        </button>
      )}
      {shell && (
        <button
          type="button"
          data-no-drag
          onClick={shell.back}
          aria-label="Back"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
        </button>
      )}
      {avatar}
      <div className="min-w-0 flex-1">
        <div className="truncate font-heading font-semibold leading-tight">{title}</div>
        <div className="truncate text-xs leading-tight text-muted">{subtitle}</div>
      </div>
      {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
    </header>
  );
}
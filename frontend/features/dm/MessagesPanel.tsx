"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { DM_FIRST_PAGE, toDisplayUsername } from "@square/shared";
import { prefetchIfNeeded } from "@/lib/query/prefetch";
import { relativeTime, useNow } from "@/lib/time";
import { UserPanel } from "@/components/shell/UserPanel";
import { CountBadge, RobotAvatar } from "@/components/ui/redesign";
import { BadgeCorner } from "@/components/ui/badge";
import { Username } from "@/components/ui/Username";
import { QueryError } from "@/components/ui/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import clsx from "clsx";
import { usePresence } from "@/lib/usePresence";
import { Menu } from "@/components/ui/dropdown";

export function MessagesPanel() {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const now = useNow();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api.listConversations(),
    refetchInterval: (query) => query.state.error !== null ? false : 20_000,
  });
  const items = data || [];
  const presence = usePresence(items.map((conversation) => conversation.participant.id));
  const selectedId = pathname.startsWith("/dm/") ? pathname.split("/")[2] : undefined;

  async function markRead(id: string) {
    setMenuFor(null);
    await api.markRead(id); // PROPOSED
    await qc.invalidateQueries({ queryKey: ["conversations"] });
    await qc.invalidateQueries({ queryKey: ["unread"] });
  }
  async function mute(id: string, muted: boolean) {
    setMenuFor(null);
    await api.setConversationMuted(id, muted); // PROPOSED
    await qc.invalidateQueries({ queryKey: ["conversations"] });
  }
  async function close(id: string) {
    setMenuFor(null);
    await api.hideConversation(id); // PROPOSED
    await qc.invalidateQueries({ queryKey: ["conversations"] });
    await qc.invalidateQueries({ queryKey: ["unread"] });
  }

  return (
    <aside className="flex h-full min-h-0 flex-col border-r bg-bg-2">
      <div className="space-y-3 p-3">
        <button type="button" onClick={() => router.push("/search?focus=1")} className="flex w-full items-center gap-2 rounded-lg border bg-bg px-2.5 py-2 text-left text-sm text-muted hover:border-lime/60 hover:text-text" aria-label="Search or start a chat">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <span className="flex-1 truncate">Search or start a chat</span>
          <kbd className="hidden rounded border px-1.5 py-0.5 text-[10px] text-muted xl:block">Ctrl K</kbd>
        </button>
        <nav className="space-y-0.5" aria-label="Home">
          <Link href="/home" prefetch={false} className={clsx("flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm", pathname === "/home" ? "bg-surface text-text" : "text-muted hover:bg-surface hover:text-text")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
            Discover
          </Link>
          <Link href="/explore" prefetch={false} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-muted hover:bg-surface hover:text-text">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m15 9-2 6-6 2 2-6 6-2Z" /></svg>
            Explore
          </Link>
        </nav>
      </div>

      <div className="flex items-center justify-between px-4 pb-1 pt-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted">Direct Messages</h2>
        <button type="button" onClick={() => router.push("/search?focus=1")} aria-label="New message" className="flex h-6 w-6 items-center justify-center rounded-md text-[#38c0ff] hover:bg-surface hover:text-[#5ccbff]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
        {isLoading && <div className="space-y-2 px-2 py-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
        {isError && items.length === 0 && <div className="px-2 py-2"><QueryError message="Could not load messages." onRetry={() => refetch()} /></div>}
        {!isLoading && !isError && items.length === 0 && <div className="px-2 py-2 text-sm text-muted">No conversations yet.</div>}
        <div className="space-y-0.5">
          {items.map(c => {
            const unread = c.unreadCount > 0;
            const participantPresence = presence.data ? presence.data[c.participant.id] : c.presence;
            return (
              <div key={c.id} className="relative">
                <Link href={`/dm/${c.id}`} prefetch={false}
                  onMouseEnter={() => { prefetchIfNeeded(qc, ["conversation", c.id], () => api.getConversation(c.id)); prefetchIfNeeded(qc, ["messages", c.id], () => api.listMessages(c.id, { limit: DM_FIRST_PAGE })); }}
                  onFocus={() => { prefetchIfNeeded(qc, ["conversation", c.id], () => api.getConversation(c.id)); }}
                  onTouchStart={() => { prefetchIfNeeded(qc, ["conversation", c.id], () => api.getConversation(c.id)); prefetchIfNeeded(qc, ["messages", c.id], () => api.listMessages(c.id, { limit: DM_FIRST_PAGE })); }}
                  onClick={(e) => { if (pathname.startsWith("/dm/")) { e.preventDefault(); router.replace(`/dm/${c.id}`); } }} aria-current={selectedId === c.id ? "page" : undefined} className={clsx("group flex min-h-[52px] items-center gap-2.5 rounded-lg px-2 py-1.5", selectedId === c.id ? "bg-surface" : "hover:bg-surface/70")}>
                  <span className="relative shrink-0">
                    <RobotAvatar id={c.participant.id} avatar={c.participant.avatar} size={40} online={participantPresence == null ? undefined : participantPresence === "online"} />
                    {unread && <BadgeCorner><CountBadge count={c.unreadCount} /></BadgeCorner>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-sm"><Username username={c.participant.username} rank={c.participant.rank} size={14} /></span>
                      <span className="shrink-0 text-[10px] text-muted" title={c.lastMessageAt}>{relativeTime(c.lastMessageAt, now)}</span>
                    </span>
                    <span className={clsx("flex items-center gap-1.5 text-xs", unread ? "text-text/80" : "text-muted")}>
                      <span className="truncate">{c.blocked ? "You can't message this user" : c.lastMessagePreview || c.lastMessage || "No messages yet"}</span>
                    </span>
                  </span>
                </Link>
                <Menu
                  ariaLabel={`Options for ${c.participant.username}`}
                  open={menuFor === c.id}
                  onOpenChange={(next) => setMenuFor(next ? c.id : null)}
                  align="end"
                  minWidth={176}
                  trigger={(triggerProps) => (
                    <button
                      ref={triggerProps.ref}
                      type="button"
                      onClick={(event) => { event.preventDefault(); triggerProps.onClick(); }}
                      onKeyDown={triggerProps.onKeyDown}
                      aria-label={`Options for ${c.participant.username}`}
                      aria-haspopup={triggerProps.hasPopup}
                      aria-expanded={triggerProps.open}
                      aria-controls={triggerProps.open ? triggerProps.controls : undefined}
                      className={clsx("absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-surface-hi hover:text-text", menuFor === c.id ? "opacity-100" : "opacity-0 focus-visible:opacity-100 group-hover:opacity-100")}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
                    </button>
                  )}
                >
                  {(closeMenu) => (
                    <>
                      <button type="button" role="menuitem" onClick={() => { closeMenu(); void markRead(c.id); }} className="flex min-h-11 w-full items-center rounded-lg px-2 text-left text-sm hover:bg-surface-hi md:min-h-10">Mark as read</button>
                      <button type="button" role="menuitem" onClick={() => { closeMenu(); void mute(c.id, !c.muted); }} className="flex min-h-11 w-full items-center rounded-lg px-2 text-left text-sm hover:bg-surface-hi md:min-h-10">{c.muted ? "Unmute" : "Mute"}</button>
                      <button type="button" role="menuitem" onClick={() => { closeMenu(); void close(c.id); }} className="flex min-h-11 w-full items-center rounded-lg px-2 text-left text-sm text-red-400 hover:bg-surface-hi md:min-h-10">Close</button>
                    </>
                  )}
                </Menu>
              </div>
            );
          })}
        </div>
      </div>

      <UserPanel />
    </aside>
  );
}

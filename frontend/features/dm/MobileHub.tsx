"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { toDisplayUsername } from "@square/shared";
import { relativeTime, useNow } from "@/lib/time";
import { CountBadge, RobotAvatar } from "@/components/ui/redesign";
import { usePresence } from "@/lib/usePresence";
import { BadgeCorner } from "@/components/ui/badge";
import { QueryError } from "@/components/ui/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import clsx from "clsx";
import { Username } from "@/components/ui/Username";

export function MobileHub() {
  const qc = useQueryClient();
  const router = useRouter();
  const now = useNow();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api.listConversations(),
    refetchInterval: (query) => query.state.error !== null ? false : 20_000,
  });
  const items = data || [];
  const presence = usePresence(items.map((conversation) => conversation.participant.id));
  const recent = items.filter(c => !c.blocked).slice(0, 6);
  const firstUnread = items.findIndex(c => c.unreadCount > 0);

  async function markAllRead() {
    for (const c of items) if (c.unreadCount > 0) await api.markRead(c.id); // PROPOSED
    await qc.invalidateQueries({ queryKey: ["conversations"] });
    await qc.invalidateQueries({ queryKey: ["unread"] });
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="sticky top-0 z-sticky flex items-center gap-2 border-b bg-bg-2 px-4 py-2">
        <h1 className="flex-1 font-heading text-base font-semibold">Messages</h1>
        <button type="button" onClick={() => router.push("/search?focus=1")} aria-label="Search" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        </button>
        <button type="button" onClick={() => router.push("/search?focus=1")} className="rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-surface hover:text-text">New message</button>
        <button type="button" onClick={() => router.push("/search?focus=1")} aria-label="New message" className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#38c0ff] text-[#0B0D0B] hover:bg-[#5ccbff]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </header>

      <div data-testid="mobile-dashboard-scroll" className="min-h-0 flex-1 overflow-y-auto px-4 pb-[var(--mobile-user-bar-space)] pt-3">
        {!isError && recent.length > 0 && (
          <section aria-label="Recent conversations" className="mb-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted">Recent</h2>
              {firstUnread >= 0 && <button type="button" onClick={markAllRead} className="text-[11px] text-lime hover:underline">Mark all read</button>}
            </div>
            <div className="-mx-1 -mt-2 flex gap-3 overflow-x-auto px-1 pt-2 pb-1 scrollbar-hide" style={{ scrollPadding: "8px" }}>
              {recent.map((c) => {
                const participantPresence = presence.data ? presence.data[c.participant.id] : c.presence;
                return (
                <Link key={c.id} href={`/dm/${c.id}`} prefetch={false} className="w-[76px] shrink-0 text-center">
                  <span className="relative mx-auto block h-14 w-14">
                    <RobotAvatar id={c.participant.id} avatar={c.participant.avatar} size={56} online={participantPresence == null ? undefined : participantPresence === "online"} />
                    {c.unreadCount > 0 && <BadgeCorner><CountBadge count={c.unreadCount} /></BadgeCorner>}
                  </span>
                  <span className="mt-1 block min-w-0 truncate text-[11px]"><Username username={c.participant.username} rank={c.participant.rank} size={11} /></span>
                </Link>
                );
              })}
            </div>
          </section>
        )}

        <section aria-label="Conversations">
          <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Direct Messages</h2>
          {isLoading && <div className="space-y-2 py-3"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
          {isError && items.length === 0 && <QueryError message="Could not load messages." onRetry={() => refetch()} />}
          <div className="divide-y divide-border/60">
            {!isError && items.map((c, i) => {
              const unread = c.unreadCount > 0;
              const highlight = i === firstUnread;
              const participantPresence = presence.data ? presence.data[c.participant.id] : c.presence;
              return (
                <Link key={c.id} href={`/dm/${c.id}`} prefetch={false} className={clsx("flex min-h-[56px] items-center gap-3 py-2", highlight && "rounded-lg bg-surface/60 px-2")}>
                  <span className="relative shrink-0">
                    <RobotAvatar id={c.participant.id} avatar={c.participant.avatar} size={40} online={participantPresence == null ? undefined : participantPresence === "online"} />
                    {unread && <BadgeCorner><CountBadge count={c.unreadCount} /></BadgeCorner>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-sm"><Username username={c.participant.username} rank={c.participant.rank} size={14} /></span>
                      <span className="shrink-0 text-[10px] text-muted">{relativeTime(c.lastMessageAt, now)}</span>
                    </span>
                    <span className={clsx("block truncate text-xs", unread ? "text-text/80" : "text-muted")}>{c.lastMessagePreview || c.lastMessage || "No messages yet"}</span>
                  </span>
                </Link>
              );
            })}
            {!isLoading && !isError && items.length === 0 && <p className="py-6 text-center text-sm text-muted">No conversations yet.</p>}
          </div>
        </section>
      </div>

    </div>
  );
}

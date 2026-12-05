"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { CountBadge, RobotAvatar } from "@/components/ui/redesign";
import { BadgeCorner } from "@/components/ui/badge";
import { Username } from "@/components/ui/Username";
import { QueryError } from "@/components/ui/query-error";
import { usePresence } from "@/lib/usePresence";

export function ConversationsView({ compact }: { compact?: boolean }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api.listConversations(),
    staleTime: 10_000,
    refetchInterval: (query) => query.state.error !== null ? false : 20_000,
  });
  const items = data || [];
  const presence = usePresence(items.map((conversation) => conversation.participant.id));
  if (isLoading) return <div className="p-4 space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  if (isError) return <div className={compact ? "p-2" : "p-4 max-w-3xl mx-auto"}><QueryError message="Could not load messages." onRetry={() => refetch()} /></div>;
  return (
    <div className={compact ? "h-full overflow-auto" : "p-4 max-w-3xl mx-auto"}>
      {!compact && <h1 className="font-heading text-2xl font-semibold mb-4">Messages</h1>}
      {items.length === 0 && <Empty title="No conversations yet" hint="Start a message from someone’s profile." />}
      <div className="space-y-2">
        {items.map(c => {
          const participantPresence = presence.data ? presence.data[c.participant.id] : c.presence;
          return (
          <Link key={c.id} href={`/dm/${c.id}`} prefetch={false} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-surface p-3 hover:border-lime/40">
            <span className="relative">
              <RobotAvatar id={c.participant.id} avatar={c.participant.avatar} size={40} online={participantPresence == null ? undefined : participantPresence === "online"} />
              {c.unreadCount > 0 && <BadgeCorner><CountBadge count={c.unreadCount} /></BadgeCorner>}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm"><Username username={c.participant.username} rank={c.participant.rank} size={14} /></span>
                <span className="text-xs text-muted">{c.lastMessageAt ? new Date(c.lastMessageAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span>
              </div>
              <p className="text-xs text-muted truncate">{c.blocked ? "You can't message this user" : c.lastMessage || "No messages yet"}</p>
            </div>
          </Link>
          );
        })}
      </div>
    </div>
  );
}

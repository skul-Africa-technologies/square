"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { toDisplayUsername, getInitials } from "@square/shared";
import type { CommunityMember } from "@square/shared";
import { PresenceDot } from "@/components/shell/PresenceDot";
import clsx from "clsx";
import { Username } from "@/components/ui/Username";
import { Avatar } from "@/components/ui/redesign";
import { QueryError } from "@/components/ui/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { useStartConversation } from "@/features/dm/useStartConversation";
import { usePresence } from "@/lib/usePresence";
import { ReportDialog } from "@/features/moderation/ClusterModeration";

function roleChip(role: CommunityMember["role"]) {
  if (role === "owner") return <span className="rounded bg-lime-tint px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-lime">Owner</span>;
  if (role === "admin") return <span className="rounded bg-surface-hi px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-text">Mod</span>;
  return null;
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <div className="mb-3">
      <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{title} — {count}</div>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

export function MemberList({ communityId, communitySlug, onClose }: { communityId: string; communitySlug?: string; onClose: () => void }) {
  const [selected, setSelected] = useState<CommunityMember | null>(null);
  const [reporting, setReporting] = useState(false);
  const [showOffline, setShowOffline] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["members", communityId], queryFn: () => api.listCommunityMembers(communityId) }); // PROPOSED
  const { data: currentUser } = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const startConversation = useStartConversation();
  const members = data ? [...data.owners, ...data.admins, ...data.online, ...data.offline] : [];
  const presence = usePresence(members.map((member) => member.id));
  const onlineMembers = data
    ? [...data.online, ...data.offline].filter((member) => (presence.data ? presence.data[member.id] : member.presence) === "online")
    : [];
  const offlineMembers = data
    ? [...data.online, ...data.offline].filter((member) => (presence.data ? presence.data[member.id] : member.presence) === "offline")
    : [];

  const Row = ({ m }: { m: CommunityMember }) => {
    const memberPresence = presence.data ? presence.data[m.id] : m.presence;
    return (
      <button type="button" onClick={() => setSelected(m)} className={clsx("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface", selected?.id === m.id && "bg-surface")}>
      <span className="relative shrink-0">
        {m.avatar ? <Avatar avatar={m.avatar} size={28} imageSize="small" alt={`${m.username} avatar`} shape="circle" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-hi text-[10px] font-semibold">{getInitials(m.username)}</span>}
        {memberPresence && <PresenceDot status={memberPresence} className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 border-bg-2" />}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm"><Username username={m.username} rank={m.rank} size={14} /></span>
      {roleChip(m.role)}
      </button>
    );
  };

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-l bg-bg-2">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Members</span>
        <button type="button" onClick={onClose} aria-label="Hide members" className="flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-surface hover:text-text">×</button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {isLoading && <div className="space-y-2 px-2 py-2"><Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-9" /></div>}
        {isError && !data && <QueryError message="Could not load members." onRetry={() => { void refetch(); }} />}
        {data && (
          <>
            {data.owners.length + data.admins.length + onlineMembers.length + offlineMembers.length === 0 && <Empty title="No members yet" />}
            <Group title="Owners" count={data.owners.length}>{data.owners.map(m => <Row key={m.id} m={m} />)}</Group>
            <Group title="Admins" count={data.admins.length}>{data.admins.map(m => <Row key={m.id} m={m} />)}</Group>
            <Group title="Online" count={onlineMembers.length}>{onlineMembers.map(m => <Row key={m.id} m={m} />)}</Group>
            {offlineMembers.length > 0 && (
              <div className="mb-3">
                <button type="button" onClick={() => setShowOffline(v => !v)} className="flex w-full items-center gap-1 px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted hover:text-text">
                  <span className="text-[9px]">{showOffline ? "▾" : "▸"}</span> Offline — {offlineMembers.length}
                </button>
                {showOffline && <div className="space-y-0.5">{offlineMembers.map(m => <Row key={m.id} m={m} />)}</div>}
              </div>
            )}
          </>
        )}
      </div>
      {selected && (
        <div className="border-t bg-surface p-3">
          <div className="mb-2 flex items-center gap-2">
            {selected.avatar ? <Avatar avatar={selected.avatar} size={36} imageSize="small" alt={`${selected.username} avatar`} shape="circle" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-hi text-xs font-semibold">{getInitials(selected.username)}</span>}
            <div className="min-w-0">
              <div className="truncate text-sm"><Username username={selected.username} rank={selected.rank} size={14} /></div>
              <div className="text-[11px] capitalize text-muted">{selected.role}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/u/${selected.username}`} prefetch={false} className="flex-1 rounded-lg border px-2 py-1.5 text-center text-xs hover:border-lime hover:text-lime">View profile</Link>
            {currentUser && currentUser.id !== selected.id && <button type="button" disabled={startConversation.isPending} onClick={() => startConversation.mutate({ username: selected.username })} className="flex-1 rounded-lg bg-lime px-2 py-1.5 text-xs font-medium text-bg hover:bg-lime-hover disabled:cursor-not-allowed disabled:opacity-60">Message</button>}
            {communitySlug && currentUser && currentUser.id !== selected.id && (
              <button type="button" onClick={() => setReporting(true)} className="min-h-9 flex-1 rounded-lg border px-2 py-1.5 text-xs text-muted hover:text-text">Report</button>
            )}
          </div>
        </div>
      )}
      {reporting && selected && communitySlug && (
        <ReportDialog
          slug={communitySlug}
          target={{ kind: "user", targetId: selected.id, label: selected.username }}
          onClose={() => setReporting(false)}
        />
      )}
    </aside>
  );
}

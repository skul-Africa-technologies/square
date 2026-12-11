"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useBack, canGoBack } from "@/lib/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { copy } from "@/lib/copy";
import { formatUsername, getInitials, plural } from "@square/shared";
import type { Badge, Community } from "@square/shared";
import type { Profile } from "@/lib/api/types";
import clsx from "clsx";
import { RankBadge } from "@/components/rank/RankBadge";
import { Username } from "@/components/ui/Username";
import { QueryError } from "@/components/ui/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { LocalErrorBoundary } from "@/components/ui/error-boundary";
import { ClientApiError } from "@/lib/api/errors";
import { usePresence } from "@/lib/usePresence";
import { useStartConversation } from "@/features/dm/useStartConversation";

const HEX_POINTS = "26,3 49,16 49,42 26,55 3,42 3,16";

type TabKey = "overview" | "people" | "awards" | "badges" | "communities";
const TABS: { key: TabKey; label: string; count?: boolean }[] = [
  { key: "overview", label: "Overview" },
  { key: "people", label: "People" },
  { key: "awards", label: "Awards", count: true },
  { key: "badges", label: "Badges", count: true },
  { key: "communities", label: copy.unit.titlePlural },
];

function monthYear(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}
function shortMonthYear(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short" }) + " ’" + String(d.getFullYear()).slice(2);
}
function isImageUrl(v?: string | null): v is string {
  return !!v && (v.startsWith("/") || v.startsWith("http") || v.startsWith("data:") || v.startsWith("blob:"));
}

function Icon({ name, size = 16, className = "" }: { name: string; size?: number; className?: string }) {
  const common = { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, className };
  switch (name) {
    case "back": return <svg {...common} strokeWidth={2}><path d="M10 3L5 8l5 5" /></svg>;
    case "edit": return <svg {...common} strokeWidth={2}><path d="M2 14l1-4 8-8 3 3-8 8z" /></svg>;
    case "msg": return <svg {...common} strokeWidth={2}><path d="M2 3h12v8H7l-3 3v-3H2z" /></svg>;
    case "share": return <svg {...common}><circle cx="12" cy="3.5" r="2" /><circle cx="4" cy="8" r="2" /><circle cx="12" cy="12.5" r="2" /><path d="M5.8 7l4.4-2.5M5.8 9l4.4 2.5" /></svg>;
    case "school": return <svg {...common}><path d="M1 6l7-4 7 4-7 4zM4 8v4c2 1.5 6 1.5 8 0V8" /></svg>;
    case "cal": return <svg {...common}><rect x="2" y="3" width="12" height="11" rx="2" /><path d="M2 7h12M5 1v3M11 1v3" /></svg>;
    case "grid": return <svg {...common}><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></svg>;
    case "users": return <svg {...common}><circle cx="6" cy="5" r="2.5" /><path d="M1.5 14c0-3 2-4.5 4.5-4.5s4.5 1.5 4.5 4.5" /><circle cx="12" cy="6" r="2" /><path d="M11 9.5c2.5 0 3.5 1.5 3.5 4.5" /></svg>;
    case "trophy": return <svg {...common}><path d="M5 2h6v4a3 3 0 0 1-6 0zM5 3H2v2a3 3 0 0 0 3 3M11 3h3v2a3 3 0 0 1-3 3M8 9v3M5 14h6" /></svg>;
    case "badge": return <svg {...common}><path d="M8 1l2 2 2.8.4L11 6l1.8 2.6-2.8.4L8 11l-2-2-2.8-.4L5 6 3.2 3.4 6 3z" /><path d="M6 14l2-2 2 2" /></svg>;
    case "hash": return <svg {...common}><path d="M6 2L4 14M12 2l-2 12M2 6h12M2 10h12" /></svg>;
    default: return null;
  }
}

function HexIcon({ className = "", filled = false }: { className?: string; filled?: boolean }) {
  return (
    <svg viewBox="0 0 52 58" className={className} aria-hidden="true">
      <polygon points={HEX_POINTS} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeDasharray={filled ? undefined : "4 4"} strokeLinejoin="round" />
    </svg>
  );
}

function Banner({ tall, coverUrl }: { tall: boolean; coverUrl?: string }) {
  const h = tall ? 160 : 92;
  const r = tall ? 28 : 20;
  const w = Math.round(Math.sqrt(3) * r * 10) / 10;
  const pid = `hexp-${tall ? "lg" : "sm"}`;
  const gid = `hexg-${tall ? "lg" : "sm"}`;
  const hex = (cx: number, cy: number) => `${cx},${cy - r} ${cx + w / 2},${cy - r / 2} ${cx + w / 2},${cy + r / 2} ${cx},${cy + r} ${cx - w / 2},${cy + r / 2} ${cx - w / 2},${cy - r / 2}`;
  return (
    <div data-testid="profile-banner" className="relative overflow-hidden" style={{ height: h, borderRadius: 16, background: "#14201a" }}>
      {coverUrl ? (
        <img src={coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <>
          <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <pattern id={pid} width={w} height={r * 3} patternUnits="userSpaceOnUse" patternTransform={`translate(0 ${r * 0.08})`}>
                <polygon points={hex(w / 2, r)} fill="none" stroke="var(--profile-lime)" strokeOpacity=".16" strokeWidth="1.5" />
                <polygon points={hex(0, r * 2.5)} fill="none" stroke="var(--profile-lime)" strokeOpacity=".12" strokeWidth="1.5" />
                <polygon points={hex(w, r * 2.5)} fill="none" stroke="var(--profile-lime)" strokeOpacity=".12" strokeWidth="1.5" />
              </pattern>
              <linearGradient id={gid} x1="0" x2="1">
                <stop offset="0" stopColor="#14201a" stopOpacity=".95" />
                <stop offset=".45" stopColor="#14201a" stopOpacity=".55" />
                <stop offset="1" stopColor="#14201a" stopOpacity="0" />
              </linearGradient>
            </defs>
            <rect width="100%" height="100%" fill={`url(#${pid})`} />
            <rect width="100%" height="100%" fill={`url(#${gid})`} />
          </svg>
          <svg className="absolute right-6 top-1/2 hidden -translate-y-1/2 md:block" width="120" height="138" viewBox="0 0 52 58" aria-hidden="true">
            <polygon points={HEX_POINTS} fill="var(--profile-lime)" fillOpacity=".1" />
          </svg>
          <svg className="absolute right-4 top-1/2 -translate-y-1/2 md:hidden" width="72" height="83" viewBox="0 0 52 58" aria-hidden="true">
            <polygon points={HEX_POINTS} fill="var(--profile-lime)" fillOpacity=".1" />
          </svg>
        </>
      )}
    </div>
  );
}

function HexAvatar({ data, size, isOwn }: { data: Profile; size: "sm" | "lg"; isOwn: boolean }) {
  const dims = size === "lg" ? { w: 120, h: 135 } : { w: 88, h: 99 };
  const dot = size === "lg" ? 18 : 15;
  const online = data.presence === "online";
  const clipId = `hc-${size}-${data.id}`;
  return (
    <div style={{ width: dims.w, height: dims.h, position: "relative", flex: "none" }}>
      <svg viewBox="0 0 52 58" width={dims.w} height={dims.h} role="img" aria-label={`Robot avatar for ${formatUsername(data.username)}`}>
        <defs><clipPath id={clipId}><polygon points={HEX_POINTS} /></clipPath></defs>
        <polygon points={HEX_POINTS} fill="var(--profile-chip)" />
        <g clipPath={`url(#${clipId})`}>
          {data.avatar?.id ? (
            <image href={`/avatars/display/${data.avatar.id}.webp`} x="-2" y="3" width="56" height="56" preserveAspectRatio="xMidYMid slice" />
          ) : (
            <svg x="-2" y="3" width="56" height="56" viewBox="0 0 41 41">
              <path d="M6 41c0-9 6-12 14.5-12s14.5 3 14.5 12z" fill="#e8ecef" />
              <rect x="9" y="7" width="23" height="21" rx="9.5" fill="#e8ecef" />
              <rect x="12" y="12" width="17" height="12" rx="6" fill="#0a0e0c" />
              <path d="M15 19q2.5-4 5 0M21 19q2.5-4 5 0" stroke="var(--profile-blue)" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </svg>
          )}
        </g>
        <polygon points={HEX_POINTS} fill="none" stroke="var(--profile-lime)" strokeWidth={2} strokeLinejoin="round" />
      </svg>
      {online && <span aria-hidden="true" style={{ position: "absolute", right: 8, bottom: 12, width: dot, height: dot, borderRadius: "50%", background: "var(--profile-blue)", border: "3px solid var(--profile-panel)" }} />}
    </div>
  );
}

const CHAMFER = "polygon(8px 0,calc(100% - 8px) 0,100% 8px,100% calc(100% - 8px),calc(100% - 8px) 100%,8px 100%,0 calc(100% - 8px),0 8px)";

function PrimaryButton({ children, onClick, disabled, title }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; title?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} className="inline-flex items-center gap-1.5 font-bold disabled:opacity-40 disabled:cursor-not-allowed" style={{ clipPath: CHAMFER, background: "var(--profile-lime)", color: "#0a0e0c", fontSize: 13, padding: "10px 16px" }}>
      {children}
    </button>
  );
}
function SecondaryButton({ children, onClick, label }: { children: React.ReactNode; onClick?: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="inline-flex items-center justify-center" style={{ clipPath: CHAMFER, background: "var(--profile-chip)", color: "var(--profile-text)", padding: "10px 12px" }}>
      {children}
    </button>
  );
}

function EmptyState({ title, line }: { title: string; line: string }) {
  return (
    <div className="flex flex-col items-center text-center" style={{ padding: "28px 14px", color: "var(--profile-muted)" }}>
      <span className="mb-2" style={{ color: "var(--profile-line)" }}><HexIcon className="h-12 w-[42px]" /></span>
      <b style={{ color: "var(--profile-text)", fontSize: 14 }}>{title}</b>
      <span style={{ fontSize: 13 }}>{line}</span>
    </div>
  );
}

function CommunityRow({ c }: { c: Community }) {
  const joined = c.joined !== false;
  return (
    <div className="flex items-center gap-3 rounded-xl p-2.5" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)" }}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg font-heading text-[11px] font-bold" style={{ background: "var(--profile-chip)" }}>{c.avatar || getInitials(c.name)}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{c.name}</div>
        <div className="text-[11px]" style={{ color: "var(--profile-muted)" }}>{plural(c.memberCount || 0, "member", "members")}{c.onlineCount != null ? ` · ${plural(c.onlineCount, "online")}` : ""}</div>
      </div>
      {joined ? (
        <Link href={`/c/${c.slug}/general`} className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold" style={{ background: "var(--profile-lime)", color: "#0a0e0c" }}>Open</Link>
      ) : (
        <span className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold" style={{ border: "1px solid var(--profile-line)", color: "var(--profile-muted)" }}>Join</span>
      )}
    </div>
  );
}

function BadgeTile({ b, locked }: { b: Badge; locked: boolean }) {
  return (
    <div className="rounded-xl p-3" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)", opacity: locked ? 0.55 : 1 }}>
      <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full" style={{ background: "var(--profile-chip)", color: locked ? "var(--profile-muted)" : "var(--profile-lime)" }}>
        <HexIcon className="h-5 w-5" filled />
      </div>
      <div className="truncate text-sm font-semibold">{b.name}</div>
      <div className="mt-1 line-clamp-2 text-[11px]" style={{ color: "var(--profile-muted)" }}>{locked ? "How to earn: complete related tasks." : "Awarded for cluster contribution."}</div>
      {b.earnedAt && !locked && <div className="mt-1 text-[11px]" style={{ color: "var(--profile-muted)" }}>Earned {monthYear(b.earnedAt)}</div>}
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div data-testid="profile-skeleton" aria-busy="true">
      <div style={{ height: 92, margin: "0 12px", borderRadius: 16, background: "var(--profile-chip)" }} />
      <div className="flex items-end justify-between" style={{ padding: "0 14px", marginTop: -46 }}>
        <div style={{ width: 88, height: 99, background: "var(--profile-chip)", clipPath: "polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)" }} />
        <div style={{ width: 120, height: 40, borderRadius: 8, background: "var(--profile-chip)", marginBottom: 8 }} />
      </div>
      <div style={{ padding: "8px 14px 0" }}><div style={{ width: 140, height: 22, borderRadius: 6, background: "var(--profile-chip)" }} /></div>
      <div className="flex" style={{ gap: 6, padding: "8px 14px 0" }}>{[0, 1].map((i) => <div key={i} style={{ width: 110, height: 22, borderRadius: 9, background: "var(--profile-chip)" }} />)}</div>
      <div style={{ padding: "10px 14px 0" }}><div style={{ width: "70%", height: 14, borderRadius: 6, background: "var(--profile-chip)" }} /></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6, padding: "14px 12px 0" }}>{[0, 1, 2, 3].map((i) => <div key={i} style={{ height: 54, borderRadius: 12, background: "var(--profile-card)", border: "1px solid var(--profile-line)" }} />)}</div>
      <div style={{ padding: "16px 12px 0" }}><div style={{ height: 34, borderRadius: 8, background: "var(--profile-chip)" }} /></div>
    </div>
  );
}

function ProfileNotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6">
      <div className="max-w-md rounded-xl p-8 text-center" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)" }}>
        <h2 className="font-heading font-semibold">Profile not found</h2>
        <p className="mt-1 text-sm" style={{ color: "var(--profile-muted)" }}>Try again later.</p>
      </div>
      <Link href="/home" className="rounded-lg px-4 py-2 text-sm" style={{ background: "var(--profile-chip)", color: "var(--profile-lime)" }}>Back to Home</Link>
    </div>
  );
}

export function ProfileView({ username, mode }: { username: string; mode?: "own" | "other" }) {
  const clean = username.replace(/^#/, "");
  const router = useRouter();
  const back = useBack();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>((searchParams.get("tab") as TabKey) || "overview");
  const [toast, setToast] = useState("");

  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const isOwn = mode ? mode === "own" : me ? clean.toLowerCase() === me.username.toLowerCase() : clean === "amaka-eze";

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["profile", clean], queryFn: () => api.getProfile(clean), enabled: !!clean });
  const rankKey = data?.rank ?? (isOwn ? me?.rank : undefined);

  const peopleQuery = useQuery({
    queryKey: ["profile-people", clean, isOwn],
    queryFn: async () => {
      if (isOwn) {
        const convos = await api.listConversations();
        return convos.map((c) => ({ id: c.otherUserId || c.participant.id, username: c.participant.username, rank: c.participant.rank, avatar: c.participant.avatar }));
      }
      return (data?.mutualAvatars || []).map((m) => ({ id: m.id, username: m.username, rank: m.rank, avatar: m.avatar }));
    },
    enabled: tab === "people" && !!data,
    });

  const msg = useStartConversation();
  const presence = usePresence([data?.id]);

  useEffect(() => {
    const t = searchParams.get("tab") as TabKey;
    setTab(t && TABS.some((x) => x.key === t) ? t : "overview");
  }, [searchParams]);

  const onSetTab = (k: TabKey) => {
    setTab(k);
    router.push(`/u/${clean}?tab=${k}`, { scroll: false });
  };

  const onShare = async () => {
    const url = typeof window !== "undefined" ? `${window.location.origin}/u/${clean}` : `/u/${clean}`;
    try {
      if (typeof navigator !== "undefined" && navigator.share) { await navigator.share({ url }); return; }
      await navigator.clipboard.writeText(url);
      setToast("Link copied");
      window.setTimeout(() => setToast(""), 2000);
    } catch { /* dismissed */ }
  };

  if (isLoading) return <ProfileSkeleton />;
  if (error) {
    if (error instanceof ClientApiError && error.status === 404) return <ProfileNotFound />;
    return <QueryError message="Could not load this profile." onRetry={() => { void refetch(); }} />;
  }
  if (!data) return <ProfileNotFound />;

  const relations = data.relations || { blocked: false, blockedBy: false, inCommonCount: 0 };
  const canMessage = !relations.blocked && !relations.blockedBy;
  const effectivePresence = canMessage
    ? presence.data ? presence.data[data.id] : data.presence
    : undefined;
  const joinedShort = shortMonthYear(data.joinedAt);

  const earnedBadges = (data.badges || []).filter((b) => (data.badgeIds || []).includes(b.id));
  const lockedBadges = (data.badges || []).filter((b) => !(data.badgeIds || []).includes(b.id));
  const communities = (data.joinedCommunities || []).filter((c) => isOwn || c.isPublic !== false);
  const stats = {
    communities: data.stats?.communities ?? data.communitiesJoined ?? communities.length,
    badges: data.stats?.badges ?? (data.badgeIds || []).length,
    projects: data.stats?.projects ?? (data.projects || []).length,
  };

  if (relations.blockedBy) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6">
        <div className="max-w-md rounded-xl p-8 text-center" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)" }}>
          <p className="text-sm">This profile is unavailable</p>
          <p className="mt-1 text-xs" style={{ color: "var(--profile-muted)" }}>This user has blocked you.</p>
        </div>
        <Link href="/home" className="rounded-lg px-4 py-2 text-sm" style={{ background: "var(--profile-chip)", color: "var(--profile-lime)" }}>Back to Home</Link>
      </div>
    );
  }

  const showBack = !isOwn || canGoBack();
  const counts: Partial<Record<TabKey, number>> = { awards: earnedBadges.length, badges: earnedBadges.length };

  const onTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = e.key === "ArrowRight" ? (idx + 1) % TABS.length : (idx - 1 + TABS.length) % TABS.length;
    onSetTab(TABS[next].key);
    document.getElementById(`tab-${TABS[next].key}`)?.focus();
  };

  const coverUrl = (data as { coverUrl?: string }).coverUrl;
  const actionButtons = isOwn ? (
    <Link href="/settings/profile" aria-label="Edit profile"><PrimaryButton><Icon name="edit" size={14} /> Edit profile</PrimaryButton></Link>
  ) : canMessage ? (
    <PrimaryButton onClick={() => msg.mutate({ username: clean })} disabled={msg.isPending}><Icon name="msg" size={14} /> Message</PrimaryButton>
  ) : (
    <PrimaryButton disabled title="You can't message this user"><Icon name="msg" size={14} /> Message</PrimaryButton>
  );



  return (
    <div data-testid="profile-page" className="pb-[calc(120px+env(safe-area-inset-bottom))] md:h-[100dvh] md:overflow-y-auto md:pb-10">
      {toast && <div role="status" aria-live="polite" className="fixed left-1/2 top-4 z-toast -translate-x-1/2 rounded-lg px-4 py-2 text-sm shadow-xl" style={{ background: "var(--profile-chip)", color: "var(--profile-text)", border: "1px solid var(--profile-line)" }}>{toast}</div>}

      <header data-testid="profile-header" className="sticky top-0 z-sticky flex h-14 items-center gap-2 px-3.5" style={{ background: "var(--profile-panel)", borderBottom: "1px solid var(--profile-line)" }}>
        {showBack ? (
          <button type="button" onClick={back} aria-label="Back" className="flex items-center justify-center rounded-[10px]" style={{ width: 32, height: 32, background: "var(--profile-chip)", color: "var(--profile-text)" }}>
            <Icon name="back" size={16} />
          </button>
        ) : <span style={{ width: 32 }} />}
        <div className="min-w-0"><Username user={data} size={15} /></div>
      </header>

      <div data-profile-container className="relative mx-auto w-full max-w-[960px] px-3 md:px-5 lg:px-6">
        <div className="mt-3 md:mt-5">
          <div className="md:hidden"><Banner tall={false} coverUrl={coverUrl} /></div>
          <div className="hidden md:block"><Banner tall coverUrl={coverUrl} /></div>
        </div>

        <div className="relative flex flex-wrap items-end justify-between max-md:mt-[-46px] md:mt-[-56px]" style={{ paddingLeft: 14, paddingRight: 14 }}>
          <div data-testid="profile-avatar-mobile" className="md:hidden"><HexAvatar data={{ ...data, presence: effectivePresence }} size="sm" isOwn={isOwn} /></div>
          <div data-testid="profile-avatar-desktop" className="hidden md:block"><HexAvatar data={{ ...data, presence: effectivePresence }} size="lg" isOwn={isOwn} /></div>
          <div className="ml-auto hidden items-center md:mb-2 md:flex" style={{ gap: 8 }}>
            {actionButtons}
            <SecondaryButton onClick={onShare} label="Share profile"><Icon name="share" size={16} /></SecondaryButton>
          </div>
        </div>

        <div style={{ paddingLeft: 14, paddingRight: 14 }}>
          <div data-testid="profile-name" className="mt-3 md:mt-2" style={{ fontSize: 22, fontWeight: 400, lineHeight: 1.3 }}>
            <Username user={data} size={22} />
          </div>
          <div className="mt-2 flex items-center md:hidden" style={{ gap: 8 }}>
            {actionButtons}
            <SecondaryButton onClick={onShare} label="Share profile"><Icon name="share" size={16} /></SecondaryButton>
          </div>

          <div className="mt-2.5 flex flex-wrap md:mt-2" style={{ gap: 6 }}>
            {rankKey && (isOwn ? (
              <Link href="/profile/rank" className="inline-flex items-center" style={{ background: "var(--profile-chip)", borderRadius: 9, padding: "4px 10px" }} aria-label="View your rank">
                <RankBadge rankKey={rankKey} size={18} showName />
              </Link>
            ) : (
              <span className="inline-flex items-center" style={{ background: "var(--profile-chip)", borderRadius: 9, padding: "4px 10px" }}>
                <RankBadge rankKey={rankKey} size={18} showName />
              </span>
            ))}
            {data.schoolName && (
              <span className="inline-flex items-center" style={{ gap: 6, background: "var(--profile-chip)", color: "var(--profile-chip-text)", fontSize: 12, padding: "4px 10px", borderRadius: 9 }}>
                <Icon name="school" size={13} /> {data.schoolName}
              </span>
            )}
            <span className="inline-flex items-center" style={{ gap: 6, background: "var(--profile-chip)", color: "var(--profile-chip-text)", fontSize: 12, padding: "4px 10px", borderRadius: 9 }}>
              <Icon name="cal" size={13} /> Joined {monthYear(data.joinedAt)}
            </span>
          </div>

          <div className="mt-3 md:mt-2.5" style={{ color: "var(--profile-muted)" }}>
            {data.bio ? <p className="md:max-w-[60ch]">{data.bio}</p> : (
              <span>No bio yet.{isOwn && <Link href="/settings/profile?focus=bio" role="button" className="ml-1 font-semibold" style={{ color: "var(--profile-lime)" }}>Add a bio</Link>}</span>
            )}
          </div>
        </div>

        <div data-testid="profile-stats" className="mt-5 grid grid-cols-4 md:mt-3.5 md:gap-3" style={{ gap: 6 }}>
          {[
            { label: copy.unit.titlePlural, value: stats.communities },
            { label: "Badges", value: stats.badges },
            { label: "Projects", value: stats.projects },
            { label: "Joined", value: joinedShort },
          ].map((s) => (
            <div data-testid="profile-stat" key={s.label} className="text-center" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)", borderRadius: 12, padding: "9px 4px", minWidth: 0 }}>
              <b className="block text-[17px] md:text-[22px]">{typeof s.value === "number" ? s.value.toLocaleString() : s.value}</b>
              <small className="block text-[11px] md:text-[12px]" style={{ color: "var(--profile-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.label}</small>
            </div>
          ))}
        </div>

        <div className="contents">
          <div className="contents md:hidden">
            <div data-testid="profile-tabs-mobile" role="tablist" aria-label="Profile sections" className="scrollbar-hide relative sticky top-14 z-panels mt-5 flex h-11 overflow-x-auto" style={{ gap: 4, borderBottom: "1px solid var(--profile-line)", background: "var(--profile-panel)" }}>
              {TABS.map((t, i) => {
                const active = tab === t.key;
                const count = t.count ? counts[t.key] : undefined;
                return (
                  <button
                    key={t.key}
                    id={`tab-${t.key}`}
                    role="tab"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => onSetTab(t.key)}
                    onKeyDown={(e) => onTabKeyDown(e, i)}
                    className="flex h-11 shrink-0 items-center"
                    style={{ gap: 6, border: 0, background: "none", color: active ? "var(--profile-text)" : "var(--profile-muted)", fontSize: 13, fontWeight: 600, padding: "0 11px", borderBottom: "2px solid", borderBottomColor: active ? "var(--profile-blue)" : "transparent" }}
                  >
                    {t.label}
                    {count != null && <em style={{ fontStyle: "normal", fontSize: 10, background: "var(--profile-chip)", color: "var(--profile-muted)", borderRadius: 8, padding: "0 6px" }}>{count}</em>}
                  </button>
                );
              })}
              <span className="pointer-events-none absolute inset-y-0 right-0 w-8" style={{ background: "linear-gradient(to left, var(--profile-panel), transparent)" }} aria-hidden="true" />
            </div>
          </div>

          <div className="contents">
            <div data-testid="profile-tabs-desktop" role="tablist" aria-label="Profile sections" className="sticky top-14 z-panels mt-5 hidden h-12 items-stretch gap-1 rounded-[14px] border p-1 md:flex" style={{ background: "#121a16", borderColor: "#222c27" }}>
              {TABS.map((t, i) => {
                const active = tab === t.key;
                const count = t.count ? counts[t.key] : undefined;
                return (
                  <button
                    key={t.key}
                    id={`tab-${t.key}`}
                    role="tab"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => onSetTab(t.key)}
                    onKeyDown={(e) => onTabKeyDown(e, i)}
                    className="flex flex-1 items-center justify-center rounded-[10px] text-[14px] font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue motion-reduce:transition-none"
                    style={active ? { background: "#283128", border: "1px solid rgba(56,192,255,.35)", color: "#e6ece8" } : { border: "1px solid transparent", color: "var(--profile-muted)" }}
                  >
                    <span className="flex items-center" style={{ gap: 6, color: active ? "var(--profile-blue)" : "inherit" }}><Icon name={t.key === "overview" ? "grid" : t.key === "people" ? "users" : t.key === "awards" ? "trophy" : t.key === "badges" ? "badge" : "hash"} size={16} /></span>
                    <span style={{ marginLeft: 6 }}>{t.label}</span>
                    {count != null && <em className="text-[11px]" style={{ fontStyle: "normal", marginLeft: 6, background: active ? "rgba(56,192,255,.12)" : "var(--profile-chip)", color: active ? "var(--profile-blue)" : "var(--profile-muted)", borderRadius: 8, padding: "0 6px" }}>{count}</em>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-5 md:mt-3.5">
          {tab === "overview" && (
            <div data-testid="profile-overview-grid" className="grid gap-3 md:grid-cols-12 md:gap-5">
              <section className="h-full md:col-span-7" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)", borderRadius: 16, padding: 14 }}>
                <h4 className="font-heading" style={{ margin: "0 0 6px", fontSize: 14 }}>About me</h4>
                {data.bio ? <p className="text-sm">{data.bio}</p> : (
                  <p className="text-sm" style={{ color: "var(--profile-muted)" }}>
                    {isOwn ? "You haven't written anything yet. Tell people what you're working on." : "This person hasn't written an about section yet."}
                  </p>
                )}
              </section>
              <section className="h-full md:col-span-5" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)", borderRadius: 16, padding: 14 }}>
                <h4 className="font-heading" style={{ margin: "0 0 6px", fontSize: 14 }}>{copy.unit.titlePlural}</h4>
                {communities.length === 0 ? (
                  <EmptyState title={`No ${copy.unit.plural} joined`} line={`${copy.unit.titlePlural} you join will show up here.`} />
                ) : (
                  <div className="flex flex-col gap-2">{communities.map((c) => (
                    <LocalErrorBoundary key={c.id} fallback={<div className="rounded-xl p-2.5" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)" }} />}>
                      <CommunityRow c={c} />
                    </LocalErrorBoundary>
                  ))}</div>
                )}
              </section>
            </div>
          )}

          {tab === "people" && (
            peopleQuery.isLoading ? (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
              </div>
            ) : peopleQuery.isError && !peopleQuery.data ? (
              <QueryError message="Could not load people." onRetry={() => { void peopleQuery.refetch(); }} />
            ) : peopleQuery.data && peopleQuery.data.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {peopleQuery.data.map((p) => (
                  <LocalErrorBoundary key={p.id} fallback={<Skeleton className="h-16 rounded-xl" />}>
                    <Link href={`/u/${p.username ?? ""}`} className="flex items-center gap-2 rounded-xl p-2.5" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)" }}>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold" style={{ background: "var(--profile-chip)" }}>{p.avatar?.id ? <img src={`/avatars/thumb/${p.avatar.id}.webp`} alt="" className="h-full w-full rounded-full object-cover" /> : getInitials(p.username)}</span>
                      <span className="min-w-0 truncate text-sm"><Username username={p.username} rank={p.rank} size={14} /></span>
                    </Link>
                  </LocalErrorBoundary>
                ))}
              </div>
            ) : (
              <EmptyState title="No connections yet" line="People you chat with will show up here." />
            )
          )}

          {tab === "awards" && (
            earnedBadges.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">{earnedBadges.map((b) => <BadgeTile key={b.id} b={b} locked={false} />)}</div>
            ) : (
              <EmptyState title="No awards yet" line={`Awards earned in ${copy.unit.plural} will show up here.`} />
            )
          )}

          {tab === "badges" && (
            (earnedBadges.length === 0 && (!isOwn || lockedBadges.length === 0)) ? (
              <EmptyState title="No badges yet" line="Badges you collect will show up here." />
            ) : (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {earnedBadges.map((b) => <BadgeTile key={b.id} b={b} locked={false} />)}
                {isOwn && lockedBadges.map((b) => <BadgeTile key={b.id} b={b} locked />)}
              </div>
            )
          )}

          {tab === "communities" && (
            communities.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{communities.map((c) => (
                <LocalErrorBoundary key={c.id} fallback={<div className="rounded-xl p-2.5" style={{ background: "var(--profile-card)", border: "1px solid var(--profile-line)" }} />}>
                  <CommunityRow c={c} />
                </LocalErrorBoundary>
              ))}</div>
            ) : (
              <EmptyState title={`No ${copy.unit.plural} joined`} line={`${copy.unit.titlePlural} you join will show up here.`} />
            )
          )}
        </div>
      </div>
    </div>
  );
}

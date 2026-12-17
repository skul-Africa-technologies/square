"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { copy } from "@/lib/copy";
import { prefetchIfNeeded } from "@/lib/query/prefetch";
import { getInitials, type User } from "@square/shared";
import { CreateCommunityModal } from "./CreateCommunityModal";
import { ClusterIcon } from "@/components/ui/redesign";
import { UnreadBadge } from "@/components/messages/UnreadBadge";
import { LocalErrorBoundary } from "@/components/ui/error-boundary";
import { Logo } from "@/components/brand/Logo";

const ICON_SIZE = 36;
const HEX_POINTS = "26,3 49,16 49,42 26,55 3,42 3,16";

/** Member's own avatar, lime outline (profile-page style). */
function ProfileHex({ me, active }: { me?: User; active: boolean }) {
  const size = ICON_SIZE;
  const height = (size * 58) / 52;
  const clipId = "strip-profile-clip";
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height }}>
      <svg viewBox="0 0 52 58" width={size} height={height} aria-hidden="true" className="absolute inset-0">
        <defs>
          <clipPath id={clipId}>
            <polygon points={HEX_POINTS} />
          </clipPath>
        </defs>
        <polygon points={HEX_POINTS} fill="#151d19" />
        <g clipPath={`url(#${clipId})`}>
          {me?.avatar?.id ? (
            <image href={`/avatars/display/${me.avatar.id}.webp`} x="-2" y="3" width="56" height="56" preserveAspectRatio="xMidYMid slice" />
          ) : me ? (
            <svg x="-2" y="3" width="56" height="56" viewBox="0 0 41 41">
              <path d="M6 41c0-9 6-12 14.5-12s14.5 3 14.5 12z" fill="#e8ecef" />
              <rect x="9" y="7" width="23" height="21" rx="9.5" fill="#e8ecef" />
              <rect x="12" y="12" width="17" height="12" rx="6" fill="#0a0e0c" />
              <path d="M15 19q2.5-4 5 0M21 19q2.5-4 5 0" stroke="var(--blue)" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </svg>
          ) : (
            <text x="26" y="35" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--muted)">…</text>
          )}
        </g>
        {active && (
          <polygon points={HEX_POINTS} fill="none" stroke="var(--blue)" strokeWidth="2.5" strokeLinejoin="round" transform="translate(26 29) scale(1.08) translate(-26 -29)" />
        )}
        <polygon points={HEX_POINTS} fill="none" stroke="var(--profile-lime)" strokeWidth={2} strokeLinejoin="round" />
      </svg>
      {me && me.presence === "online" && (
        <span aria-hidden="true" className="absolute bottom-[-1px] right-[-1px] h-[11px] w-[11px] rounded-full border-[3px]" style={{ background: "var(--blue)", borderColor: "var(--bg)" }} />
      )}
    </span>
  );
}

/** Explore icon for the mobile strip (replaces the old "EX" text). */
function CompassHex({ active }: { active: boolean }) {
  const size = ICON_SIZE;
  const height = (size * 58) / 52;
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height }}>
      <svg viewBox="0 0 52 58" width={size} height={height} aria-hidden="true" className="absolute inset-0">
        <polygon
          points={HEX_POINTS}
          fill={active ? "var(--green)" : "#151d19"}
          stroke={active ? "var(--green)" : "#2c3832"}
          strokeWidth="1.5"
          strokeLinejoin="round"
          transform="translate(26 29) scale(.76) translate(-26 -29)"
        />
        <svg x="14" y="17" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={active ? "var(--bg)" : "var(--blue)"} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="m15 9-2 6-6 2 2-6 6-2Z" />
        </svg>
      </svg>
    </span>
  );
}

export function CommunityStrip({ variant = "desktop" }: { variant?: "desktop" | "mobile" }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const { data: myCommunities } = useQuery({
    queryKey: ["my-communities"],
    queryFn: () => api.myCommunities(),
    });
  const { data: unreadSummary } = useQuery({
    queryKey: ["unread-summary"],
    queryFn: () => api.unreadSummary(),
    staleTime: 30_000,
  });
  // Shared with UserPanel/ProfileView — no extra request.
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const isHub = pathname === "/home" || pathname.startsWith("/dm");
  const isExplore = pathname.startsWith("/explore") || pathname.startsWith("/channels");
  const isProfileActive = pathname === "/profile" || pathname.startsWith("/profile/");
  const openProfile = () => {
    if (isProfileActive) {
      const main = document.querySelector(".main-content");
      if (main) main.scrollTop = 0;
      window.scrollTo({ top: 0 });
      return;
    }
    router.push("/profile");
  };

  return (
    <nav aria-label={copy.unit.titlePlural} className="strip-fixed" data-testid="strip">
      {/* ── Pinned header: Home button ─────────────────────────── */}
      <div className="strip-header flex flex-col items-center pt-3">
        <Link
          href="/home"
          prefetch={false}
          aria-label="Home"
          aria-current={isHub ? "page" : undefined}
          data-testid="strip-icon"
          className="group relative flex h-11 w-11 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
        >
          <Logo
            size={44}
            fitToBounds
            priority
            alt=""
            className="strip-home-logo absolute left-1/2 top-1/2 block -translate-x-1/2 -translate-y-1/2 transition-[filter] group-hover:brightness-110 sm:hidden"
          />
          <Logo
            size={48}
            fitToBounds
            priority
            alt=""
            className="strip-home-logo absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 transition-[filter] group-hover:brightness-110 sm:block"
          />
        </Link>

        <div className="my-2 h-px w-6 shrink-0 bg-border" aria-hidden="true" />
      </div>

      {/* ── Scrollable community icons ─────────────────────────── */}
      <div className="strip-icons flex flex-col items-center gap-1.5">
        {(myCommunities || []).map(c => {
          const href = `/c/${c.slug}`;
          const active = pathname.startsWith(`/c/${c.slug}`);
          const clusterUnread = (unreadSummary?.assets ?? [])
            .filter((entry) => entry.communityId === c.id)
            .reduce((sum, entry) => sum + (entry.unread || 0), 0);
          const clusterMentions = (unreadSummary?.assets ?? [])
            .filter((entry) => entry.communityId === c.id)
            .reduce((sum, entry) => sum + (entry.mentions || 0), 0);
          return (
            <Link
              key={c.id}
              href={href}
              prefetch={false}
              aria-label={c.name}
              aria-current={active ? "page" : undefined}
              data-testid="strip-icon"
              onMouseEnter={() => prefetchIfNeeded(qc, ["community", c.slug], () => api.getCommunity(c.slug))}
              onFocus={() => prefetchIfNeeded(qc, ["community", c.slug], () => api.getCommunity(c.slug))}
              onTouchStart={() => prefetchIfNeeded(qc, ["community", c.slug], () => api.getCommunity(c.slug))}
              className="relative flex h-11 w-11 shrink-0 items-center justify-center"
            >
              <LocalErrorBoundary
                fallback={<ClusterIcon label={c.name ?? ""} initials="" loading="eager" size={ICON_SIZE} />}
              >
                <ClusterIcon
                  label={c.name}
                  initials={c.avatar || getInitials(c.name)}
                  imageSrc={c.iconThumbUrl || c.iconUrl}
                  loading="eager"
                  size={ICON_SIZE}
                />
              </LocalErrorBoundary>
              {active && (
                <span aria-hidden="true" className="pointer-events-none absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-full bg-blue-strong transition-[height] duration-150 group-hover:h-5" />
              )}
              {clusterUnread > 0 && (
                <span className="pointer-events-none absolute bottom-0 right-0">
                  <UnreadBadge unread={clusterUnread} mentions={clusterMentions} size="mobile" ringClassName="ring-bg" />
                </span>
              )}
            </Link>
          );
        })}
      </div>

      {/* ── Pinned footer: Create + Profile (desktop) / Explore (mobile) ── */}
      <div className="strip-footer flex flex-col items-center gap-1.5 pb-3 pt-2">
        <div className="mb-1 h-px w-6 bg-border" aria-hidden="true" />
        <button
          type="button"
          onClick={() => setCreating(true)}
          aria-label={copy.unit.create}
          data-testid="strip-icon"
          className="relative flex h-11 w-11 items-center justify-center"
        >
          <span className="relative flex items-center justify-center" style={{ width: ICON_SIZE, height: ICON_SIZE * 58 / 52 }}>
            <svg viewBox="0 0 52 58" aria-hidden="true" className="absolute inset-0 h-full w-full">
              <polygon points="26,3 49,16 49,42 26,55 3,42 3,16" fill="none" stroke="#38c0ff" strokeDasharray="3 4" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" className="text-[#38c0ff]" />
            </svg>
          </span>
        </button>

        {variant === "desktop" ? (
          <button
            type="button"
            onClick={openProfile}
            aria-label="My profile"
            aria-current={isProfileActive ? "page" : undefined}
            data-testid="strip-icon"
            data-testid-active={isProfileActive ? "true" : undefined}
            className="group relative flex h-11 w-11 items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
          >
            <ProfileHex me={me} active={isProfileActive} />
            {isProfileActive && (
              <span aria-hidden="true" className="pointer-events-none absolute right-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-full bg-blue-strong" />
            )}
            <span
              role="tooltip"
              className="pointer-events-none absolute left-full top-1/2 z-tooltip ml-2 -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-bg-2 px-2 py-1 text-xs text-text opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
            >
              Profile
            </span>
          </button>
        ) : (
          <Link
            href="/explore"
            prefetch={false}
            aria-label="Explore"
            aria-current={isExplore ? "page" : undefined}
            data-testid="strip-icon"
            className="relative flex h-11 w-11 items-center justify-center"
          >
            <CompassHex active={isExplore} />
          </Link>
        )}
      </div>

      <CreateCommunityModal open={creating} onClose={() => setCreating(false)} />
    </nav>
  );
}
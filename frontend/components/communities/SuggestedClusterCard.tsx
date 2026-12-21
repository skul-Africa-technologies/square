"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Share2, Flag, EyeOff } from "lucide-react";
import { api } from "@/lib/api";
import { ClientApiError } from "@/lib/api/errors";
import { useCommunityMembership } from "@/lib/useCommunityMembership";
import { friendlyErrorMessage, showInfoToast, showErrorToast } from "@/lib/errors";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { ClusterIcon } from "@/components/ui/redesign";
import { getInitials } from "@square/shared";
import type { ExploreCommunity } from "@square/shared";
import { compactNumber } from "@/lib/format";

const DISMISSED_KEY = "square:dismissedClusters";

function readDismissed(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeDismissed(next: Set<string>) {
  try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next])); } catch {}
}

export function useDismissedClusters() {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  useEffect(() => {
    setDismissed(readDismissed());
    const onStorage = () => setDismissed(readDismissed());
    window.addEventListener("storage", onStorage);
    window.addEventListener("square:dismissedClusters", onStorage as EventListener);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("square:dismissedClusters", onStorage as EventListener);
    };
  }, []);
  const dismiss = (slug: string) => {
    const next = new Set(readDismissed());
    next.add(slug);
    writeDismissed(next);
    setDismissed(next);
    window.dispatchEvent(new Event("square:dismissedClusters"));
  };
  return { dismissed, dismiss };
}

export function SuggestedClusterCard({ community, onDismissed }: {
  community: ExploreCommunity;
  onDismissed?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("spam");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { dismiss } = useDismissedClusters();
  const previewHref = `/explore/${community.slug}`;
  const openHref = `/c/${community.slug}`;
  const previewLink = typeof window !== "undefined" ? `${window.location.origin}${previewHref}` : previewHref;
  const membership = useCommunityMembership({
    slug: community.slug,
    id: community.id,
    explore: { relation: community.relation, joined: community.joined, role: community.role ?? null },
  });
  const isMember = membership.status === "member";

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const banner = community.bannerUrl;
  const logo = community.iconThumbUrl || community.iconUrl;
  const initials = community.avatar || getInitials(community.name);
  const members = community.memberCount || 0;
  const online = community.onlineCount || 0;
  const description = community.description || community.blurb || "";

  async function share() {
    try {
      await navigator.clipboard.writeText(previewLink);
      showInfoToast("Link copied");
    } catch {
      showErrorToast("Could not copy link");
    }
    setMenuOpen(false);
  }

  function notInterested() {
    dismiss(community.slug);
    onDismissed?.();
    setMenuOpen(false);
  }

  return (
    <article className="group w-full overflow-hidden rounded-2xl border border-[#222c27] bg-[#121a16]">
      <div className="relative">
        <div className="aspect-[3/1] w-full overflow-hidden rounded-t-2xl bg-[#18211c]">
          {banner ? (
            <img
              src={banner}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-4xl font-semibold text-[#7f8c85] opacity-40">
              {community.name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label="More options"
          onClick={() => setMenuOpen((v) => !v)}
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-[#0B0D0B]/55 text-[#F5F7F2] hover:bg-[#0B0D0B]/70"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="absolute -bottom-7 left-3">
          <div className="rounded-full bg-[#121a16] p-1">
            <ClusterIcon label={community.name} initials={initials} imageSrc={logo} size={56} />
          </div>
        </div>
        {menuOpen && (
          <div ref={menuRef} className="absolute right-2 top-11 z-10 w-44 rounded-xl border border-[rgba(255,255,255,0.08)] glass-surface p-1 shadow-lg">
            <button type="button" onClick={share} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#F5F7F2] hover:bg-[#18211c]">
              <Share2 className="h-4 w-4" aria-hidden="true" /> Share cluster
            </button>
            <button type="button" onClick={notInterested} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#F5F7F2] hover:bg-[#18211c]">
              <EyeOff className="h-4 w-4" aria-hidden="true" /> Not interested
            </button>
          </div>
        )}
      </div>

      <div className="px-3 pb-3 pt-9">
        <h3 className="truncate font-heading text-[17px] font-semibold text-[#F5F7F2]" style={{ fontFamily: "var(--font-sora, inherit)" }}>{community.name}</h3>
        {description && <p className="mt-1 line-clamp-2 text-sm text-[#7f8c85]">{description}</p>}
        <div className="mt-2 flex items-center gap-3 text-xs text-[#7f8c85]">
          <span>{compactNumber(members)} members</span>
          {online > 0 && (
            <span className="inline-flex items-center gap-1 text-[#22c55e]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" aria-hidden="true" />
              {compactNumber(online)} online
            </span>
          )}
        </div>
        {isMember ? (
          <Link
            href={openHref}
            className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[#38c0ff] text-sm font-semibold text-[#0B0D0B] hover:bg-[#5ccbff]"
          >
            Open
          </Link>
        ) : (
          <Link
            href={previewHref}
            className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[#38c0ff] text-sm font-semibold text-[#0B0D0B] hover:bg-[#5ccbff]"
          >
            Preview
          </Link>
        )}
      </div>

    </article>
  );
}

export function SuggestedClusterCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#222c27] bg-[#121a16]">
      <div className="aspect-[3/1] w-full animate-pulse bg-[#18211c] opacity-70" />
      <div className="px-3 pb-3 pt-9 space-y-2">
        <div className="h-5 w-2/3 animate-pulse rounded bg-[#18211c]" />
        <div className="h-4 w-full animate-pulse rounded bg-[#18211c]" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-[#18211c]" />
        <div className="h-10 w-full animate-pulse rounded-xl bg-[#18211c]" />
      </div>
    </div>
  );
}

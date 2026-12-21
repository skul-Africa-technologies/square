"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { copy } from "@/lib/copy";
import { UserPanel } from "./UserPanel";
import { ClusterIcon } from "@/components/ui/redesign";
import { UnreadBadge } from "@/components/messages/UnreadBadge";
import { AddAssetDialog } from "@/features/assets/AddAssetDialog";
import { AssetRowActions } from "@/features/assets/AssetRowActions";
import { AssetKindIcon } from "@/features/assets/AssetKindIcon";
import { ASSET_CATEGORY_ORDER, ADD_ASSET_ROLES, assetCategoryLabel, getAssetCatalogEntry, type AssetCategory, type Role } from "@square/shared";
import { plural } from "@square/shared";
import clsx from "clsx";
import { useState } from "react";
import { ChevronDown, LockKeyhole, Plus, Wrench } from "lucide-react";
import { useCommunityMembership } from "@/lib/useCommunityMembership";
import { useClusterAccess } from "@/lib/cluster-access";
import { ClusterBanner } from "@/components/communities/ClusterBanner";

export function AppSidebar() {
  const pathname = usePathname();
  const clusterAccess = useClusterAccess();
  const isPreview = clusterAccess === "preview";
  const router = useRouter();
  const isHome = pathname === "/home";
  const isExplore = pathname === "/explore";
  const communityMatch = pathname.match(/^\/(?:c|explore)\/([^/]+)/);
  const currentCommunitySlug = communityMatch?.[1];
  const isInCommunity = !!currentCommunitySlug;

  const { data: myCommunities } = useQuery({ queryKey: ["my-communities"], queryFn: () => api.myCommunities() });
  const { data: communityDetail } = useQuery({
    queryKey: ["community", currentCommunitySlug],
    queryFn: () => api.getCommunity(currentCommunitySlug!),
    enabled: isInCommunity,
  });
  const { data: unreadSummary } = useQuery({
    queryKey: ["unread-summary"],
    queryFn: () => api.unreadSummary(),
    staleTime: 30_000,
  });

  const membership = useCommunityMembership({
    slug: currentCommunitySlug,
    detail: communityDetail,
  });
  const { data: restrictionData } = useQuery({
    queryKey: ["cluster-restriction", currentCommunitySlug],
    queryFn: () => api.getMyClusterRestriction(currentCommunitySlug!),
    enabled: isPreview && !!currentCommunitySlug,
    staleTime: 30_000,
    retry: false,
  });
  const isBanned = isPreview && restrictionData?.restriction?.restriction === "banned";
  const myRole = communityDetail?.community?.role ?? (membership.status === "member" ? membership.role : null);
  const canAddAsset = myRole ? (ADD_ASSET_ROLES as readonly Role[]).includes(myRole) : false;
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addDialogCategory, setAddDialogCategory] = useState<AssetCategory | undefined>();
  const [communitySettingsOpen, setCommunitySettingsOpen] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  const unreadByAsset = new Map((unreadSummary?.assets ?? []).map((entry) => [entry.assetId, entry]));
  const assets = (communityDetail?.assets || [])
    .filter((asset) => ["chat", "feed", "rules", "events", "list", "board"].includes(asset.kind))
    .map((asset) => {
      const summary = unreadByAsset.get(asset.id);
      if (!summary) return asset;
      return { ...asset, unreadCount: summary.unread, mentions: summary.mentions };
    });
  const assetGroups = ASSET_CATEGORY_ORDER.map((category) => ({
    category,
    assets: assets
      .filter((asset) => getAssetCatalogEntry(asset.catalogKey)?.category === category)
      .sort((a, b) => a.order - b.order),
  })).filter((group) => group.assets.length > 0);

  return (
    <aside className="left-panel-fixed rounded-tl-[16px] overflow-hidden">
      {isHome ? (
        <>
          {/* Fixed nav - Discover/Explore */}
          <nav className="left-panel-nav p-2 space-y-1" aria-label="Home navigation">
            <Link href="/home" prefetch={false} aria-current={isHome ? "page" : undefined} className={clsx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors", isHome ? "bg-surface text-lime" : "text-muted hover:bg-surface hover:text-text")}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
              <span>Discover</span>
            </Link>
            <Link href="/explore" prefetch={false} aria-current={isExplore ? "page" : undefined} className={clsx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors", isExplore ? "bg-surface text-lime" : "text-muted hover:bg-surface hover:text-text")}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m15 9-2 6-6 2 2-6 6-2Z" /></svg>
              <span>Explore</span>
            </Link>
          </nav>
          <div className="border-y my-2 left-panel-nav" />
        </>
      ) : isInCommunity && communityDetail ? (
        <>
          <ClusterBanner bannerUrl={communityDetail.community.bannerUrl} isPreview={isPreview} isDiscoverable={communityDetail.community.isPublic !== false} onBack={() => router.back()} />
          {isPreview && (
            <div className="left-panel-header px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h1 className="truncate font-heading text-[20px] font-bold text-[#F5F7F2]" style={{ fontFamily: "Space Grotesk, sans-serif" }}>{communityDetail.community.name}</h1>
                </div>
                <button type="button" aria-label="More" className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-surface hover:text-text">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                </button>
              </div>
              <p className="mt-1 text-[13px] text-[#7f8c85]" style={{ fontFamily: "Inter, sans-serif" }}>
                {plural(communityDetail.community.memberCount, "member", "members")} • {communityDetail.community.isPublic !== false ? "Discoverable" : "Private"}{communityDetail.community.schoolName ? ` • ${communityDetail.community.schoolName}` : ""}
              </p>
              <div className="mt-3 flex items-center justify-end gap-2">
                <button type="button" aria-label="Share" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#222c27] bg-[#18211c] text-[#F5F7F2]">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
                </button>
                <button type="button" aria-label="Events" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#222c27] bg-[#18211c] text-[#F5F7F2]">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                </button>
              </div>
              {!(isPreview && isBanned) && membership.status === "not-member" && communityDetail.community.isPublic !== false && (
                <button type="button" onClick={() => api.joinCommunity(communityDetail.community.id).then(() => window.location.replace(`/c/${communityDetail.community.slug}`))} className="mt-3 flex h-12 w-full items-center justify-center rounded-xl bg-[#38c0ff] text-sm font-semibold text-[#0B0D0B] disabled:opacity-50">
                  Join cluster
                </button>
              )}
              {isPreview && isBanned && <p className="mt-3 text-sm text-muted">You can&apos;t join this cluster</p>}
              <div className="mt-4 border-t border-[#222c27]" />
            </div>
          )}

          {!isPreview && (
            <>
          {/* Fixed community header */}
          <div className="left-panel-header group flex items-start justify-between gap-2 border-b p-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <ClusterIcon label={communityDetail.community.name} initials={communityDetail.community.avatar} imageSrc={communityDetail.community.iconThumbUrl || communityDetail.community.iconUrl} size={28} />
                <span className="font-heading text-sm font-semibold">{communityDetail.community.name}</span>
                <button type="button" aria-label={`${copy.unit.title} menu`} title={`${copy.unit.title} menu`} className="rounded p-0.5 text-muted hover:bg-surface hover:text-text">
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-1 text-xs text-muted">{plural(communityDetail.community.memberCount, "member", "members")} · {communityDetail.community.schoolName || "FUT Minna"}</div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {canAddAsset && (
                <button
                  type="button"
                  onClick={() => { setAddDialogCategory(undefined); setAddDialogOpen(true); }}
                  title="Add an asset"
                  aria-label="Add an asset"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#38c0ff] opacity-0 transition-opacity hover:bg-surface hover:text-[#5ccbff] focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              {(myRole === "owner" || myRole === "admin") && (
                <button type="button" onClick={() => communityDetail?.community?.slug && router.push(`/c/${communityDetail.community.slug}/settings`)} aria-label={copy.unit.settings} title={copy.unit.settings} className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

            </>
          )}
          {!isPreview && (
            <>
              {membership.status === "not-member" && communityDetail.community.isPublic !== false && (
                <div className="left-panel-header px-4">
                  <button type="button" onClick={() => api.joinCommunity(communityDetail.community.id).then(() => window.location.replace(`/c/${communityDetail.community.slug}`))} className="mx-4 mb-3 rounded-lg bg-[#38c0ff] px-3 py-2 text-sm font-semibold text-[#0B0D0B] hover:bg-[#5ccbff] w-full">
                    Join {communityDetail.community.name}
                  </button>
                </div>
              )}
              {membership.status === "unknown" && communityDetail.community.isPublic !== false && (
                <div className="left-panel-header px-4" aria-hidden="true">
                  <div className="mx-4 mb-3 h-9" />
                </div>
              )}
            </>
          )}

          {/* Scrollable assets list */}
          <div className="left-panel-content min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-4">
            {assetGroups.map(({ category, assets: categoryAssets }) => {
              const isCollapsed = collapsedCategories[category] ?? false;
              return (
                <div key={category} role="group" aria-label={`${assetCategoryLabel(category)} assets`} data-testid="asset-category">
                  <div className="group mt-4 flex items-center justify-between px-3 pb-1">
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${assetCategoryLabel(category)}`}
                      onClick={() => setCollapsedCategories((current) => ({ ...current, [category]: !isCollapsed }))}
                      className="flex min-h-8 min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <ChevronDown className={clsx("h-3 w-3 shrink-0 text-muted transition-transform", isCollapsed && "-rotate-90")} aria-hidden="true" />
                      <span className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">{assetCategoryLabel(category)}</span>
                    </button>
                    {canAddAsset && (
                      <button
                        type="button"
                        onClick={() => { setAddDialogCategory(category); setAddDialogOpen(true); }}
                        title={`Add an asset to ${assetCategoryLabel(category)}`}
                        aria-label={`Add asset to ${assetCategoryLabel(category)}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#38c0ff] opacity-0 transition-opacity hover:bg-surface hover:text-[#5ccbff] focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {!isCollapsed && categoryAssets.map(a => {
                      const href = `/c/${currentCommunitySlug}/${getAssetCatalogEntry(a.catalogKey)?.key}`;
                      const active = pathname === href;
                      const unreadCount = Math.max(0, a.unreadCount || 0);
                      const unread = unreadCount > 0;
                      const locked = a.locked || a.hiddenFromMembers;
                      return (
                        <AssetRowActions key={a.id} asset={a} communitySlug={currentCommunitySlug!} role={myRole || null}>
                          <Link
                            data-testid="asset-row"
                            href={href}
                            prefetch={false}
                            aria-current={active ? "page" : undefined}
                            className={clsx(
                              "group flex h-9 items-center gap-2 px-3 pr-9 text-[15px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-strong",
                            )}
                          >
                            {!isPreview && unread && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-strong" aria-hidden="true" />}
                            <span data-testid="asset-hash" className="inline-flex w-4 shrink-0 items-center justify-center leading-none" style={{ color: "var(--blue)", opacity: 0.6 }} aria-hidden="true"><AssetKindIcon asset={a} size={16} /></span>
                            <span
                              data-testid="asset-name"
                              className={clsx(
                                "min-w-0 flex-1 truncate",
                                active || unread ? "font-semibold" : "font-medium",
                                active ? "text-[#F5F7F2]" : unread ? "text-blue-strong" : "text-blue opacity-80 transition-opacity group-hover:opacity-100",
                              )}
                            >
                              {getAssetCatalogEntry(a.catalogKey)?.name}
                            </span>
                            <span className="ml-auto flex shrink-0 items-center gap-1">
                              {!isPreview && unread && <UnreadBadge unread={unreadCount} mentions={a.mentions || 0} ringClassName="ring-bg-2" />}
                              {locked && <LockKeyhole className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="Read-only" />}
                            </span>
                          </Link>
                        </AssetRowActions>
                      );
                    })}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {/* Fixed header */}
          <div className="left-panel-header flex items-center justify-between gap-2 border-b p-4">
            <div>
              <div className="font-heading text-sm font-semibold">Your {copy.unit.plural}</div>
              <div className="text-[11px] text-muted">Click a {copy.unit.name} on the strip to view its assets</div>
            </div>
            <Link href="/explore" prefetch={false} aria-label={`Explore ${copy.unit.plural}`} className="flex h-8 w-8 items-center justify-center rounded-lg border text-muted hover:border-lime hover:text-lime">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m15 9-2 6-6 2 2-6 6-2Z" /></svg>
            </Link>
          </div>
          {/* Scrollable content */}
          <div className="left-panel-content min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-2">
            {(!myCommunities || myCommunities.length === 0) && (
              <div className="p-2 text-sm text-muted">
                No {copy.unit.plural} yet. <Link href="/explore" prefetch={false} className="text-lime hover:underline">Explore {copy.unit.plural}</Link> to join one.
              </div>
            )}
          </div>
        </>
      )}
      {/* Fixed user panel at bottom */}
      <UserPanel className="left-panel-user-panel" />
      {isInCommunity && addDialogOpen && (
        <AddAssetDialog
          communitySlug={currentCommunitySlug!}
          existing={assets}
          initialCategory={addDialogCategory}
          onClose={() => { setAddDialogOpen(false); setAddDialogCategory(undefined); }}
        />
      )}
    </aside>
  );
}
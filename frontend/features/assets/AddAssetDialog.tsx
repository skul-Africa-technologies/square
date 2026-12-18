"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ASSET_CATEGORY_ORDER, assetCategoryLabel, getAssetCatalogEntry, DEFAULT_ASSETS, ASSET_CATALOG, type Asset, type AssetCategory, type AssetCatalogEntry, type CommunityDetail } from "@square/shared";
import { QueryError } from "@/components/ui/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { copy } from "@/lib/copy";
import { AssetKindIcon, AssetIconPicker, AssetIconGlyph } from "./AssetKindIcon";
import clsx from "clsx";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { ArrowLeft, Check, Plus, X } from "lucide-react";

type MutationContext = { previous?: CommunityDetail; optimisticId?: string };

function normaliseAssetName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-")
    .slice(0, 24);
}

const RESERVED_NAMES = new Set([
  ...DEFAULT_ASSETS.map((asset) => asset.key),
  ...DEFAULT_ASSETS.map((asset) => asset.name),
  ...ASSET_CATALOG.map((asset) => asset.key),
  ...ASSET_CATALOG.map((asset) => asset.name),
  "settings",
  "admin",
  "new",
]);

export function AddAssetDialog({ communitySlug, existing, initialCategory, onClose }: {
  communitySlug: string;
  existing: Asset[];
  initialCategory?: AssetCategory;
  onClose: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const sectionRefs = useRef(new Map<AssetCategory, HTMLElement>());
  const onCloseRef = useRef(onClose);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [optimisticKeys, setOptimisticKeys] = useState<Set<string>>(() => new Set());
  const [lastAdded, setLastAdded] = useState<Asset | null>(null);
  const [highlightedCategory, setHighlightedCategory] = useState<AssetCategory | undefined>(initialCategory);
  const [creatingCustom, setCreatingCustom] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customKind, setCustomKind] = useState<Asset["kind"]>("chat");
  const [customCategory, setCustomCategory] = useState<AssetCategory>("Community");
  const [customIcon, setCustomIcon] = useState<string | null>(null);
  const [customDescription, setCustomDescription] = useState("");
  const [membersCanPost, setMembersCanPost] = useState(false);
  const { data: catalog, isLoading, isError, refetch } = useQuery({
    queryKey: ["asset-catalog"],
    queryFn: () => api.getAssetCatalog(),
  });

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    searchRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ) ?? []);
      if (event.key === "Tab" && focusable.length > 0) {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const focusIsInside = dialogRef.current?.contains(document.activeElement);
        if (!focusIsInside) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (!initialCategory || isLoading || !catalog) return;
    const frame = requestAnimationFrame(() => sectionRefs.current.get(initialCategory)?.scrollIntoView({ block: "start", behavior: "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [catalog, initialCategory, isLoading]);

  const entries = useMemo(() => (catalog || []).filter((entry) => !entry.isDefault), [catalog]);
  const visibleByCategory = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return ASSET_CATEGORY_ORDER.map((category) => ({
      category,
      entries: entries.filter((entry) => {
        const catalogEntry = getAssetCatalogEntry(entry.key);
        if (catalogEntry?.category !== category) return false;
        if (!["chat", "feed", "rules", "events", "list", "board"].includes(entry.kind)) return false;
        return !normalizedQuery || `${entry.name} ${entry.key} ${entry.description}`.toLocaleLowerCase().includes(normalizedQuery);
      }),
    })).filter((group) => group.entries.length > 0);
  }, [entries, query]);
  const addedKeys = new Set([
    ...existing.map((asset) => asset.catalogKey).filter((key): key is string => !!key),
    ...optimisticKeys,
  ]);

  const add = useMutation<Asset, Error, string, MutationContext>({
    mutationFn: (key) => api.addAsset(communitySlug, key),
    onMutate: async (key) => {
      setError(null);
      setOptimisticKeys((keys) => new Set(keys).add(key));
      await queryClient.cancelQueries({ queryKey: ["community", communitySlug] });
      const previous = queryClient.getQueryData<CommunityDetail>(["community", communitySlug]);
      const entry = entries.find((candidate) => candidate.key === key);
      const optimisticId = `optimistic-${communitySlug}-${key}`;
      if (previous && entry && !previous.assets.some((asset) => asset.catalogKey === key)) {
        const optimisticAsset: Asset = {
          id: optimisticId,
          communityId: previous.community.id,
          name: entry.name,
          slug: entry.key,
          description: entry.description,
          kind: entry.kind,
          category: entry.category,
          permissions: entry.permissions,
          isDefault: false,
          catalogKey: entry.key,
          order: previous.assets.length,
          hiddenFromMembers: entry.hiddenFromMembers ?? false,
          mentions: 0,
          locked: !entry.permissions.canPost.includes(previous.community.role || "member"),
          unreadCount: 0,
          lastReadPostId: null,
        };
        queryClient.setQueryData<CommunityDetail>(["community", communitySlug], {
          ...previous,
          assets: [...previous.assets, optimisticAsset],
        });
      }
      return { previous, optimisticId };
    },
    onError: (_cause, key, context) => {
      setOptimisticKeys((keys) => {
        const next = new Set(keys);
        next.delete(key);
        return next;
      });
      if (context?.previous) queryClient.setQueryData(["community", communitySlug], context.previous);
      setError("Could not add that asset. Try again.");
    },
    onSuccess: async (asset, key, context) => {
      setLastAdded(asset);
      queryClient.setQueryData<CommunityDetail>(["community", communitySlug], (current) => {
        if (!current) return current;
        const withoutOptimistic = current.assets.filter((item) => item.id !== context?.optimisticId);
        return {
          ...current,
          assets: withoutOptimistic.some((item) => item.catalogKey === key) ? withoutOptimistic : [...withoutOptimistic, asset],
        };
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community", communitySlug] }),
        queryClient.invalidateQueries({ queryKey: ["community-assets", communitySlug] }),
      ]);
    },
  });

  const addCustom = useMutation({
    mutationFn: () => api.createCommunityAsset(communitySlug, {
      name: customName,
      kind: customKind,
      category: customCategory,
      description: customDescription.trim() || undefined,
      ...(customIcon ? { icon: customIcon } : {}),
      permissions: {
        canRead: ["owner", "admin", "member"],
        canPost: membersCanPost ? ["owner", "admin", "member"] : ["owner", "admin"],
        canPin: ["owner", "admin"],
      },
    }),
    onSuccess: async (asset) => {
      setLastAdded(asset);
      setCreatingCustom(false);
      setCustomName("");
      setCustomIcon(null);
      setCustomDescription("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["community", communitySlug] }),
        queryClient.invalidateQueries({ queryKey: ["community-assets", communitySlug] }),
      ]);
    },
    onError: (cause) => setError(cause.message || "Could not create that asset."),
  });


  const existingNames = useMemo(() => new Set(existing.flatMap((asset) => [asset.slug, asset.name].filter(Boolean).map(normaliseAssetName))), [existing]);
  const customCount = existing.filter((asset) => !asset.isDefault).length;
  const nameError = useMemo(() => {
    if (!creatingCustom) return null;
    if (!customName) return null;
    if (customName.length < 2) return "Name must be at least 2 characters.";
    if (existingNames.has(customName)) return "That asset name is already used in this cluster.";
    if (RESERVED_NAMES.has(customName)) return "That name is reserved.";
    if (customCount >= 20) return "A cluster can have at most 20 custom assets.";
    return null;
  }, [creatingCustom, customName, existingNames, customCount]);
  const canCreateCustom = creatingCustom && customName.length >= 2 && !nameError && !addCustom.isPending;

  const goToAsset = (asset: Asset) => {
    onCloseRef.current();
    router.push(`/c/${communitySlug}/${asset.slug}`);
  };

  return (
    <OverlayPortal>
      <div
        className="flex min-h-0 flex-1 items-end justify-center p-0 sm:items-center sm:p-6"
        role="presentation"
        onMouseDown={(event) => { if (event.target === event.currentTarget) onCloseRef.current(); }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-asset-title"
          className="flex max-h-[85vh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-[16px] border border-border bg-panel shadow-[0_16px_48px_rgba(0,0,0,0.45)] sm:max-h-[90vh] sm:rounded-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              {creatingCustom && (
                <button type="button" onClick={() => setCreatingCustom(false)} aria-label="Back" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <div className="min-w-0">
                <h2 id="add-asset-title" className="font-heading text-lg font-semibold">{creatingCustom ? "Create custom asset" : "Add an asset"}</h2>
                {!creatingCustom && <p className="mt-0.5 text-xs text-muted">Pick a suggestion or create a custom asset.</p>}
              </div>
            </div>
            <button type="button" onClick={() => onCloseRef.current()} aria-label="Close" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {creatingCustom ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
                <label className="block">
                  <span className="flex items-center justify-between text-[13px] font-medium text-text">
                    <span>Name</span>
                    <span className="text-xs text-muted">{customName.length}/24</span>
                  </span>
                  <input
                    type="text"
                    value={customName}
                    onChange={(event) => setCustomName(normaliseAssetName(event.target.value))}
                    maxLength={24}
                    placeholder="flights"
                    aria-label="Asset name"
                    className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3 text-sm text-text outline-none focus:border-[#38c0ff] focus:ring-2 focus:ring-[#38c0ff]/20"
                  />
                  <p className="mt-1 text-xs text-muted">Preview: # {customName || "flights"}</p>
                  {nameError && <p className="mt-1 text-xs text-red-300" role="alert">{nameError}</p>}
                </label>

                <label className="block">
                  <span className="flex items-center justify-between text-[13px] font-medium text-text">
                    <span>Description</span>
                    <span className="text-xs text-muted">{customDescription.length}/80</span>
                  </span>
                  <input
                    type="text"
                    value={customDescription}
                    onChange={(event) => setCustomDescription(event.target.value.slice(0, 80))}
                    maxLength={80}
                    placeholder="Optional description"
                    aria-label="Asset description"
                    className="mt-1 h-10 w-full rounded-[10px] border border-border bg-bg px-3 text-sm text-text outline-none focus:border-[#38c0ff] focus:ring-2 focus:ring-[#38c0ff]/20"
                  />
                </label>

                <div>
                  <span className="block text-[13px] font-medium text-text">Icon</span>
                  <div className="mt-2 flex items-center gap-3">
                    <AssetIconPicker value={customIcon} onChange={setCustomIcon} />
                    <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-border bg-bg text-blue">
                      <AssetIconGlyph value={customIcon ?? "hash"} size={20} />
                    </div>
                  </div>
                </div>

                <div>
                  <span className="block text-[13px] font-medium text-text">Who can post</span>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setMembersCanPost(true)}
                      className={clsx("h-9 rounded-[10px] border px-3 text-sm", membersCanPost ? "border-[#38c0ff] bg-[#38c0ff]/10 text-[#38c0ff]" : "border-border text-muted hover:text-text")}
                    >
                      Everyone
                    </button>
                    <button
                      type="button"
                      onClick={() => setMembersCanPost(false)}
                      className={clsx("h-9 rounded-[10px] border px-3 text-sm", !membersCanPost ? "border-[#38c0ff] bg-[#38c0ff]/10 text-[#38c0ff]" : "border-border text-muted hover:text-text")}
                    >
                      Admins only
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-[13px] font-medium text-text">Sidebar preview</span>
                  <div className="mt-2 flex h-9 items-center gap-2 rounded-lg bg-surface px-3 text-[15px]">
                    <span className="inline-flex w-4 shrink-0 items-center justify-center text-blue opacity-60">
                      <AssetIconGlyph value={customIcon ?? "hash"} size={16} />
                    </span>
                    <span className="truncate text-blue opacity-80"># {customName || "flights"}</span>
                  </div>
                </div>

                {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
              </div>
              <div className="flex items-center justify-between border-t border-border px-4 py-3">
                <button type="button" onClick={() => setCreatingCustom(false)} className="text-sm text-muted hover:text-text">Back</button>
                <button
                  type="button"
                  disabled={!canCreateCustom}
                  onClick={() => addCustom.mutate()}
                  className="inline-flex h-9 items-center justify-center rounded-[10px] bg-[#38c0ff] px-4 text-sm font-semibold text-[#0B0D0B] hover:bg-[#5ccbff] disabled:opacity-40"
                >
                  {addCustom.isPending ? "Creating…" : "Create asset"}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="border-b border-border px-4 py-3">
                <label htmlFor="asset-catalog-search" className="sr-only">Search suggestions</label>
                <input
                  ref={searchRef}
                  id="asset-catalog-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search suggestions"
                  className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm text-text outline-none focus:border-[#38c0ff] focus:ring-2 focus:ring-[#38c0ff]/20"
                />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                <section className="mb-2 rounded-xl border border-border bg-surface p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-medium">Custom asset</h3>
                      <p className="mt-1 text-xs text-muted">Up to 20 custom assets per {copy.unit.name}.</p>
                    </div>
                    <button
                      type="button"
                      disabled={customCount >= 20}
                      onClick={() => setCreatingCustom(true)}
                      className="inline-flex h-9 items-center justify-center rounded-[10px] bg-[#38c0ff] px-3 text-sm font-semibold text-[#0B0D0B] hover:bg-[#5ccbff] disabled:opacity-40"
                    >
                      Create
                    </button>
                  </div>
                </section>

                {isLoading && <div className="space-y-2 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
                {isError && <QueryError message="Could not load asset suggestions." onRetry={() => { void refetch(); }} />}
                {!isLoading && !isError && visibleByCategory.length === 0 && <p className="p-4 text-center text-sm text-muted">No suggestions match your search.</p>}
                {!isError && visibleByCategory.map(({ category, entries: categoryEntries }) => (
                  <section
                    key={category}
                    ref={(element) => { if (element) sectionRefs.current.set(category, element); else sectionRefs.current.delete(category); }}
                    aria-label={assetCategoryLabel(category)}
                    className={clsx("scroll-mt-3 rounded-xl p-2 transition-colors", highlightedCategory === category && "bg-lime-tint ring-1 ring-lime/40")}
                  >
                    <h3 className="px-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-muted">{assetCategoryLabel(category)}</h3>
                    <div className="divide-y divide-border">
                      {categoryEntries.map((entry: AssetCatalogEntry) => {
                        const added = addedKeys.has(entry.key);
                        return (
                          <div key={entry.key} className={clsx("flex items-center gap-3 px-1 py-3", added && "opacity-55")}>
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-bg-2 text-blue">
                              <AssetKindIcon asset={{ catalogKey: entry.key, kind: entry.kind, icon: undefined, slug: entry.key }} size={18} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium">{entry.name}</div>
                              <p className="truncate text-xs text-muted">{entry.description}</p>
                            </div>
                            <button
                              type="button"
                              data-add-asset
                              disabled={added || add.isPending}
                              onClick={() => add.mutate(entry.key)}
                              className={clsx(
                                "inline-flex h-9 shrink-0 items-center justify-center rounded-[10px] px-3 text-xs font-semibold",
                                added
                                  ? "border border-border text-muted"
                                  : "bg-[#38c0ff] text-[#0B0D0B] hover:bg-[#5ccbff] disabled:opacity-40",
                              )}
                            >
                              {added ? <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" aria-hidden="true" />Added</span> : add.isPending && add.variables === entry.key ? "Adding…" : "Add"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
                {error && <p className="p-2 text-xs text-red-300" role="alert">{error}</p>}
              </div>
              <div className="flex justify-end border-t border-border px-4 py-3">
                <button type="button" onClick={() => onCloseRef.current()} className="text-sm text-muted hover:text-text">Done</button>
              </div>
            </>
          )}
        </div>
      </div>
      {lastAdded && (
        <div role="status" className="fixed bottom-20 left-1/2 z-toast flex -translate-x-1/2 items-center gap-4 rounded-xl border border-border bg-surface px-4 py-3 text-sm shadow-xl">
          <span># {lastAdded.name} added</span>
          <button type="button" onClick={() => goToAsset(lastAdded)} className="font-semibold text-[#38c0ff] hover:text-[#5ccbff]">Open</button>
        </div>
      )}
    </OverlayPortal>
  );
}
"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, X } from "lucide-react";
import { api } from "@/lib/api";
import { ClientApiError } from "@/lib/api/errors";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { compactNumber } from "@/lib/format";
import type { ExploreCommunity } from "@square/shared";
import { plural } from "@square/shared";
import { getInitials } from "@square/shared";
import { CreateCommunityModal } from "@/components/shell/CreateCommunityModal";
import { Skeleton } from "@/components/ui/skeleton";
import { setCommunityMembership } from "@/lib/community-membership";
import { useCommunityMembership } from "@/lib/useCommunityMembership";
import clsx from "clsx";
import { copy } from "@/lib/copy";
import { FilterMenu, ClusterIcon } from "@/components/ui/redesign";

const CATEGORIES = ["All", "My school", "Web3", "Web2", "Design", "AI", "Robotics", "Writing"] as const;
type Sort = "top" | "new";
const SCROLL_KEY = "explore:scroll";

export function ExploreView() {
  return (
    <Suspense fallback={<div className="p-6"><Skeleton className="h-10 w-48" /></div>}>
      <ExploreInner />
    </Suspense>
  );
}

function ExploreInner() {
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const category = params.get("category") || "All";
  const sort = (params.get("sort") === "new" ? "new" : "top") as Sort;
  const q = params.get("q") || "";
  const [term, setTerm] = useState(q);
  const [creating, setCreating] = useState(false);
  const [rulesGate, setRulesGate] = useState<ExploreCommunity | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  function setParam(next: Record<string, string | null>) {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (!v || v === "All" || (k === "sort" && v === "top")) sp.delete(k);
      else sp.set(k, v);
    }
    const s = sp.toString();
    router.replace(`/explore${s ? `?${s}` : ""}`, { scroll: false });
  }

  useEffect(() => {
    const t = setTimeout(() => { if (term !== q) setParam({ q: term || null }); }, 300);
    return () => clearTimeout(t);
  }, [term]);

  // Keep the list position when the user comes back from a cluster.
  useEffect(() => {
    const saved = sessionStorage.getItem(SCROLL_KEY);
    if (saved) {
      sessionStorage.removeItem(SCROLL_KEY);
      requestAnimationFrame(() => window.scrollTo(0, Number(saved)));
    }
    return () => sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
  }, []);

  const communities = useInfiniteQuery({
    queryKey: ["explore-communities", category, sort, q],
    queryFn: ({ pageParam }) => api.exploreCommunities({ sort, category, q, cursor: pageParam || undefined }), // PROPOSED
    initialPageParam: "",
    getNextPageParam: last => last.nextCursor || undefined,
    });

  const join = useMutation({
    mutationFn: (c: ExploreCommunity) => api.joinCommunity(c.id), // PROPOSED
    onMutate: async (c) => {
      await qc.cancelQueries({ queryKey: ["explore-communities"] });
      const rollback = setCommunityMembership(qc, { slug: c.slug, id: c.id, community: c }, { status: "member", role: "member" });
      return { rollback };
    },
    onError: (error, c, ctx) => {
      ctx?.rollback?.();
      if (error instanceof ClientApiError && error.code === "RULES_AGREEMENT_REQUIRED") setRulesGate(c);
      else {
        setToast(error instanceof ClientApiError ? error.message : "Could not join");
        setTimeout(() => setToast(null), 2600);
      }
    },
    onSuccess: (data, c, ctx) => {
      const membership = data?.membership;
      const isActive = membership === undefined
        ? data?.ok === true
        : membership !== null && !!membership?.role && (membership.status === "active" || membership.status === "member" || !membership.status);
      if (!isActive) {
        ctx?.rollback?.();
        return;
      }
      setCommunityMembership(qc, { slug: c.slug, id: c.id, community: c }, { status: "member", role: (membership?.role ?? "member") as "member" });
      if (typeof data?.memberCount === "number") {
        qc.setQueriesData({ queryKey: ["explore-communities"] }, (old) => {
          const value = old as { pages?: Array<{ items?: ExploreCommunity[] }> } | undefined;
          if (!value || !Array.isArray(value.pages)) return old;
          let changed = false;
          const pages = value.pages.map((page) => ({
            ...page,
            items: (page.items ?? []).map((item) => {
              if (item.id !== c.id && item.slug !== c.slug) return item;
              changed = true;
              return { ...item, memberCount: data.memberCount };
            }),
          }));
          return changed ? { ...value, pages } : old;
        });
      }
      setToast(`Joined ${c.name}`);
      setTimeout(() => setToast(null), 2600);
      qc.invalidateQueries({ queryKey: ["my-communities"] });
      qc.invalidateQueries({ queryKey: ["communities"] });
      qc.invalidateQueries({ queryKey: ["community", c.slug] });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["explore-communities"] }),
  });

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting && communities.hasNextPage && !communities.isFetchingNextPage) communities.fetchNextPage();
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [communities]);

  const rawItems = communities.data?.pages.flatMap(p => p.items) ?? [];
  const items = q.trim()
    ? rawItems
    : rawItems.filter((c: any) => c.relation !== 'member');
  const allJoined = !q.trim() && rawItems.length > 0 && items.length === 0;
  const noMatch = !communities.isLoading && items.length === 0;

  return (
    <div className="mx-auto w-full max-w-[880px] px-4 pt-4 pb-[calc(7rem+env(safe-area-inset-bottom))] lg:px-6 lg:pt-6">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-semibold">Explore</h1>
          <p className="mt-0.5 truncate text-sm text-muted">Find {copy.unit.plural} across campus.</p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          aria-label={copy.unit.create}
          className="relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#38c0ff] px-3.5 text-sm font-semibold text-[#0B0D0B] before:absolute before:-inset-0.5 before:content-[''] hover:bg-[#5ccbff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38c0ff]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create
        </button>
      </header>

      <div className="mt-4 flex flex-col gap-2 lg:flex-row lg:items-center">
        <label className="block min-w-0 lg:flex-1">
          <span className="sr-only">{copy.unit.searchLabel}</span>
          <span className="flex h-11 items-center gap-2 rounded-xl border bg-bg-2 px-3 focus-within:border-blue-strong">
            <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <input
              value={term}
              onChange={e => setTerm(e.target.value)}
              placeholder={copy.unit.searchPlaceholder}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
            />
            {term && <button type="button" onClick={() => setTerm("")} aria-label="Clear search" className="shrink-0 text-muted hover:text-text">×</button>}
          </span>
        </label>

        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1 lg:w-44 lg:flex-none">
            <FilterMenu value={category} options={[...CATEGORIES]} onChange={value => setParam({ category: value })} className="w-full min-w-0" />
          </div>
          <div className="flex shrink-0 items-center gap-0.5 rounded-xl border bg-surface p-1" role="group" aria-label="Sort">
            {(["top", "new"] as Sort[]).map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setParam({ sort: s })}
                aria-pressed={sort === s}
                className={clsx(
                  "whitespace-nowrap rounded-lg px-3 py-1.5 text-xs",
                  sort === s ? "bg-bg-2 text-text" : "text-muted hover:text-text"
                )}
              >
                {s === "top" ? "Top" : "New"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section aria-labelledby="communities-heading" className="mt-5">
        <div className="mb-2 flex items-baseline gap-2">
          <h2 id="communities-heading" className="font-heading text-sm font-semibold">
            {sort === "top" ? `Top ${copy.unit.plural}` : `New ${copy.unit.plural}`}
          </h2>
          {sort === "top" && <span className="text-xs text-muted">this week</span>}
        </div>
        {communities.isLoading ? (
          <div className="grid gap-3 lg:grid-cols-2">{[0,1,2,3].map(i => <Skeleton key={i} className="h-[76px] rounded-2xl" />)}</div>
        ) : communities.isError && !communities.data ? (
          <div className="rounded-2xl border bg-surface p-6 text-center">
            <p className="text-sm text-muted">Could not load {copy.unit.plural}.</p>
            <button type="button" onClick={() => communities.refetch()} className="mt-3 rounded-lg border px-3 py-1.5 text-sm hover:border-lime hover:text-lime">Retry</button>
          </div>
        ) : noMatch ? (
          <div className="rounded-2xl border bg-surface p-8 text-center">
            {allJoined ? (
              <p className="text-sm text-muted">You've joined every cluster here</p>
            ) : (
              <>
                <p className="text-sm text-muted">No {copy.unit.plural} match{q ? ` “${q}”` : " this filter"}.</p>
                <button type="button" onClick={() => { setTerm(""); setParam({ q: null, category: null }); }} className="mt-3 text-sm text-lime hover:underline">Clear filters</button>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="grid gap-3 lg:grid-cols-2">
              {items.map(c => (
                <ClusterRow
                  key={c.id}
                  c={c}
                  onOpen={() => sessionStorage.setItem(SCROLL_KEY, String(window.scrollY))}
                  onJoin={() => join.mutate(c)}
                  joining={join.isPending && join.variables?.id === c.id}
                />
              ))}
            </div>
            <div ref={sentinel} className="h-1" />
            {communities.isFetchingNextPage && <div className="mt-3 grid gap-3 lg:grid-cols-2">{[0,1,2].map(i => <Skeleton key={i} className="h-[76px] rounded-2xl" />)}</div>}
            {!communities.hasNextPage && items.length > 6 && <p className="mt-4 text-center text-xs text-muted">You're all caught up.</p>}
          </>
        )}
      </section>

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-toast -translate-x-1/2 rounded-full border border-lime/40 bg-surface px-4 py-2 text-sm text-text shadow-xl">
          {toast}
        </div>
      )}

      <CreateCommunityModal open={creating} onClose={() => setCreating(false)} />
      {rulesGate && <RulesGate cluster={rulesGate} onClose={() => setRulesGate(null)} onJoined={(name) => { setRulesGate(null); setToast(`Joined ${name}`); setTimeout(() => setToast(null), 2600); void qc.invalidateQueries({ queryKey: ["explore-communities"] }); void qc.invalidateQueries({ queryKey: ["my-communities"] }); }} />}
    </div>
  );
}

function RulesGate({ cluster, onClose, onJoined }: { cluster: ExploreCommunity; onClose: () => void; onJoined: (name: string) => void }) {
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: ["cluster-rules", cluster.slug], queryFn: () => api.listClusterRules(cluster.slug) });
  const accept = useMutation({
    mutationFn: async () => {
      const version = rules.data?.rulesVersion ?? 0;
      await api.agreeClusterRules(cluster.slug, version);
      return await api.joinCommunity(cluster.slug, version);
    },
    onSuccess: (data) => {
      const membership = data?.membership;
      const isActive = membership === undefined ? data?.ok === true : membership !== null && !!membership?.role;
      if (!isActive) return;
      setCommunityMembership(qc, { slug: cluster.slug, id: cluster.id, community: cluster }, { status: "member", role: (membership?.role ?? "member") as "member" });
      void qc.invalidateQueries({ queryKey: ["my-communities"] });
      void qc.invalidateQueries({ queryKey: ["communities"] });
      void qc.invalidateQueries({ queryKey: ["community", cluster.slug] });
      onJoined(cluster.name);
    },
  });
  return (
    <OverlayPortal>
      <div className="flex min-h-0 flex-1 items-end justify-center bg-black/55 sm:items-center" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="rules-gate-title" className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-[var(--sheet-radius)] border border-border bg-bg-2 pb-[env(safe-area-inset-bottom)] sm:max-w-md sm:rounded-2xl">
          <header className="flex items-center gap-3 border-b border-border px-4 py-3">
            <h2 id="rules-gate-title" className="min-w-0 flex-1 truncate font-heading text-base font-semibold">Accept the rules</h2>
            <button type="button" aria-label="Close" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface"><X className="h-4 w-4" aria-hidden="true" /></button>
          </header>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
            <p className="text-sm text-muted">{cluster.name} requires you to accept its rules before joining.</p>
            {rules.isLoading && <Skeleton className="h-16" />}
            {rules.isError && <p className="text-sm text-red-300">Could not load the rules.</p>}
            {(rules.data?.items ?? []).filter(rule => rule.status === "active").map((rule, index) => (
              <div key={rule.id} className="rounded-xl border border-border bg-[#121a16] p-3">
                <p className="text-sm font-semibold">{index + 1}. {rule.title}</p>
                {rule.description && <p className="mt-1 break-words text-xs text-muted">{rule.description}</p>}
              </div>
            ))}
            {accept.isError && <p className="text-sm text-red-300">Could not join. Try again.</p>}
          </div>
          <footer className="border-t border-border px-4 py-3">
            <button type="button" disabled={accept.isPending || rules.isLoading || rules.isError} onClick={() => accept.mutate()} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-lime px-4 text-sm font-semibold text-bg hover:bg-lime-hover disabled:opacity-50">
              {accept.isPending ? "Joining…" : "Accept and join"}
            </button>
          </footer>
        </section>
      </div>
    </OverlayPortal>
  );
}

function ClusterRow({ c, onOpen, onJoin, joining }: { c: ExploreCommunity; onOpen: () => void; onJoin: () => void; joining: boolean }) {
  const membership = useCommunityMembership({ slug: c.slug, id: c.id, explore: c });
  const href = `/c/${c.slug}/general`;
  return (
    <article className="flex min-w-0 items-center gap-3 rounded-2xl border bg-[#121a16] p-3">
      <Link
        href={href}
        prefetch={false}
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
        aria-label={`Open ${c.name}`}
      >
        <ClusterIcon label={c.name} initials={c.avatar || getInitials(c.name)} imageSrc={c.iconThumbUrl || c.iconUrl} size={56} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{c.name}</h3>
          <p className="truncate text-[11px] text-muted">
            {c.schoolName || "FUT Minna"} · {plural(c.memberCount || 0, "member", "members")}
            <span className="ml-1.5 inline-flex items-center gap-1 align-middle text-[var(--green)] max-[389px]:hidden">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--green)]" aria-hidden="true" />
              {compactNumber(c.onlineCount || 0)} online
            </span>
          </p>
          {(c.description || c.blurb) && <p className="truncate text-[11px] text-muted">{c.description || c.blurb}</p>}
        </div>
      </Link>
      {membership.status === "unknown" ? (
        <span aria-hidden="true" className="h-9 min-w-16 shrink-0" />
      ) : membership.status === "member" ? (
        <Link
          href={href}
          prefetch={false}
          onClick={onOpen}
          className="relative inline-flex h-9 min-w-16 shrink-0 items-center justify-center rounded-xl border px-3 text-xs font-medium text-muted before:absolute before:-inset-1 before:content-[''] hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
        >
          Open
        </Link>
      ) : (
        <button
          type="button"
          onClick={onJoin}
          disabled={joining}
          className="relative inline-flex h-9 min-w-16 shrink-0 items-center justify-center rounded-xl bg-lime px-3 text-xs font-semibold text-bg before:absolute before:-inset-1 before:content-[''] hover:bg-lime-hover disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
        >
          {joining ? "Joining…" : "Join"}
        </button>
      )}
    </article>
  );
}

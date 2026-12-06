"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Username } from "@/components/ui/Username";
import { formatUsername, getInitials, plural, type SearchResult } from "@square/shared";
import { relativeTime, useNow } from "@/lib/time";
import { useBack } from "@/lib/navigation";
import { RobotAvatar, HexBadge } from "@/components/ui/redesign";
import { Badge } from "@/components/ui/badge";
import clsx from "clsx";
import { QueryError } from "@/components/ui/query-error";
import { usePresence } from "@/lib/usePresence";

type Chip = { label: string; types: string[] };
const FILTER_CHIPS: Chip[] = [
  { label: "All", types: ["people", "chats", "communities"] },
  { label: "People", types: ["people"] },
  { label: "Chats", types: ["chats"] },
  { label: "Communities", types: ["communities"] },
];

const RECENT_KEY = "square:recent-searches";
const SCROLL_KEY = "square:search-scroll";

function hrefFor(r: SearchResult): string {
  switch (r.kind) {
    case "person": return `/u/${r.username}`;
    case "dm": return `/dm/${r.id}`;
    case "community": return `/c/${r.slug}/general`;
  }
}

function Highlight({ text, term }: { text: string; term: string }) {
  if (!term) return <>{text}</>;
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-transparent text-blue">{text.slice(i, i + term.length)}</mark>
      {text.slice(i + term.length)}
    </>
  );
}

export function SearchScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const back = useBack("/messages");
  const now = useNow();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState(() => params.get("q") || "");
  const [debounced, setDebounced] = useState(() => params.get("q") || "");
  const [chip, setChip] = useState("All");
  const [index, setIndex] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);

  const types = useMemo(() => FILTER_CHIPS.find(c => c.label === chip)?.types ?? FILTER_CHIPS[0].types, [chip]);
  const term = debounced.trim();

  const focusParam = params.get("focus");
  useEffect(() => {
    try {
      const s = localStorage.getItem(RECENT_KEY);
      if (s) setRecent(JSON.parse(s) as string[]);
    } catch {}
    if (focusParam === "1") inputRef.current?.focus();
  }, [focusParam]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const next = q ? `/search?q=${encodeURIComponent(q)}` : "/search";
    if (`${location.pathname}${location.search}` !== next) router.replace(next, { scroll: false });
  }, [q, router]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const saved = Number(sessionStorage.getItem(SCROLL_KEY) || 0);
    if (saved) el.scrollTop = saved;
  }, [term, chip]);

  const { data: blocked } = useQuery({ queryKey: ["blocked"], queryFn: () => api.listBlocked(), staleTime: 60_000 });
  const blockedNames = useMemo(() => new Set((blocked || []).map(b => b.username)), [blocked]);

  const {
    data: suggested,
    isLoading: suggestedLoading,
    isError: suggestedError,
    refetch: refetchSuggested,
  } = useQuery({
    queryKey: ["search-suggested"],
    queryFn: () => api.searchSuggested(),
    enabled: term.length === 0,
    staleTime: 300_000,
  });

  const peopleSearch = useInfiniteQuery({
    queryKey: ["search", term, "people"],
    queryFn: ({ pageParam, signal }) => api.search(term, {
      type: "people",
      limit: pageParam ? 10 : 3,
      cursor: pageParam,
      signal,
    }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.hasMore ? page.nextCursor ?? undefined : undefined,
    enabled: term.length >= 2 && types.includes("people"),
    placeholderData: keepPreviousData,
    staleTime: 300_000,
  });
  const communitySearch = useInfiniteQuery({
    queryKey: ["search", term, "communities"],
    queryFn: ({ pageParam, signal }) => api.search(term, {
      type: "communities",
      limit: pageParam ? 10 : 3,
      cursor: pageParam,
      signal,
    }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.hasMore ? page.nextCursor ?? undefined : undefined,
    enabled: term.length >= 2 && types.includes("communities"),
    placeholderData: keepPreviousData,
    staleTime: 300_000,
  });
  const chatsSearch = useQuery({
    queryKey: ["search", term, "chats"],
    queryFn: () => api.listConversations(),
    enabled: term.length >= 2 && types.includes("chats"),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const people = (peopleSearch.data?.pages.flatMap((page) => page.items) ?? [])
    .filter((item) => item.kind === "person")
    .map((item) => ({ ...item, rank: item.rank || "nobis" }));
  const communities = (communitySearch.data?.pages.flatMap((page) => page.items) ?? [])
    .filter((item) => item.kind === "community");
  const conversations = chatsSearch.data ?? [];
  const matchingChats = conversations
    .filter((conversation) => !conversation.blocked && conversation.participant.username.toLowerCase().includes(term.toLowerCase()))
    .map((conversation): SearchResult => ({
      kind: "dm",
      id: conversation.id,
      username: conversation.participant.username,
      rank: conversation.participant.rank || "nobis",
      ...(conversation.participant.avatar ? { avatar: conversation.participant.avatar } : {}),
      ...(conversation.lastMessage || conversation.lastMessagePreview
        ? { preview: conversation.lastMessage || conversation.lastMessagePreview }
        : {}),
      ...(conversation.presence ? { presence: conversation.presence } : {}),
    }));
  const [chatLimit, setChatLimit] = useState(3);
  useEffect(() => setChatLimit(3), [term]);
  const isFetching = peopleSearch.isFetching || communitySearch.isFetching || chatsSearch.isFetching;
  const resultsError = (types.includes("people") && peopleSearch.isError) ||
    (types.includes("communities") && communitySearch.isError) ||
    (types.includes("chats") && chatsSearch.isError);
  const refetchResults = () => Promise.all([
    types.includes("people") ? peopleSearch.refetch() : Promise.resolve(undefined),
    types.includes("communities") ? communitySearch.refetch() : Promise.resolve(undefined),
    types.includes("chats") ? chatsSearch.refetch() : Promise.resolve(undefined),
  ]);

  const personIds = useMemo(() => [
    ...(suggested?.people || []),
    ...people,
  ].filter((r) => r.kind === "person" && !blockedNames.has(r.username)).map((r) => r.id), [suggested, people, blockedNames]);
  const presence = usePresence(personIds);

  const groups = useMemo(() => {
    const filteredPeople = people.filter((r) => !blockedNames.has(r.username));
    const filteredCommunities = communities;
    const out: { key: string; title: string; items: SearchResult[]; hasMore: boolean; isLoadingMore: boolean; loadMore: () => void }[] = [];
    const visibleChats = matchingChats.slice(0, chatLimit);
    if (filteredPeople.length) out.push({
      key: "people", title: "People", items: filteredPeople,
      hasMore: peopleSearch.hasNextPage,
      isLoadingMore: peopleSearch.isFetchingNextPage,
      loadMore: () => { void peopleSearch.fetchNextPage(); },
    });
    if (filteredCommunities.length) out.push({
      key: "communities", title: "Communities", items: filteredCommunities,
      hasMore: communitySearch.hasNextPage,
      isLoadingMore: communitySearch.isFetchingNextPage,
      loadMore: () => { void communitySearch.fetchNextPage(); },
    });
    if (visibleChats.length) out.push({
      key: "chats", title: "Chats", items: visibleChats,
      hasMore: matchingChats.length > chatLimit,
      isLoadingMore: false,
      loadMore: () => setChatLimit((limit) => limit + 10),
    });
    return out;
  }, [people, communities, matchingChats, chatLimit, blockedNames, peopleSearch.hasNextPage, peopleSearch.isFetchingNextPage, peopleSearch.fetchNextPage, communitySearch.hasNextPage, communitySearch.isFetchingNextPage, communitySearch.fetchNextPage]);

  const flat = useMemo(() => groups.flatMap(g => g.items), [groups]);
  const total = flat.length;

  useEffect(() => { setIndex(0); }, [term, chip]);

  const pick = useCallback((r: SearchResult) => {
    try {
      const s = localStorage.getItem(RECENT_KEY);
      const arr = s ? (JSON.parse(s) as string[]) : [];
      const value = term || formatUsername(r.kind === "community" ? r.name : r.username);
      const next = [value, ...arr.filter(t => t !== value)].slice(0, 8);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      setRecent(next);
    } catch {}
    router.push(hrefFor(r));
  }, [router, term]);

  const removeRecent = (value: string) => {
    const next = recent.filter(t => t !== value);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch {}
    setRecent(next);
  };
  const clearRecent = () => {
    try { localStorage.removeItem(RECENT_KEY); } catch {}
    setRecent([]);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); back(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); setIndex(i => total ? (i + 1) % total : 0); scrollActive(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setIndex(i => total ? (i - 1 + total) % total : 0); scrollActive(); }
      else if (e.key === "Enter") {
        const target = flat[index];
        if (target) { e.preventDefault(); pick(target); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [back, flat, index, total, pick]);

  const scrollActive = () => {
    const list = listRef.current;
    const active = list?.querySelector(`[data-index="${index}"]`) as HTMLElement | null;
    active?.scrollIntoView({ block: "nearest" });
  };

  const onScroll = () => {
    const el = listRef.current;
    if (el) try { sessionStorage.setItem(SCROLL_KEY, String(el.scrollTop)); } catch {}
    if (document.activeElement === inputRef.current) inputRef.current?.blur();
  };

  const join = async (r: SearchResult) => {
    if (r.kind !== "community") return;
    try { await api.joinCommunity(r.id); } catch {}
    pick(r);
  };

  const renderPerson = (r: SearchResult, i: number) => {
    if (r.kind !== "person") return null;
    const active = i === index;
    const sub = r.schoolName || (r.sharedCommunities ? `${r.sharedCommunities} mutual communities` : "");
    return (
      <li key={`person-${r.id}`}>
        <button
          type="button" role="listitem" data-index={i} aria-selected={active}
          onClick={() => pick(r)}
          className={clsx("flex h-[60px] w-full items-center gap-3 px-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue", active ? "bg-[#18211c]" : "hover:bg-[#18211c]")}
        >
          <RobotAvatar id={r.id} avatar={r.avatar} size={40} online={(presence.data ? presence.data[r.id] : r.presence) === "online"} />
          <span className="min-w-0 flex-1">
            <span className="block min-w-0 truncate text-[15px]"><Username username={r.username} rank={r.rank} size={15} /></span>
            <span className="block truncate text-[13px] text-muted"><Highlight text={sub} term={term} /></span>
          </span>
        </button>
      </li>
    );
  };

  const renderDm = (r: SearchResult, i: number) => {
    if (r.kind !== "dm") return null;
    const active = i === index;
    return (
      <li key={`dm-${r.id}`}>
        <button
          type="button" role="listitem" data-index={i} aria-selected={active}
          onClick={() => pick(r)}
          className={clsx("flex h-[60px] w-full items-center gap-3 px-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue", active ? "bg-[#18211c]" : "hover:bg-[#18211c]")}
        >
          <RobotAvatar id={r.id} avatar={r.avatar} size={40} online={r.presence === "online"} />
          <span className="min-w-0 flex-1">
            <span className="block min-w-0 truncate text-[15px]"><Username username={r.username} rank={r.rank} size={15} /></span>
            <span className="block truncate text-[13px] text-muted"><Highlight text={r.preview || ""} term={term} /></span>
          </span>
          <Badge unread={0} />
        </button>
      </li>
    );
  };

  const renderCommunity = (r: SearchResult, i: number) => {
    if (r.kind !== "community") return null;
    const active = i === index;
    return (
      <li key={`community-${r.id}`}>
        <div
          role="listitem" data-index={i} aria-selected={active} tabIndex={0}
          onClick={() => pick(r)}
          onKeyDown={e => { if (e.key === "Enter") pick(r); }}
          className={clsx("flex h-[60px] w-full cursor-pointer items-center gap-3 px-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue", active ? "bg-[#18211c]" : "hover:bg-[#18211c]")}
        >
          <HexBadge label={r.name} initials={r.avatar || getInitials(r.name)} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold text-text"><Highlight text={r.name} term={term} /></span>
            <span className="block truncate text-[13px] text-muted">{plural(r.memberCount ?? 0, "member", "members")}</span>
          </span>
          {!r.joined && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); void join(r); }}
              className="h-8 shrink-0 rounded-full border border-blue px-3 text-[13px] font-medium text-blue hover:bg-blue/10"
            >
              Join
            </button>
          )}
        </div>
      </li>
    );
  };

  const rowFor = (r: SearchResult, i: number) => r.kind === "person" ? renderPerson(r, i) : r.kind === "dm" ? renderDm(r, i) : renderCommunity(r, i);

  let cursor = 0;
  const section = (title: string, items: SearchResult[], hasMore: boolean, loadingMore: boolean, loadMore: () => void) => (
    <section key={title} className="mt-4">
      <div className="flex items-center justify-between px-4 pb-1">
        <h2 className="text-[12px] font-semibold uppercase tracking-wide text-muted">{title}</h2>
      </div>
      <ul role="list" className="divide-y divide-[#222c27]">
        {items.map(r => { const i = cursor++; return rowFor(r, i); })}
      </ul>
      {hasMore && (
        <div className="px-4 py-2">
          <button type="button" disabled={loadingMore} onClick={loadMore} className="text-[13px] text-muted hover:text-text disabled:opacity-50">
            See more
          </button>
        </div>
      )}
    </section>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[#222c27] bg-bg-2 px-2 md:h-[68px] md:px-4">
        <button
          type="button" onClick={back} aria-label="Back"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#18211c] text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
        </button>
        <div className="relative min-w-0 flex-1 md:mx-auto md:max-w-[640px]">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            ref={inputRef}
            role="searchbox"
            aria-label="Search people, chats and communities"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search people, chats and communities"
            className="h-10 w-full rounded-xl border border-[#222c27] bg-[#18211c] pl-10 pr-10 text-[13px] text-text outline-none placeholder:text-muted focus:border-blue md:h-11"
          />
          {q.length > 0 && (
            <button type="button" onClick={() => { setQ(""); setDebounced(""); inputRef.current?.focus(); }} aria-label="Clear" className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:text-text">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 20L4 4m0 16L16 4" /></svg>
            </button>
          )}
        </div>
      </header>

      <div className="scrollbar-hide flex h-9 shrink-0 items-center gap-2 overflow-x-auto px-4">
        {FILTER_CHIPS.map(c => (
          <button
            key={c.label} type="button" aria-pressed={chip === c.label}
            onClick={() => setChip(c.label)}
            className={clsx("flex h-9 shrink-0 items-center rounded-[18px] border px-3.5 text-[13px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue",
              chip === c.label ? "border-[rgba(56,192,255,.12)] bg-[rgba(56,192,255,.12)] text-blue" : "border-transparent bg-[#18211c] text-muted hover:text-text")}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div ref={listRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-[max(1rem,env(safe-area-inset-bottom))]" role="region" aria-label="Search results">
        {term.length === 0 && (
          <>
            {recent.length > 0 && (
              <section className="mt-4">
                <div className="flex items-center justify-between px-4 pb-1">
                  <h2 className="text-[12px] font-semibold uppercase tracking-wide text-muted">Recent</h2>
                  <button type="button" onClick={clearRecent} className="text-[13px] text-blue hover:underline">Clear</button>
                </div>
                <ul role="list" className="divide-y divide-[#222c27]">
                  {recent.map(t => (
                    <li key={t} className="flex h-[60px] items-center gap-3 px-4 hover:bg-[#18211c]">
                      <button type="button" onClick={() => { setQ(t); setDebounced(t); inputRef.current?.focus(); }} className="min-w-0 flex-1 truncate text-left text-[13px] text-text">{t}</button>
                      <button type="button" onClick={() => removeRecent(t)} aria-label={`Remove ${t}`} className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:text-text">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M20 20L4 4m0 16L16 4" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="mt-4">
              <h2 className="px-4 pb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">Suggested</h2>
              {suggestedLoading ? (
                <div className="space-y-0 px-4 py-2">{[1, 2, 3].map(i => <div key={i} className="mb-2 h-[60px] animate-pulse rounded-lg bg-[#18211c]" />)}</div>
              ) : suggestedError ? (
                <div className="px-4"><QueryError message="Could not load suggestions." onRetry={() => { void refetchSuggested(); }} /></div>
              ) : (
                <>
                  <ul role="list" className="divide-y divide-[#222c27]">
                    {(suggested?.people || []).filter((r) => r.kind === "person" && !blockedNames.has(r.username)).map(r => { const i = cursor++; return rowFor(r, i); })}
                  </ul>
                  <ul role="list" className="divide-y divide-[#222c27]">
                    {(suggested?.communities || []).map(r => { const i = cursor++; return rowFor(r, i); })}
                  </ul>
                </>
              )}
            </section>
          </>
        )}

        {term.length === 1 && (
          <p className="px-4 py-6 text-center text-[13px] text-muted">Keep typing, at least 2 characters</p>
        )}

        {term.length >= 2 && isFetching && total === 0 && (
          <div className="space-y-2 px-4 py-2">{[1, 2, 3, 4].map(i => <div key={i} className="h-[60px] animate-pulse rounded-lg bg-[#18211c]" />)}</div>
        )}

        {term.length >= 2 && resultsError && !isFetching && (
          <div className="px-4 py-2"><QueryError message="Could not load search results." onRetry={() => { void refetchResults(); }} /></div>
        )}

        {term.length >= 2 && !isFetching && !resultsError && total === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <HexBadge label="?" initials="?" size={40} />
            <p className="mt-4 text-[13px] text-text">No results for “{term}”</p>
            <p className="mt-1 text-[13px] text-muted">Try a different name or community.</p>
          </div>
        )}

        {term.length >= 2 && !resultsError && groups.map(g => section(g.title, g.items, g.hasMore, g.isLoadingMore, g.loadMore))}
      </div>
    </div>
  );
}
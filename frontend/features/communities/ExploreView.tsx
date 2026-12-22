"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { copy } from "@/lib/copy";
import { SuggestedClusterCard, useDismissedClusters } from "@/components/communities/SuggestedClusterCard";
import { CreateCommunityModal } from "@/components/shell/CreateCommunityModal";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { showInfoToast, showErrorToast } from "@/lib/errors";
import { Coffee, Handshake, Gamepad2, Code2, GraduationCap, Plus, Link as LinkIcon, ChevronLeft, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

const TEMPLATES = [
  { key: "hangout", name: "Just to hangout", icon: Coffee, blurb: "A private hangout for you and your people, no theme required.", initialName: "Hangout", initialBlurb: "A private hangout for you and your people.", category: "Community" },
  { key: "collaborations", name: "Collaborations", icon: Handshake, blurb: "Work together, share resources and build things as a team.", initialName: "Collaborations", initialBlurb: "Work together, share resources and build things as a team.", category: "Collaboration" },
  { key: "gaming", name: "Gaming", icon: Gamepad2, blurb: "A home for your squad: chat, plan matches and share clips.", initialName: "Gaming squad", initialBlurb: "A home for your squad: chat, plan matches and share clips.", category: "Gaming" },
  { key: "builders", name: "Builders / Web3", icon: Code2, blurb: "Ship projects, share resources and find collaborators.", initialName: "Builders", initialBlurb: "Ship projects, share resources and find collaborators.", category: "Technology" },
  { key: "club", name: "Campus club or department", icon: GraduationCap, blurb: "Announcements, events and guidelines for your members.", initialName: "Campus club", initialBlurb: "Announcements, events and guidelines for your members.", category: "Education" },
];

export function ExploreView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const { dismissed } = useDismissedClusters();
  const [createOpen, setCreateOpen] = useState(false);
  const [template, setTemplate] = useState<string | undefined>(undefined);
  const [templateInitials, setTemplateInitials] = useState<{ name?: string; blurb?: string; category?: string }>({});
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteInput, setInviteInput] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [invitePending, setInvitePending] = useState(false);
  const [category, setCategory] = useState(searchParams.get("category") || "All");
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [searchOpen, setSearchOpen] = useState(!!searchParams.get("q"));

  const CATEGORIES = ["All", "Community", "Education", "Gaming", "Technology", "Collaboration", "Design", "Web3", "Photography", "Science", "Arts", "Sports", "Music", "Business", "Health"];

  useEffect(() => {
    const params = new URLSearchParams();
    if (searchQuery) params.set("q", searchQuery);
    if (category && category !== "All") params.set("category", category);
    const qs = params.toString();
    router.replace(qs ? `/explore?${qs}` : "/explore", { scroll: false });
  }, [searchQuery, category, router]);

  const suggested = useInfiniteQuery({
    queryKey: ["explore", "suggested", searchQuery, category],
    queryFn: ({ pageParam }) => api.exploreCommunities({ q: searchQuery || undefined, category, sort: "top", cursor: (pageParam as string) || undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last as any).nextCursor ?? undefined,
  });

  const items = (suggested.data?.pages ?? []).flatMap((p: any) => p.items ?? []);
  const filtered = items.filter((c: any) => !c.relation || c.relation === "none").filter((c: any) => !dismissed.has(c.slug));

  function openTemplate(t: typeof TEMPLATES[number]) {
    setTemplate(t.key);
    setTemplateInitials({ name: t.initialName, blurb: t.initialBlurb, category: t.category });
    setCreateOpen(true);
  }

  async function submitInvite() {
    setInviteError(null);
    const code = inviteInput.trim().split("/").pop() || "";
    if (!code) { setInviteError("Enter an invite link or code"); return; }
    setInvitePending(true);
    try {
      const preview = await api.previewCommunityInvite(code);
      await api.acceptCommunityInvite(code);
      showInfoToast("Joined");
      router.push(`/c/${preview.community.slug}`);
    } catch (e: any) {
      setInviteError(e?.message || "Could not join");
    } finally {
      setInvitePending(false);
    }
  }

  return (
    <div className="w-full">
      <header className="sticky top-0 z-10 flex h-14 w-full items-center gap-3 border-b border-[#222c27] px-4">
        {!searchOpen ? (
          <>
            <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 backdrop-blur-md text-[#F5F7F2]">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="font-heading text-[20px] font-semibold text-[#F5F7F2]">Explore clusters</h1>
              <p className="truncate text-xs text-[#7f8c85]">Find your people on campus</p>
            </div>
            <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 backdrop-blur-md text-[#F5F7F2]">
              <Search className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        ) : (
          <>
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") { setSearchOpen(false); setSearchQuery(""); } }}
              placeholder="Search clusters"
              aria-label="Search clusters"
              className="min-w-0 flex-1 rounded-full border border-[#222c27] bg-white/10 backdrop-blur-md px-4 py-2 text-sm text-[#F5F7F2] outline-none focus:border-[#38c0ff]"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear search" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 backdrop-blur-md text-[#7f8c85]">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button type="button" onClick={() => { setSearchOpen(false); setSearchQuery(""); }} aria-label="Close search" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 backdrop-blur-md text-[#F5F7F2]">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}
      </header>
      <div className="mx-auto w-full max-w-[720px] px-4 pb-8">
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={cn(
              "shrink-0 rounded-full px-3 py-1 text-xs font-medium transition",
              category === c ? "bg-[#38c0ff] text-[#0B0D0B]" : "bg-[#18211c] text-[#F5F7F2] hover:bg-[#222c27]"
            )}
          >
            {c}
          </button>
        ))}
      </div>

      <h2 className="mt-4 font-heading text-xl font-semibold text-[#F5F7F2]">Create a place for you and your people</h2>
      <p className="mt-1 text-sm text-[#7f8c85]">Clusters are where your campus, class or team hangs out. Make yours and start talking.</p>

      <div className="mt-4 flex gap-3 overflow-x-auto pb-2 scrollbar-hide snap-x">
        {TEMPLATES.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => openTemplate(t)}
              className="flex w-[220px] shrink-0 snap-start flex-col items-center rounded-2xl border border-[#222c27] bg-[#121a16] p-4 text-center transition hover:border-[#38c0ff]/40"
            >
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[#38c0ff]/12 text-[#38c0ff]">
                <Icon className="h-10 w-10" aria-hidden="true" />
              </div>
              <p className="mt-3 font-[Sora] text-[17px] font-semibold text-[#F5F7F2]">{t.name}</p>
              <p className="mt-1 line-clamp-3 text-sm text-[#7f8c85]">{t.blurb}</p>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => { setTemplate(undefined); setTemplateInitials({}); setCreateOpen(true); }}
        className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#38c0ff] text-sm font-semibold text-[#0B0D0B]"
      >
        Create cluster
      </button>
      <button
        type="button"
        onClick={() => setInviteOpen((v) => !v)}
        className="mt-2 inline-flex h-11 w-full items-center justify-center rounded-xl border border-[#222c27] bg-[#18211c] text-sm font-semibold text-[#F5F7F2]"
      >
        I have an invite link
      </button>
      {inviteOpen && (
        <div className="mt-2 rounded-xl border border-[#222c27] bg-[#121a16] p-3">
          <input
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="Paste invite link or code"
            className="w-full rounded-lg border border-[#222c27] bg-[#0B0D0B] px-3 py-2 text-sm text-[#F5F7F2] outline-none"
          />
          {inviteError && <p className="mt-2 text-xs text-red-400">{inviteError}</p>}
          <button
            type="button"
            onClick={submitInvite}
            disabled={invitePending}
            className="mt-2 inline-flex h-9 w-full items-center justify-center rounded-lg bg-[#38c0ff] text-xs font-semibold text-[#0B0D0B] disabled:opacity-50"
          >
            {invitePending ? "Joining…" : "Join"}
          </button>
        </div>
      )}

      <section className="mt-6">
        <h3 className="font-heading text-sm font-semibold text-[#F5F7F2]">Suggested clusters</h3>
        <div className="mt-3 space-y-3">
          {suggested.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-32" />)}
          {!suggested.isLoading && filtered.length === 0 && (
            <p className="text-sm text-[#7f8c85]">{searchQuery ? "No clusters match" : "No clusters to suggest yet"}</p>
          )}
          {filtered.map((c: any) => (
            <SuggestedClusterCard key={c.id} community={c} />
          ))}
        </div>
        {suggested.hasNextPage && (
          <button
            type="button"
            onClick={() => suggested.fetchNextPage()}
            disabled={suggested.isFetchingNextPage}
            className="mt-3 w-full text-center text-xs text-[#7f8c85] hover:text-[#38c0ff]"
          >
            {suggested.isFetchingNextPage ? "Loading…" : "Load more"}
          </button>
        )}
      </section>

      <CreateCommunityModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        initialName={templateInitials.name}
        initialBlurb={templateInitials.blurb}
        initialCategory={templateInitials.category}
        template={template}
      />
      </div>
    </div>
  );
}

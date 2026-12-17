"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { NotificationCardView } from "@/components/messages/NotificationCard";
import { CardArt } from "@/components/messages/CardIllustrations";

export default function AnnouncementsPage() {
  const [cursor, setCursor] = useState<string | null>(null);
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const qc = useQueryClient();
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const { data: page, isLoading } = useQuery({
    queryKey: ["announcements", cursor],
    queryFn: () => api.announcements({ cursor: cursor ?? undefined, limit: 20 }),
  });

  useEffect(() => {
    if (page?.items) {
      setItems((prev) => (cursor ? [...prev, ...(page.items as unknown as Record<string, unknown>[])] : (page.items as unknown as Record<string, unknown>[])));
    }
  }, [page, cursor]);

  const clusters = Array.from(new Set(items.map((i) => String(i.communitySlug ?? "")).filter(Boolean)));
  const filtered = filter === "all" ? items : items.filter((i) => String(i.communitySlug ?? "") === filter);

  // infinite scroll
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && page?.nextCursor) {
        setCursor(page.nextCursor as string);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [page?.nextCursor]);

  return (
    <div className="main-area">
      <header className="main-header flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <h1 className="font-heading text-sm font-semibold tracking-wide">Announcements</h1>
      </header>
      <div className="main-content">
        <div className="page-container">
          <div className="flex items-center gap-3 mb-4">
            <div className="h-12 w-12 shrink-0">
              <CardArt artKey="hero" toneAccent="#B6FF3B" />
            </div>
            <div>
              <h2 className="font-heading text-lg font-semibold">Announcements</h2>
              <p className="text-xs text-muted">Stay in the loop with the latest updates, events and important news across Square.</p>
              <div className="mt-1 h-0.5 w-12 bg-lime" />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mb-4">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium ${filter === "all" ? "bg-lime text-bg" : "hover:bg-surface"}`}
            >
              All
            </button>
            {clusters.map((slug: string) => (
              <button
                key={slug}
                type="button"
                onClick={() => setFilter(slug)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium ${filter === slug ? "bg-lime text-bg" : "hover:bg-surface"}`}
              >
                {slug}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((card: Record<string, unknown>) => (
              <div
                key={String(card.id)}
                onClick={() => {
                  if (card.communitySlug && card.assetSlug) window.location.href = `/c/${String(card.communitySlug)}/${String(card.assetSlug)}?m=${String(card.id)}`;
                }}
                className="cursor-pointer"
              >
                <NotificationCardView
                  card={card.card as never}
                  assetName={String(card.assetName ?? "")}
                  communityName={String(card.communityName ?? "")}
                  communitySlug={String(card.communitySlug ?? "")}
                  authorUsername={String(card.authorUsername ?? "")}
                  authorAvatar={card.authorAvatar as never}
                  rank={String(card.rank ?? "")}
                  createdAt={String(card.createdAt ?? "")}
                  reactions={(card.reactions as never) ?? []}
                  canReact={true}
                  currentUsername={me?.username}
                  mentionsAll={Boolean(card.mentionsAll)}
                  showTail={false}
                  onReact={async (emoji: string) => {
                    const clientId = `react:${String(card.id)}:${me?.id ?? "u"}`;
                    const mine = ((card.reactions as unknown[]) ?? []).find((r: unknown) => (r as { me?: boolean; emoji?: string })?.me && (r as { me?: boolean; emoji?: string })?.emoji === emoji);
                    if (mine) await api.removeMyReaction("asset", String(card.assetId), String(card.id), clientId);
                    else await api.setMyReaction("asset", String(card.assetId), String(card.id), emoji, clientId);
                    qc.invalidateQueries({ queryKey: ["announcements"] });
                  }}
                />
              </div>
            ))}
          </div>

          {isLoading && <p className="text-sm text-muted">Loading…</p>}

          <div ref={sentinelRef} className="h-1" />
        </div>
      </div>
    </div>
  );
}

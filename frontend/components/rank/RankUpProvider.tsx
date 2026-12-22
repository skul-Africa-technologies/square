"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { AVATARS, getRank } from "@square/shared";
import type { RankUpCardProps } from "./RankUpCard";
import type { ComponentType } from "react";

export function RankUpProvider() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: rank } = useQuery({ queryKey: ["my-rank"], queryFn: () => api.getMyRank(), staleTime: 60_000 });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api.me(), staleTime: 60_000 });
  const [cardRank, setCardRank] = useState<string | null>(null);
  const [CardComponent, setCardComponent] = useState<ComponentType<RankUpCardProps> | null>(null);
  const shownRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const preview = params.get("previewRankUp");
    if (preview) {
      void (async () => {
        const mod = await import("./RankUpCard");
        setCardComponent(() => mod.RankUpCard);
        setCardRank(preview);
      })();
      return;
    }
  }, []);

  useEffect(() => {
    if (!rank || shownRef.current) return;
    if (window.location.pathname.startsWith('/dev')) return;
    const previewMode = window.location.search.includes("preview");
    if (previewMode) return;
    const currentPos = rank.position;
    const seenPos = rank.lastCelebratedRank ? (getRank(rank.lastCelebratedRank)?.position ?? 0) : 0;
    if (currentPos <= seenPos) return;

    const show = async () => {
      if (shownRef.current) return;
      shownRef.current = true;
      const mod = await import("./RankUpCard");
      setCardComponent(() => mod.RankUpCard);
      setCardRank(rank.rank);
    };

    const isTyping = () => {
      const el = document.activeElement;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable);
    };

    const attempt = () => {
      if (isTyping()) {
        const el = document.activeElement as HTMLElement | null;
        const onblur = () => {
          el?.removeEventListener("blur", onblur);
          setTimeout(() => void show(), 600);
        };
        el?.addEventListener("blur", onblur);
        return;
      }
      setTimeout(() => void show(), 600);
    };

    const idle = (window as { requestIdleCallback?: (cb: (deadline?: unknown) => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof idle === "function") idle(() => attempt(), { timeout: 1000 });
    else setTimeout(attempt, 600);
  }, [rank]);

  const close = async () => {
    if (cardRank) {
      try {
        await api.markRankSeen();
      } catch {
        // ignore
      }
      await qc.invalidateQueries({ queryKey: ["my-rank"] });
    }
    setCardRank(null);
    shownRef.current = false;
  };

  if (!cardRank || !CardComponent) return null;
  const nextRank = rank?.nextRank ?? null;
  const nextName = nextRank ? (getRank(nextRank)?.name ?? nextRank) : null;
  const unlockedAvatarIds = AVATARS
    .filter((avatar) => avatar.rankRequired === cardRank)
    .map((avatar) => avatar.id);
  return (
    <CardComponent
      rankKey={cardRank}
      username={me?.username ?? "you"}
      avatarUrl={me?.avatar?.url ?? null}
      unlockedAvatarIds={unlockedAvatarIds}
      nextRankName={nextName}
      onChooseAvatar={() => router.push("/settings/avatar")}
      onClose={close}
    />
  );
}

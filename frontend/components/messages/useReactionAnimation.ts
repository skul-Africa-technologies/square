"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactionSummary } from "@square/shared";

export type Burst = { emoji: string; key: number };

export const reactionBurstKeyframes = `
@keyframes reaction-emoji-pop { 0%{transform:scale(1)} 35%{transform:scale(1.38)} 70%{transform:scale(1.08)} 100%{transform:scale(1)} }
@keyframes reaction-count-bounce { 0%{transform:scale(1)} 40%{transform:scale(1.45)} 100%{transform:scale(1)} }
@keyframes reaction-burst-bit { 0%{transform:translate(-50%,-50%) scale(1);opacity:1} 100%{transform:translate(calc(-50% + var(--bx)),calc(-50% + var(--by))) scale(.4);opacity:0} }
@keyframes reaction-reverse-pop { 0%{transform:scale(1)} 40%{transform:scale(.72)} 100%{transform:scale(1)} }
@keyframes reaction-border-pulse { 0%{opacity:1} 100%{opacity:0} }
.reaction-anim-pop { animation: reaction-emoji-pop 600ms ease-out; }
.reaction-anim-count { animation: reaction-count-bounce 400ms ease-out; }
.reaction-anim-reverse { animation: reaction-reverse-pop 400ms ease-out; }
.reaction-anim-pulse { animation: reaction-border-pulse 400ms ease-out; }
@media (prefers-reduced-motion: reduce) {
  .reaction-anim-pop,.reaction-anim-count,.reaction-anim-reverse,.reaction-anim-pulse { animation:none !important; }
}
`;

let activeBursts = 0;

export function useReactionAnimation(reactions?: ReactionSummary[]) {
  const [burst, setBurst] = useState<Burst | null>(null);
  const [popEmoji, setPopEmoji] = useState<string | null>(null);
  const [reverseEmoji, setReverseEmoji] = useState<string | null>(null);
  const [lightCount, setLightCount] = useState<string | null>(null);
  const [pulseEmoji, setPulseEmoji] = useState<string | null>(null);

  const prevMineRef = useRef<Set<string>>(new Set((reactions ?? []).filter((r) => r.me).map((r) => r.emoji)));
  const prevCountsRef = useRef<Map<string, number>>(new Map((reactions ?? []).map((r) => [r.emoji, r.count || 0])));
  const mountedRef = useRef(false);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevMineRef.current = new Set((reactions ?? []).filter((r) => r.me).map((r) => r.emoji));
      prevCountsRef.current = new Map((reactions ?? []).map((r) => [r.emoji, r.count || 0]));
      return;
    }
    const currentMine = new Set((reactions ?? []).filter((r) => r.me).map((r) => r.emoji));
    const added = [...currentMine].find((e) => !prevMineRef.current.has(e));
    const removed = [...prevMineRef.current].find((e) => !currentMine.has(e));
    prevMineRef.current = currentMine;

    if (added) {
      setPopEmoji(added);
      setPulseEmoji(added);
      setLightCount(added);
      if (!reducedMotion() && activeBursts < 3) {
        activeBursts += 1;
        setBurst({ emoji: added, key: Date.now() });
        if (burstTimer.current) clearTimeout(burstTimer.current);
        burstTimer.current = setTimeout(() => {
          setBurst(null);
          activeBursts = Math.max(0, activeBursts - 1);
        }, 700);
      }
      const t = setTimeout(() => {
        setPopEmoji(null);
        setPulseEmoji(null);
        setLightCount(null);
      }, 600);
      return () => clearTimeout(t);
    }

    if (removed) {
      setReverseEmoji(removed);
      setPulseEmoji(removed);
      setLightCount(removed);
      const t = setTimeout(() => {
        setReverseEmoji(null);
        setPulseEmoji(null);
        setLightCount(null);
      }, 400);
      return () => clearTimeout(t);
    }

    // Other users' realtime changes: bounce the changed count only.
    const changed = (reactions ?? []).find((r) => {
      const prev = prevCountsRef.current.get(r.emoji);
      return prev !== undefined && prev !== (r.count || 0);
    });
    if (changed) {
      setLightCount(changed.emoji);
      const t = setTimeout(() => setLightCount(null), 400);
      prevCountsRef.current = new Map((reactions ?? []).map((r) => [r.emoji, r.count || 0]));
      return () => clearTimeout(t);
    }
    prevCountsRef.current = new Map((reactions ?? []).map((r) => [r.emoji, r.count || 0]));
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reactions]);

  useEffect(() => () => {
    if (burstTimer.current) clearTimeout(burstTimer.current);
  }, []);

  return { burst, popEmoji, reverseEmoji, lightCount, pulseEmoji, reducedMotion: reducedMotion() };
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sora, IBM_Plex_Mono } from "next/font/google";
import { getRank, FIRST_RANK, type CardTone, type NotificationCard as NotificationCardData, type ReactionSummary } from "@square/shared";
import clsx from "clsx";
import { FileText, FileSpreadsheet, FileArchive, File, Download, Plus, X } from "lucide-react";
import { Avatar } from "@/components/ui/redesign";
import { Username } from "@/components/ui/Username";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

const sora = Sora({ subsets: ["latin"], weight: ["400", "700"], display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], display: "swap" });

export const CARD_TONES: Record<CardTone, { label: string; tag: string; gradient: string; accent: string; tailFill: string }> = {
  red: { label: "Red", tag: "URGENT", gradient: "linear-gradient(135deg,#d6283b,#9c1128 55%,#520716)", accent: "#d6283b", tailFill: "#820e22" },
  green: { label: "Green", tag: "OPEN", gradient: "linear-gradient(135deg,#12803f,#0a5c2e 55%,#04301a)", accent: "#12803f", tailFill: "#084d27" },
  orange: { label: "Orange", tag: "HEADS UP", gradient: "linear-gradient(135deg,#d9480f,#a8330a 55%,#5c1b06)", accent: "#d9480f", tailFill: "#8d2b09" },
  blue: { label: "Blue", tag: "INFO", gradient: "linear-gradient(135deg,#2a6df0,#1b48b8 55%,#0e2662)", accent: "#2a6df0", tailFill: "#163c9a" },
  purple: { label: "Purple", tag: "NEW", gradient: "linear-gradient(135deg,#7a3ae8,#5321b0 55%,#2a0f5c)", accent: "#7a3ae8", tailFill: "#451b93" },
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function fileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />;
  if (ext === "csv" || ext === "xls" || ext === "xlsx") return <FileSpreadsheet className="h-5 w-5 shrink-0" aria-hidden="true" />;
  if (ext === "zip") return <FileArchive className="h-5 w-5 shrink-0" aria-hidden="true" />;
  return <File className="h-5 w-5 shrink-0" aria-hidden="true" />;
}

function GoldChip() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-[34px] w-11 shrink-0 items-center justify-center rounded-lg"
      style={{
        background: "linear-gradient(145deg,#f6d37a,#d4a017 45%,#a87c0a)",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,.6), inset 0 -1px 0 rgba(0,0,0,.25), 0 2px 6px rgba(0,0,0,.35)",
      }}
    >
      <span className="flex flex-col gap-[3px]" aria-hidden="true">
        <span className="block h-[3px] w-6 rounded-full bg-[#5c4503]/80" />
        <span className="block h-[3px] w-6 rounded-full bg-[#5c4503]/80" />
        <span className="block h-[3px] w-4 rounded-full bg-[#5c4503]/80" />
      </span>
    </span>
  );
}

function WavesIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M6 3.5a14 14 0 0 1 0 17" />
      <path d="M10 6.5a9 9 0 0 1 0 11" />
      <path d="M14 9.5a4.5 4.5 0 0 1 0 5" />
      <circle cx="17.5" cy="12" r="1" fill="rgba(255,255,255,.9)" stroke="none" />
    </svg>
  );
}

const burstKeyframes = `
@keyframes card-emoji-pop { 0%{transform:scale(1) rotate(0)} 35%{transform:scale(1.38) rotate(-8deg)} 70%{transform:scale(1.08) rotate(4deg)} 100%{transform:scale(1) rotate(0)} }
@keyframes card-ring-pulse { 0%{box-shadow:0 0 0 0 rgba(255,255,255,.55)} 100%{box-shadow:0 0 0 14px rgba(255,255,255,0)} }
@keyframes card-count-bounce { 0%{transform:scale(1)} 40%{transform:scale(1.45)} 100%{transform:scale(1)} }
@keyframes card-burst-bit { 0%{transform:translate(-50%,-50%) scale(1);opacity:1} 100%{transform:translate(calc(-50% + var(--bx)),calc(-50% + var(--by))) scale(.4);opacity:0} }
@keyframes card-glow { 0%{box-shadow:0 22px 44px rgba(0,0,0,.55),0 0 0 0 var(--glow-color)} 100%{box-shadow:0 22px 44px rgba(0,0,0,.55),0 0 44px 6px transparent} }
@keyframes card-fade-only { 0%{opacity:.4} 100%{opacity:1} }
@media (prefers-reduced-motion: reduce) {
  .card-anim-pop,.card-anim-ring,.card-anim-burst,.card-anim-count,.card-anim-glow { animation:none !important; }
  .card-anim-fade { animation:card-fade-only 160ms ease-out; }
}
`;

type Burst = { emoji: string; key: number };

function renderCardText(text: string, currentUsername?: string, mentionsAll?: boolean) {
  const usernamePattern = String.raw`[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+(?:-[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+)*`;
  const parts = text.split(new RegExp(`(https?://[^\\s]+|(?<![\\p{L}\\p{N}._%+-])@${usernamePattern})`, "gu"));
  return parts.map((part, index) => {
    const key = `ct-${index}`;
    if (/^https?:\/\/[^\\s]+$/.test(part)) {
      return <a key={key} href={part} target="_blank" rel="noopener noreferrer" className="text-blue underline underline-offset-2 break-all">{part}</a>;
    }
    if (/^@all$/i.test(part)) {
      return mentionsAll
        ? <span key={key} data-testid="mention-all-pill" className="rounded bg-blue-soft px-1 font-semibold text-blue-strong">@all</span>
        : <React.Fragment key={key}>{part}</React.Fragment>;
    }
    if (new RegExp(`^@${usernamePattern}$`, "u").test(part)) {
      const username = part.slice(1);
      return (
        <span key={key} data-testid="mention-pill" className={clsx("rounded bg-blue-soft px-1 text-blue", username.toLowerCase() === (currentUsername ?? "").toLowerCase() && "font-semibold text-blue-strong")}>
          @{username}
        </span>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

export function NotificationCardView({
  card,
  assetName,
  communityName,
  authorUsername,
  authorAvatar,
  rank,
  createdAt,
  reactions,
  canReact,
  onReact,
  onOpenPicker,
  onOpenReactors,
  pickerOpen,
  addButtonRef,
  glow,
  sending,
  currentUsername,
  mentionsAll,
}: {
  card: NotificationCardData;
  assetName?: string;
  communityName?: string;
  authorUsername?: string;
  authorAvatar?: { id: string; url?: string };
  rank?: string;
  createdAt?: string;
  reactions?: ReactionSummary[];
  canReact?: boolean;
  onReact?: (emoji: string) => void;
  onOpenPicker?: () => void;
  onOpenReactors?: (emoji: string) => void;
  pickerOpen?: boolean;
  addButtonRef?: React.RefObject<HTMLButtonElement | null>;
  glow?: boolean;
  sending?: boolean;
  currentUsername?: string;
  mentionsAll?: boolean;
}) {
  const tone = CARD_TONES[card.tone];
  const bodyRef = useRef<HTMLParagraphElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const rankName = getRank(rank ?? "")?.name ?? getRank(FIRST_RANK)!.name;
  const [burst, setBurst] = useState<Burst | null>(null);
  const [glowNow, setGlowNow] = useState(false);
  const glowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [popEmoji, setPopEmoji] = useState<string | null>(null);
  const [lightCount, setLightCount] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ src: string; alt: string } | null>(null);
  const prevMineRef = useRef<Set<string>>(new Set((reactions ?? []).filter(r => r.me).map(r => r.emoji)));
  const mountedRef = useRef(false);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevMineRef.current = new Set((reactions ?? []).filter(r => r.me).map(r => r.emoji));
      return;
    }
    const currentMine = new Set((reactions ?? []).filter(r => r.me).map(r => r.emoji));
    const added = [...currentMine].find(e => !prevMineRef.current.has(e));
    const removed = [...prevMineRef.current].find(e => !currentMine.has(e));
    prevMineRef.current = currentMine;
    if (added && !removed) {
      setPopEmoji(added);
      if (!reducedMotion()) {
        setBurst({ emoji: added, key: Date.now() });
        setGlowNow(true);
        if (glowTimer.current) clearTimeout(glowTimer.current);
        glowTimer.current = setTimeout(() => setGlowNow(false), 760);
        if (burstTimer.current) clearTimeout(burstTimer.current);
        burstTimer.current = setTimeout(() => setBurst(null), 900);
      }
      setLightCount(added);
      const t = setTimeout(() => { setPopEmoji(null); }, 600);
      return () => clearTimeout(t);
    }
    if (removed) return;
    const changed = (reactions ?? []).find(r => !r.me);
    if (changed) {
      setLightCount(changed.emoji);
      const t = setTimeout(() => setLightCount(null), 400);
      return () => clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reactions]);

  useEffect(() => () => { if (burstTimer.current) clearTimeout(burstTimer.current); if (glowTimer.current) clearTimeout(glowTimer.current); }, []);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (expanded) return;
    setHasOverflow(el.scrollHeight > el.clientHeight + 1);
  }, [card.body, expanded]);

  const postedLabel = createdAt
    ? new Date(createdAt).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    : "";

  return (
    <div
      className="ml-auto w-full max-w-[560px] pr-3 relative"
      style={{ filter: (glow || glowNow) && !reducedMotion() ? `drop-shadow(0 0 24px ${tone.accent})` : "drop-shadow(0 22px 44px rgba(0,0,0,.55))", ["--tail-fill" as string]: tone.tailFill }}
      data-tail="top-right"
    >
      <div className="relative w-full">
      <div
        data-testid="notification-card"
        className={clsx(sora.className, "relative w-full p-[18px] text-white sm:p-[22px]", (glow || glowNow) && !reducedMotion() && "card-anim-glow")}
        style={{
          background: tone.gradient,
          borderRadius: "20px 0 20px 20px",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,.30), inset 0 0 0 1px rgba(255,255,255,.14)",
          ["--glow-color" as string]: `${tone.accent}55`,
          ["--tail-fill" as string]: tone.tailFill,
        }}
      >
        <style>{burstKeyframes}</style>
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(118deg, rgba(255,255,255,.06) 0 1px, transparent 1px 11px)" }} />
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(120% 90% at 100% 0%, rgba(255,255,255,.30), transparent 55%), linear-gradient(115deg, transparent 40%, rgba(255,255,255,.10) 50%, transparent 60%)" }} />

        <div className="relative">
          <div className="flex items-start justify-between gap-3">
            <span className="flex items-center gap-2">
              <GoldChip />
              <WavesIcon />
            </span>
            <span
              className={clsx(plexMono.className, "inline-flex items-center gap-1.5 rounded-full border border-white/35 bg-black/30 px-2.5 py-1 text-[11px] font-semibold tracking-[0.22em]")}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,.9)]" aria-hidden="true" />
              {tone.tag}
            </span>
          </div>

          {(assetName || communityName) && (
            <p className={clsx(plexMono.className, "mt-3 text-[12px] font-medium uppercase tracking-[0.16em] text-white/85")} style={{ textShadow: "0 1px 2px rgba(0,0,0,.35)" }}>
              {assetName ? `#${assetName}` : ""}{assetName && communityName ? " · " : ""}{communityName ?? ""}
            </p>
          )}

          <h3 className="mt-1.5 text-[21px] font-bold leading-snug text-white sm:text-[26px]" style={{ textShadow: "0 2px 4px rgba(0,0,0,.30)" }}>
            {card.title}
          </h3>
          <p ref={bodyRef} className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-[1.6] text-white/[0.94] sm:text-[15px]" style={!expanded ? { display: "-webkit-box", WebkitLineClamp: 6, WebkitBoxOrient: "vertical", overflow: "hidden" } : undefined}>
            {renderCardText(card.body, currentUsername, mentionsAll)}
          </p>
          {hasOverflow && (
            <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1 text-[12px] font-semibold text-white/90 underline underline-offset-2 hover:text-white">
              {expanded ? "Show less" : "Show more"}
            </button>
          )}

          {card.attachments.length > 0 && (
            <div className="mt-4 flex max-h-[160px] flex-wrap gap-2 overflow-y-auto">
              {card.attachments.map((att) =>
                att.kind === "image" ? (
                  <button
                    key={att.id}
                    type="button"
                    aria-label={`View ${att.name}`}
                    onClick={() => setViewer({ src: att.displayUrl ?? att.url, alt: att.name })}
                    className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[16px] border border-white/30 sm:h-[84px] sm:w-[84px]"
                  >
                    <img src={att.thumbUrl ?? att.url} alt={att.name} className="h-full w-full object-cover" loading="lazy" />
                  </button>
                ) : (
                  <a
                    key={att.id}
                    href={att.url}
                    download={att.name}
                    className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/30 bg-white/15 px-3 py-2 text-[13px] font-medium text-white backdrop-blur-sm hover:bg-white/25"
                  >
                    {fileIcon(att.name)}
                    <span className="min-w-0 truncate">{att.name}</span>
                    <span className="shrink-0 text-white/70">{formatSize(att.sizeBytes)}</span>
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                ),
              )}
            </div>
          )}

          <div className="my-4 h-px bg-white/[0.24]" aria-hidden="true" />

          <div className="flex items-center justify-end gap-3">
            <span className={clsx(plexMono.className, "shrink-0 text-right text-[10px] uppercase leading-tight tracking-[0.14em] text-white/75")}>
              <span className="block">Posted</span>
              <span className="block normal-case tracking-normal">{postedLabel}</span>
            </span>
          </div>
        </div>
      </div>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute overflow-visible"
        style={{ top: 0, left: "calc(100% - 1px)", width: 12, height: 16 }}
        viewBox="0 0 12 16"
        fill="none"
      >
        <path d="M0 0 H12 C 7 1.5 2 6 0 16 Z" fill="var(--tail-fill)" />
        <path d="M0 0 H12 C 7 1.5 2 6 0 16" fill="none" stroke="var(--tail-fill)" strokeWidth="1" />
      </svg>
      </div>

      <div className="relative mt-2 flex min-h-8 flex-wrap items-center gap-1.5" data-testid="card-reaction-row">
        {(reactions ?? []).map((reaction) => (
          <button
            key={reaction.emoji}
            type="button"
            aria-pressed={reaction.me}
            disabled={!canReact || sending}
            onClick={() => onReact?.(reaction.emoji)}
            onContextMenu={(event) => { event.preventDefault(); onOpenReactors?.(reaction.emoji); }}
            className={clsx(
              "relative flex h-8 items-center gap-1 rounded-full border px-2.5 text-[13px] backdrop-blur-sm transition-colors",
              reaction.me
                ? "border-white/70 bg-white/30 text-white shadow-[0_0_0_1px_rgba(255,255,255,.5)]"
                : "border-white/25 bg-white/10 text-white/90 hover:bg-white/20",
              popEmoji === reaction.emoji && "card-anim-pop",
              popEmoji === reaction.emoji && !reducedMotion() && "card-anim-ring",
            )}
            style={popEmoji === reaction.emoji ? { animation: reducedMotion() ? undefined : "card-emoji-pop 560ms ease-out, card-ring-pulse 650ms ease-out" } : undefined}
          >
            <span className={clsx("text-base leading-none", lightCount === reaction.emoji && "card-anim-count")} style={lightCount === reaction.emoji && !reducedMotion() ? { animation: "card-count-bounce 400ms ease-out" } : undefined}>
              {reaction.emoji}
            </span>
            <span>{reaction.count > 999 ? "999+" : reaction.count}</span>
            {burst && burst.emoji === reaction.emoji && (
              <span key={burst.key} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2">
                {Array.from({ length: 9 }, (_, i) => {
                  const angle = (i / 9) * Math.PI * 2;
                  const distance = 34 + (i % 3) * 10;
                  return (
                    <span
                      key={i}
                      className="card-anim-burst absolute left-0 top-0 text-base"
                      style={{
                        ["--bx" as string]: `${Math.cos(angle) * distance}px`,
                        ["--by" as string]: `${Math.sin(angle) * distance}px`,
                        animation: `card-burst-bit 820ms ease-out ${i * 18}ms both`,
                      }}
                    >
                      {burst.emoji}
                    </span>
                  );
                })}
              </span>
            )}
          </button>
        ))}
        {canReact !== false && (
          <button
            ref={addButtonRef}
            type="button"
            aria-label="Add reaction"
            aria-expanded={!!pickerOpen}
            disabled={sending}
            onClick={() => onOpenPicker?.()}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white/90 backdrop-blur-sm transition-colors hover:bg-white/20"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {viewer && (
        <OverlayPortal>
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4" role="dialog" aria-modal="true" aria-label={viewer.alt} onClick={() => setViewer(null)}>
            <button type="button" aria-label="Close image viewer" className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20" onClick={() => setViewer(null)}>
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <img src={viewer.src} alt={viewer.alt} className="max-h-full max-w-full rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sora, IBM_Plex_Mono } from "next/font/google";
import { getRank, FIRST_RANK, type CardTone, type NotificationCard as NotificationCardData, type ReactionSummary } from "@square/shared";
import { isSafeCardUrl } from "@square/shared";
import clsx from "clsx";
import { FileText, FileSpreadsheet, FileArchive, File, Download, Plus, X, CalendarDays, ArrowRight, Hash, Image as ImageIcon } from "lucide-react";
import { Avatar } from "@/components/ui/redesign";
import { Username } from "@/components/ui/Username";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { CardArt, defaultArtFor } from "./CardIllustrations";

const sora = Sora({ subsets: ["latin"], weight: ["400", "700"], display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], display: "swap" });

export const CARD_TONES: Record<CardTone, { label: string; tag: string; accent: string; highlight: string; dark: string; deep: string; tailFill: string }> = {
  red: { label: "Red", tag: "URGENT", accent: "#ff6b7a", highlight: "#FFB3BB", dark: "#3a0a12", deep: "#1a0508", tailFill: "#820e22" },
  green: { label: "Green", tag: "OPEN", accent: "#B6FF3B", highlight: "#B6FF3B", dark: "#0a2a14", deep: "#04150a", tailFill: "#084d27" },
  orange: { label: "Orange", tag: "HEADS UP", accent: "#FFC247", highlight: "#FFC247", dark: "#3a1a04", deep: "#1a0c02", tailFill: "#8d2b09" },
  blue: { label: "Blue", tag: "INFO", accent: "#38c0ff", highlight: "#B6FF3B", dark: "#0a1a3a", deep: "#040c1a", tailFill: "#163c9a" },
  purple: { label: "Purple", tag: "NEW", accent: "#c084fc", highlight: "#B6FF3B", dark: "#1a0a3a", deep: "#0c041a", tailFill: "#451b93" },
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
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext || "")) return <ImageIcon className="h-5 w-5 shrink-0" aria-hidden="true" />;
  return <File className="h-5 w-5 shrink-0" aria-hidden="true" />;
}

const burstKeyframes = `
@keyframes card-emoji-pop { 0%{transform:scale(1) rotate(0)} 35%{transform:scale(1.38) rotate(-8deg)} 70%{transform:scale(1.08) rotate(4deg)} 100%{transform:scale(1) rotate(0)} }
@keyframes card-ring-pulse { 0%{box-shadow:0 0 0 0 rgba(255,255,255,.55)} 100%{box-shadow:0 0 0 14px rgba(255,255,255,0)} }
@keyframes card-count-bounce { 0%{transform:scale(1)} 40%{transform:scale(1.45)} 100%{transform:scale(1)} }
@keyframes card-burst-bit { 0%{transform:translate(-50%,-50%) scale(1);opacity:1} 100%{transform:translate(calc(-50% + var(--bx)),calc(-50% + var(--by))) scale(.4);opacity:0} }
@keyframes card-float { 0%{transform:translateY(0)} 50%{transform:translateY(-8px)} 100%{transform:translateY(0)} }
@keyframes card-fade-only { 0%{opacity:.4} 100%{opacity:1} }
@media (prefers-reduced-motion: reduce) {
  .card-anim-pop,.card-anim-ring,.card-anim-burst,.card-anim-count,.card-float-anim { animation:none !important; }
  .card-anim-fade { animation:card-fade-only 160ms ease-out; }
}
`;

type Burst = { emoji: string; key: number };

function renderTitle(title: string, highlightColor: string) {
  const asterisks = title.match(/\*/g) || [];
  if (asterisks.length % 2 !== 0) return title;
  if (/\*\*/.test(title)) return title;
  const parts = title.split(/(\*[^*]+\*)/g);
  return parts.map((part, index) => {
    if (/^\*[^*]+\*$/.test(part)) {
      return (
        <span key={`t-${index}`} style={{ color: highlightColor }} className="font-bold">
          {part.slice(1, -1)}
        </span>
      );
    }
    return <React.Fragment key={`t-${index}`}>{part}</React.Fragment>;
  });
}

function renderCardText(text: string, currentUsername?: string, mentionsAll?: boolean, communitySlug?: string) {
  const usernamePattern = String.raw`[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+(?:-[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+)*`;
  const parts = text.split(new RegExp(`(https?://[^\\s]+|(?<![\\p{L}\\p{N}._%+-])@${usernamePattern}|#[A-Za-z0-9_-]+)`, "gu"));
  return parts.map((part, index) => {
    const key = `ct-${index}`;
    if (/^https?:\/\/[^\s]+$/.test(part)) {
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
    if (/^#[A-Za-z0-9_-]+$/.test(part)) {
      return <span key={key} className="text-lime underline underline-offset-2">{part}</span>;
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

export function NotificationCardView({
  card,
  assetName,
  communityName,
  communitySlug,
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
  showTail = true,
}: {
  card: NotificationCardData;
  assetName?: string;
  communityName?: string;
  communitySlug?: string;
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
  showTail?: boolean;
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
  const [showAllAttachments, setShowAllAttachments] = useState(false);
  const artRef = useRef<HTMLDivElement | null>(null);
  const [artVisible, setArtVisible] = useState(false);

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

  useEffect(() => {
    const el = artRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setArtVisible(true); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => setArtVisible(e.isIntersecting));
    }, { threshold: 0.1 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const postedLabel = createdAt
    ? new Date(createdAt).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).toUpperCase()
    : "";
  // format "14 DEC · 23:44"
  const datePill = createdAt
    ? (() => {
        const d = new Date(createdAt);
        const day = d.getDate();
        const mon = d.toLocaleString([], { month: "short" }).toUpperCase();
        const time = d.toLocaleString([], { hour: "2-digit", minute: "2-digit", hour12: false });
        return `${day} ${mon} · ${time}`;
      })()
    : "";

  const artKey = card.art || defaultArtFor(card.tone, undefined);
  const attachments = card.attachments || [];
  const visibleAttachments = showAllAttachments ? attachments : attachments.slice(0, 1);
  const moreCount = attachments.length - 1;

  const host = card.ctaUrl && !card.ctaUrl.startsWith("/") ? (() => { try { return new URL(card.ctaUrl!).host; } catch { return ""; } })() : "";

  return (
    <div
      className="ml-auto w-full max-w-[560px] pr-3 relative"
      style={{ filter: (glow || glowNow) && !reducedMotion() ? `drop-shadow(0 0 24px ${tone.accent})` : "drop-shadow(0 22px 44px rgba(0,0,0,.55))", ["--tail-fill" as string]: tone.tailFill }}
      data-tail="top-right"
    >
      <div className="relative w-full" style={{ contain: "layout paint" }}>
        <div
          data-testid="notification-card"
          className={clsx(sora.className, "relative w-full overflow-hidden p-[18px] text-white sm:p-[22px]")}
          style={{
            background: `linear-gradient(135deg, ${tone.dark} 0%, ${tone.deep} 55%, #0b0d0b 100%)`,
            borderRadius: showTail ? "20px 0 20px 20px" : "28px",
            border: `1px solid ${tone.accent}8c`,
            boxShadow: `0 0 24px ${tone.accent}33, inset 0 1px 0 rgba(255,255,255,.18)`,
            ["--glow-color" as string]: `${tone.accent}55`,
            ["--tail-fill" as string]: tone.tailFill,
          }}
        >
          <style>{burstKeyframes}</style>
          {/* radial glow behind illustration */}
          <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full" style={{ background: `radial-gradient(circle, ${tone.accent}44 0%, transparent 70%)` }} />
          {/* diagonal sheen */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(118deg, rgba(255,255,255,.04) 0 1px, transparent 1px 11px)" }} />
          <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(115deg, transparent 40%, rgba(255,255,255,.06) 50%, transparent 60%)" }} />

          {/* top row */}
          <div className="relative flex items-start justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-2 py-1.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10">
                <Hash className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className={clsx(plexMono.className, "text-[11px] font-semibold uppercase tracking-[0.16em] text-white/90")}>
                {assetName ? `#${assetName.toUpperCase().replace(/\s+/g, "-")}` : "#CARD"}
                {communityName ? ` · ${communityName.toUpperCase()}` : ""}
              </span>
            </span>
            <span
              className={clsx(plexMono.className, "inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-black/30 px-2.5 py-1 text-[11px] font-semibold tracking-[0.22em]")}
              style={{ color: tone.accent }}
            >
              <span className="h-1.5 w-1.5 rounded-full shadow-[0_0_6px_currentColor]" style={{ background: tone.accent }} aria-hidden="true" />
              {tone.tag}
            </span>
          </div>

          <div className="relative mt-4 flex gap-4">
            {/* text column */}
            <div className="min-w-0 flex-1" style={{ maxWidth: "62%" }}>
              <h3 className={clsx(sora.className, "text-[22px] font-bold leading-tight text-white sm:text-[28px]")} style={{ textShadow: "0 2px 4px rgba(0,0,0,.30)" }}>
                {renderTitle(card.title, tone.highlight)}
              </h3>
              <p ref={bodyRef} className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-[1.6] text-white/90 sm:text-[15px]" style={!expanded ? { display: "-webkit-box", WebkitLineClamp: 6, WebkitBoxOrient: "vertical", overflow: "hidden" } : undefined}>
                {renderCardText(card.body, currentUsername, mentionsAll)}
              </p>
              {hasOverflow && (
                <button type="button" onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }} className="mt-1 text-[12px] font-semibold text-white/90 underline underline-offset-2 hover:text-white">
                  {expanded ? "Show less" : "Show more"}
                </button>
              )}

              {attachments.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {visibleAttachments.map((att) =>
                    att.kind === "image" ? (
                      <button
                        key={att.id}
                        type="button"
                        aria-label={`View ${att.name}`}
                        onClick={() => setViewer({ src: att.displayUrl ?? att.url, alt: att.name })}
                        className="inline-flex max-w-full items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-2 py-1.5 hover:bg-white/20"
                      >
                        <img src={att.thumbUrl ?? att.url} alt={att.name} className="h-8 w-8 rounded-md object-cover" loading="lazy" />
                        <span className="min-w-0 truncate text-[12px] text-white">{att.name}</span>
                        <span className="shrink-0 text-[11px] text-white/70">{formatSize(att.sizeBytes)}</span>
                      </button>
                    ) : (
                      <a
                        key={att.id}
                        href={att.url}
                        download={att.name}
                        className="inline-flex max-w-full items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-3 py-2 text-[13px] font-medium text-white hover:bg-white/20"
                      >
                        {fileIcon(att.name)}
                        <span className="min-w-0 truncate">{att.name}</span>
                        <span className="shrink-0 text-white/70">{formatSize(att.sizeBytes)}</span>
                        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </a>
                    ),
                  )}
                  {!showAllAttachments && moreCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllAttachments(true)}
                      className="inline-flex items-center rounded-xl border border-white/30 bg-white/10 px-3 py-2 text-[13px] font-medium text-white hover:bg-white/20"
                    >
                      +{moreCount} more
                    </button>
                  )}
                </div>
              )}

              {card.ctaLabel && card.ctaUrl && isSafeCardUrl(card.ctaUrl) && (
                <div className="mt-3">
                  {card.ctaUrl.startsWith("/") ? (
                    <Link
                      href={card.ctaUrl}
                      className="inline-flex items-center gap-2 rounded-full bg-lime px-4 py-2 text-[13px] font-semibold text-black hover:opacity-90"
                    >
                      {card.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  ) : (
                    <a
                      href={card.ctaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={host}
                      className="inline-flex items-center gap-2 rounded-full bg-lime px-4 py-2 text-[13px] font-semibold text-black hover:opacity-90"
                    >
                      {card.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* illustration */}
            <div
              ref={artRef}
              className="relative hidden w-[38%] shrink-0 items-center justify-center sm:flex"
              style={{ minHeight: 140 }}
            >
              <div
                className={clsx("h-32 w-32 sm:h-40 sm:w-40", artVisible && !reducedMotion() && "card-float-anim")}
                style={artVisible && !reducedMotion() ? { animation: "card-float 6s ease-in-out infinite" } : undefined}
              >
                <CardArt artKey={artKey} toneAccent={tone.accent} />
              </div>
            </div>
          </div>

          {/* mobile illustration bottom-right */}
          <div className="pointer-events-none absolute bottom-2 right-2 h-24 w-24 sm:hidden" style={{ opacity: 0.9 }}>
            <CardArt artKey={artKey} toneAccent={tone.accent} />
          </div>

          {/* footer */}
          <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" data-testid="card-reaction-row">
              {(reactions ?? []).map((reaction) => (
                <button
                  key={reaction.emoji}
                  type="button"
                  aria-pressed={reaction.me}
                  disabled={!canReact || sending}
                  onClick={(e) => { e.stopPropagation(); onReact?.(reaction.emoji); }}
                  onContextMenu={(event) => { event.preventDefault(); onOpenReactors?.(reaction.emoji); }}
                  className={clsx(
                    "relative flex h-8 items-center gap-1 rounded-full border px-2.5 text-[13px] backdrop-blur-sm transition-colors",
                    reaction.me
                      ? "border-white/70 bg-white/30 text-white shadow-[0_0_0_1px_rgba(255,255,255,.5)] ring-2 ring-white/40"
                      : "border-white/25 bg-white/10 text-white/90 hover:bg-white/20",
                    popEmoji === reaction.emoji && "card-anim-pop",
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
                  onClick={(e) => { e.stopPropagation(); onOpenPicker?.(); }}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white/90 backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <span className={clsx(plexMono.className, "inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/30 px-3 py-1.5 text-[11px] tracking-[0.14em] text-white/80")}>
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {datePill}
            </span>
          </div>
        </div>

        {showTail && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute overflow-visible"
            style={{ top: 0, left: "calc(100% - 1px)", width: 12, height: 16 }}
            viewBox="0 0 12 16"
            fill="none"
          >
            <path d="M0 0 H12 C 7 1.5 2 6 0 16 Z" fill="var(--tail-fill)" />
          </svg>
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
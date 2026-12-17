"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sora } from "next/font/google";
import { getRank, FIRST_RANK, type CardTone, type NotificationCard as NotificationCardData, type ReactionSummary } from "@square/shared";
import { isSafeCardUrl } from "@square/shared";
import clsx from "clsx";
import { ArrowRight, Download, File, FileArchive, FileSpreadsheet, FileText, Image as ImageIcon, Plus, X } from "lucide-react";
import { Avatar } from "@/components/ui/redesign";
import { Username } from "@/components/ui/Username";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { useReactionAnimation } from "./useReactionAnimation";
import { ASSET_ICON_OPTIONS } from "@/features/assets/AssetKindIcon";

const sora = Sora({ subsets: ["latin"], weight: ["400", "600", "700"], display: "swap" });

export const CARD_TONES: Record<CardTone, { label: string; tag: string; accent: string; highlight: string }> = {
  red: { label: "Red", tag: "URGENT", accent: "#FF5C6C", highlight: "#FF9AA6" },
  green: { label: "Green", tag: "OPEN", accent: "#7BE05A", highlight: "#A8F08A" },
  orange: { label: "Orange", tag: "HEADS UP", accent: "#FFB02E", highlight: "#FFD07A" },
  blue: { label: "Blue", tag: "INFO", accent: "#38C0FF", highlight: "#8FDFFF" },
  purple: { label: "Purple", tag: "NEW", accent: "#A78BFA", highlight: "#D1B3FF" },
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function fileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (ext === "csv" || ext === "xls" || ext === "xlsx") return <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (ext === "zip") return <FileArchive className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext || "")) return <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />;
  return <File className="h-4 w-4 shrink-0" aria-hidden="true" />;
}

function CardIcon({ value, size = 16, color }: { value?: string | null; size?: number; color: string }) {
  if (value?.startsWith("emoji:")) {
    return <span style={{ fontSize: size, lineHeight: 1 }} aria-hidden="true">{value.slice(6)}</span>;
  }
  if (value?.startsWith("lucide:")) {
    const name = value.slice(7);
    const option = ASSET_ICON_OPTIONS.find((item) => item.iconName === name);
    if (option) {
      const Icon = option.Icon;
      return <Icon style={{ width: size, height: size, color }} aria-hidden="true" />;
    }
  }
  const Icon = ASSET_ICON_OPTIONS.find((item) => item.key === "megaphone")!.Icon;
  return <Icon style={{ width: size, height: size, color }} aria-hidden="true" />;
}

const burstKeyframes = `
@keyframes card-emoji-pop { 0%{transform:scale(1)} 35%{transform:scale(1.38)} 70%{transform:scale(1.08)} 100%{transform:scale(1)} }
@keyframes card-count-bounce { 0%{transform:scale(1)} 40%{transform:scale(1.45)} 100%{transform:scale(1)} }
@keyframes card-burst-bit { 0%{transform:translate(-50%,-50%) scale(1);opacity:1} 100%{transform:translate(calc(-50% + var(--bx)),calc(-50% + var(--by))) scale(.4);opacity:0} }
@media (prefers-reduced-motion: reduce) {
  .card-anim-pop,.card-anim-count { animation:none !important; }
}
`;


function renderTitle(title: string, highlightColor: string) {
  const asterisks = title.match(/\*/g) || [];
  if (asterisks.length % 2 !== 0) return title;
  if (/\*\*/.test(title)) return title;
  const parts = title.split(/(\*[^*]+\*)/g);
  return parts.map((part, index) => {
    if (/^\*[^*]+\*$/.test(part)) {
      return (
        <span key={`t-${index}`} style={{ color: highlightColor }} className="font-semibold">
          {part.slice(1, -1)}
        </span>
      );
    }
    return <React.Fragment key={`t-${index}`}>{part}</React.Fragment>;
  });
}

function renderCardText(text: string, currentUsername?: string, mentionsAll?: boolean) {
  const usernamePattern = String.raw`[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+(?:-[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+)*`;
  const parts = text.split(new RegExp(`(https?://[^\\s]+|(?<![\\p{L}\\p{N}._%+-])@${usernamePattern}|#[A-Za-z0-9_-]+)`, "gu"));
  return parts.map((part, index) => {
    const key = `ct-${index}`;
    if (/^https?:\/\/[^\s]+$/.test(part)) {
      return <a key={key} href={part} target="_blank" rel="noopener noreferrer" className="text-[#38C0FF] underline underline-offset-2 break-all">{part}</a>;
    }
    if (/^@all$/i.test(part)) {
      return mentionsAll
        ? <span key={key} className="rounded bg-[#38C0FF]/15 px-1 font-semibold text-[#38C0FF]">@all</span>
        : <React.Fragment key={key}>{part}</React.Fragment>;
    }
    if (new RegExp(`^@${usernamePattern}$`, "u").test(part)) {
      const username = part.slice(1);
      return (
        <span key={key} className={clsx("rounded bg-[#38C0FF]/15 px-1 text-[#38C0FF]", username.toLowerCase() === (currentUsername ?? "").toLowerCase() && "font-semibold")}>
          @{username}
        </span>
      );
    }
    if (/^#[A-Za-z0-9_-]+$/.test(part)) {
      return <span key={key} className="text-[#B6FF3B] underline underline-offset-2">{part}</span>;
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
  showDate,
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
  showDate?: boolean;
}) {
  const tone = CARD_TONES[card.tone];
  const bodyRef = useRef<HTMLParagraphElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const rankName = getRank(rank ?? "")?.name ?? getRank(FIRST_RANK)!.name;
  const [viewer, setViewer] = useState<{ src: string; alt: string } | null>(null);
  const [showAllAttachments, setShowAllAttachments] = useState(false);
  const { burst, popEmoji, lightCount, reducedMotion } = useReactionAnimation(reactions);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (expanded) return;
    setHasOverflow(el.scrollHeight > el.clientHeight + 1);
  }, [card.body, expanded]);

  const attachments = card.attachments || [];
  const visibleAttachments = showAllAttachments ? attachments : attachments.slice(0, 2);
  const moreCount = attachments.length - 2;

  const host = card.ctaUrl && !card.ctaUrl.startsWith("/") ? (() => { try { return new URL(card.ctaUrl!).host; } catch { return ""; } })() : "";

  const surface = `color-mix(in srgb, #101410, ${tone.accent} 10%)`;
  const border = `${tone.accent}59`;
  const dateText = createdAt
    ? (() => {
        const d = new Date(createdAt);
        const day = d.getDate();
        const mon = d.toLocaleString([], { month: "short" }).toUpperCase();
        const time = d.toLocaleString([], { hour: "2-digit", minute: "2-digit", hour12: false });
        return `${day} ${mon} · ${time}`;
      })()
    : "";
  const showDateResolved = showDate ?? !showTail;

  return (
    <div className="ml-auto w-full max-w-[480px] pr-3 relative" data-tail="top-right">
      <div className="relative w-full" style={{ contain: "layout paint" }}>
        <div
          data-testid="notification-card"
          className={clsx(sora.className, "relative w-full overflow-hidden p-3 text-[#F5F7F2] sm:p-4")}
          style={{
            background: surface,
            borderRadius: showTail ? "20px 0 20px 20px" : "20px",
            border: `1px solid ${border}`,
            ["--tail-fill" as string]: surface,
          }}
        >
          <div className="absolute left-0 top-0 bottom-0 w-1 rounded-l-[20px]" style={{ background: tone.accent }} aria-hidden="true" />

          <div className="relative flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ background: `${tone.accent}2e` }}>
                <CardIcon value={card.icon} size={16} color={tone.accent} />
              </span>
              <span className="truncate text-[13px] font-medium text-[#F5F7F2]">
                #{assetName || "channel"}
              </span>
            </div>
            <span
              className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em]"
              style={{ background: `${tone.accent}29`, color: tone.accent }}
            >
              {tone.tag}
            </span>
          </div>

          <h3 className="relative mt-2 line-clamp-2 text-[17px] font-semibold leading-tight text-[#F5F7F2]">
            {renderTitle(card.title, tone.highlight)}
          </h3>

          <p
            ref={bodyRef}
            className="relative mt-1.5 line-clamp-4 text-[14px] leading-[1.45] text-[#F5F7F2]/90 sm:line-clamp-5"
          >
            {renderCardText(card.body, currentUsername, mentionsAll)}
          </p>
          {hasOverflow && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }}
              className="relative mt-1 text-[12px] font-semibold text-[#7f8c85] underline underline-offset-2 hover:text-[#F5F7F2]"
            >
              {expanded ? "Show less" : "Show more"}
            </button>
          )}

          {attachments.length > 0 && (
            <div className="relative mt-2 flex flex-wrap items-center gap-2">
              {visibleAttachments.map((att) =>
                att.kind === "image" ? (
                  <button
                    key={att.id}
                    type="button"
                    aria-label={`View ${att.name}`}
                    onClick={() => setViewer({ src: att.displayUrl ?? att.url, alt: att.name })}
                    className="inline-flex h-9 max-w-full items-center gap-2 rounded-lg border border-[#222c27] bg-[#18211c] px-2 hover:bg-[#121a16]"
                  >
                    <img src={att.thumbUrl ?? att.url} alt={att.name} className="h-7 w-7 rounded-md object-cover" loading="lazy" />
                    <span className="min-w-0 truncate text-[12px] text-[#F5F7F2]">{att.name}</span>
                    <span className="shrink-0 text-[11px] text-[#7f8c85]">{formatSize(att.sizeBytes)}</span>
                  </button>
                ) : (
                  <a
                    key={att.id}
                    href={att.url}
                    download={att.name}
                    className="inline-flex h-9 max-w-full items-center gap-2 rounded-lg border border-[#222c27] bg-[#18211c] px-2 text-[12px] font-medium text-[#F5F7F2] hover:bg-[#121a16]"
                  >
                    {fileIcon(att.name)}
                    <span className="min-w-0 truncate">{att.name}</span>
                    <span className="shrink-0 text-[#7f8c85]">{formatSize(att.sizeBytes)}</span>
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                ),
              )}
              {!showAllAttachments && moreCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllAttachments(true)}
                  className="inline-flex h-9 items-center rounded-lg border border-[#222c27] bg-[#18211c] px-3 text-[12px] font-medium text-[#F5F7F2] hover:bg-[#121a16]"
                >
                  +{moreCount} more
                </button>
              )}
            </div>
          )}

          {card.ctaLabel && card.ctaUrl && isSafeCardUrl(card.ctaUrl) && (
            <div className="relative mt-2">
              {card.ctaUrl.startsWith("/") ? (
                <Link
                  href={card.ctaUrl}
                  className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-[#38C0FF] px-3 text-[13px] font-semibold text-[#0B0D0B] hover:opacity-90"
                >
                  {card.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <a
                  href={card.ctaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={host}
                  className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-[#38C0FF] px-3 text-[13px] font-semibold text-[#0B0D0B] hover:opacity-90"
                >
                  {card.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          <div className="relative mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(reactions ?? []).map((r) => {
                const count = r.count || 0;
                const mine = !!r.me;
                return (
                  <button
                    key={r.emoji}
                    type="button"
                    aria-pressed={mine}
                    aria-label={`${r.emoji} ${count}`}
                    onClick={(e) => { e.stopPropagation(); if (onReact) onReact(r.emoji); }}
                    onDoubleClick={(e) => { e.stopPropagation(); onOpenReactors?.(r.emoji); }}
                    className={clsx(
                      "inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[13px] transition-colors",
                      mine ? "border-[#38c0ff] bg-[rgba(56,192,255,0.14)] text-[#38c0ff]" : "border-[#222c27] bg-transparent text-[#F5F7F2] hover:border-[#3a463f]",
                      lightCount === r.emoji && "reaction-anim-count",
                      popEmoji === r.emoji && "reaction-anim-pop",
                    )}
                  >
                    <span aria-hidden="true">{r.emoji}</span>
                    {count > 0 && <span className="text-[12px]">{count}</span>}
                  </button>
                );
              })}
              {canReact !== false && (
                <button
                  ref={addButtonRef}
                  type="button"
                  aria-label="Add reaction"
                  aria-expanded={!!pickerOpen}
                  disabled={sending}
                  onClick={(e) => { e.stopPropagation(); onOpenPicker?.(); }}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-[#222c27] bg-transparent text-[#38c0ff] transition-colors hover:border-[#3a463f] hover:text-[#5ccbff]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              {burst && !reducedMotion && (
                <span className="pointer-events-none absolute left-0 top-0" aria-hidden="true">
                  {Array.from({ length: 9 }, (_, i) => {
                    const angle = (i / 9) * Math.PI * 2;
                    const distance = 28 + (i % 3) * 8;
                    return (
                      <span
                        key={i}
                        className="absolute left-0 top-0 text-sm"
                        style={{
                          ["--bx" as string]: `${Math.cos(angle) * distance}px`,
                          ["--by" as string]: `${Math.sin(angle) * distance}px`,
                          animation: `reaction-burst-bit 700ms ease-out ${i * 18}ms both`,
                        }}
                      >
                        {burst.emoji}
                      </span>
                    );
                  })}
                </span>
              )}
            </div>
            {showDateResolved && dateText && (
              <span className="shrink-0 text-[12px] text-[#7f8c85]">{dateText}</span>
            )}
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
            <path d="M0 0 H12 C 7 1.5 2 6 0 16 Z" fill={surface} />
            <path d="M0 0 H12 C 7 1.5 2 6 0 16" fill="none" stroke={border} strokeWidth="1" />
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
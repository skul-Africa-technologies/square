"use client";

import { useEffect, useState } from "react";
import { BookOpen, CalendarDays, Coffee, Columns3, Flag, Folder, Gift, Globe, Hash, Heart, LifeBuoy, Lightbulb, List, LockKeyhole, Megaphone, MessageCircle, Pin, Rocket, ScrollText, Sparkles, Star, Target, Ticket, Trophy, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { effectiveAssetIcon, type Asset, type AssetKind } from "@square/shared";

/** Allow-list of Lucide keys accepted as asset icons (mirrors the shared schema). */
export const ASSET_ICON_OPTIONS: { key: string; Icon: LucideIcon; label: string }[] = [
  { key: "megaphone", Icon: Megaphone, label: "Megaphone" },
  { key: "scroll", Icon: ScrollText, label: "Scroll" },
  { key: "calendar", Icon: CalendarDays, label: "Calendar" },
  { key: "message", Icon: MessageCircle, label: "Message" },
  { key: "ticket", Icon: Ticket, label: "Ticket" },
  { key: "lifebuoy", Icon: LifeBuoy, label: "Support" },
  { key: "hash", Icon: Hash, label: "Hash" },
  { key: "book", Icon: BookOpen, label: "Book" },
  { key: "bulb", Icon: Lightbulb, label: "Idea" },
  { key: "rocket", Icon: Rocket, label: "Rocket" },
  { key: "sparkles", Icon: Sparkles, label: "Sparkles" },
  { key: "target", Icon: Target, label: "Target" },
  { key: "coffee", Icon: Coffee, label: "Coffee" },
  { key: "gift", Icon: Gift, label: "Gift" },
  { key: "trophy", Icon: Trophy, label: "Trophy" },
  { key: "lock", Icon: LockKeyhole, label: "Lock" },
  { key: "list", Icon: List, label: "List" },
  { key: "board", Icon: Columns3, label: "Board" },
  { key: "star", Icon: Star, label: "Star" },
  { key: "flag", Icon: Flag, label: "Flag" },
  { key: "globe", Icon: Globe, label: "Globe" },
  { key: "pin", Icon: Pin, label: "Pin" },
  { key: "heart", Icon: Heart, label: "Heart" },
  { key: "users", Icon: Users, label: "People" },
  { key: "folder", Icon: Folder, label: "Folder" },
];

const kindFallback: Record<AssetKind, string> = {
  chat: "hash",
  feed: "message",
  rules: "scroll",
  events: "calendar",
  board: "board",
  list: "list",
  campaigns: "trophy",
};

const DEFAULT_ICON_CHOICES = ["🚀", "💬", "📣", "📅", "🎯", "📌", "🔥", "🎉", "💡", "🧭", "🛠", "📚"];

/** Small picker: curated Lucide grid + emoji tab. Value is a Lucide key, a single emoji, or null. */
export function AssetIconPicker({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const isEmoji = !!value && !ASSET_ICON_OPTIONS.some((option) => option.key === value);
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted">Icon</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-bg-2 text-muted" aria-hidden="true">
          <AssetIconGlyph value={value ?? "hash"} size={16} />
        </span>
        {value && (
          <button type="button" onClick={() => onChange(null)} className="text-xs text-muted hover:text-text">Clear</button>
        )}
      </div>
      <div className="mt-2 grid grid-cols-8 gap-1" role="radiogroup" aria-label="Asset icon">
        {ASSET_ICON_OPTIONS.map(({ key, Icon, label }) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={value === key}
            aria-label={label}
            title={label}
            onClick={() => onChange(key)}
            className={`flex h-8 items-center justify-center rounded-lg border text-muted transition-colors hover:bg-surface hover:text-text ${value === key ? "border-lime bg-lime-tint text-lime" : "border-border"}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Emoji</p>
      <div className="mt-1 flex flex-wrap gap-1" role="radiogroup" aria-label="Asset emoji icon">
        {DEFAULT_ICON_CHOICES.map((emoji) => (
          <button
            key={emoji}
            type="button"
            role="radio"
            aria-checked={value === emoji}
            aria-label={`Emoji ${emoji}`}
            onClick={() => onChange(emoji)}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border text-base transition-colors hover:bg-surface ${value === emoji ? "border-lime bg-lime-tint" : "border-border"}`}
          >
            {emoji}
          </button>
        ))}
        <EmojiIconInput
          value={isEmoji ? value : ""}
          onChange={(emoji) => onChange(emoji)}
        />
      </div>
    </div>
  );
}

function EmojiIconInput({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = (next: string) => {
    setDraft(next);
    const segments = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(next.trim())];
    if (segments.length === 1 && (/\p{Extended_Pictographic}/u.test(segments[0].segment) || /^\p{Regional_Indicator}{2}$/u.test(segments[0].segment))) onChange(segments[0].segment);
  };
  return (
    <input
      type="text"
      value={draft}
      maxLength={8}
      placeholder="Paste one emoji"
      aria-label="Custom emoji icon"
      onChange={(event) => commit(event.target.value)}
      className="h-8 w-32 rounded-lg border border-border bg-bg-2 px-2 text-sm text-text outline-none focus:border-lime"
    />
  );
}

export function AssetIconGlyph({ value, size = 16, className }: { value: string; size?: number; className?: string }) {
  const option = ASSET_ICON_OPTIONS.find((candidate) => candidate.key === value);
  if (option) {
    const Icon = option.Icon;
    return <Icon style={{ width: size, height: size }} className={className} aria-hidden="true" />;
  }
  if (value && /\p{Extended_Pictographic}/u.test(value)) {
    return <span className={className} style={{ fontSize: size, lineHeight: 1 }} aria-hidden="true">{value}</span>;
  }
  return <Hash style={{ width: size, height: size }} className={className} aria-hidden="true" />;
}

export function AssetKindIcon({ asset, className, size = 16 }: { asset: Partial<Pick<Asset, "catalogKey" | "kind" | "icon" | "slug">> & { kind?: AssetKind }; className?: string; size?: number }) {
  const effective = effectiveAssetIcon(asset as Pick<Asset, "catalogKey" | "icon" | "slug">) ?? (asset.kind ? kindFallback[asset.kind] : undefined) ?? "hash";
  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${className ?? ""}`} aria-hidden="true">
      <AssetIconGlyph value={effective} size={size} />
    </span>
  );
}

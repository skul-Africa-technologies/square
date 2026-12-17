"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell, Blocks, BookOpen, CalendarDays, Camera, Clock, Code, Coffee, Coins, Crown,
  Flag, Flame, Gamepad2, Gift, Gem, Globe, GraduationCap, Handshake, Hash, Heart, Info,
  Laptop, Lightbulb, Link, MapPin, Megaphone, MessageCircle, Mic, Music, Newspaper,
  PartyPopper, Pin, RefreshCw, Rocket, ScrollText, Shield, Sparkles, Star, Tag, Target, ThumbsUp,
  Ticket, TriangleAlert, Trophy, Users, Zap, Columns3, List, LockKeyhole, Globe2, Wrench, Cpu,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Menu } from "@/components/ui/dropdown";
import type { Asset, AssetKind } from "@square/shared";
import { effectiveAssetIcon } from "@square/shared";

export type IconOption = { key: string; Icon: LucideIcon; label: string; iconName: string };

export const ASSET_ICON_OPTIONS: IconOption[] = [
  { key: "megaphone", Icon: Megaphone, label: "Megaphone", iconName: "Megaphone" },
  { key: "refresh", Icon: RefreshCw, label: "Refresh", iconName: "RefreshCw" },
  { key: "bell", Icon: Bell, label: "Bell", iconName: "Bell" },
  { key: "calendar", Icon: CalendarDays, label: "Calendar", iconName: "CalendarDays" },
  { key: "party", Icon: PartyPopper, label: "Party", iconName: "PartyPopper" },
  { key: "sparkles", Icon: Sparkles, label: "Sparkles", iconName: "Sparkles" },
  { key: "info", Icon: Info, label: "Info", iconName: "Info" },
  { key: "alert", Icon: TriangleAlert, label: "Alert", iconName: "TriangleAlert" },
  { key: "flame", Icon: Flame, label: "Flame", iconName: "Flame" },
  { key: "rocket", Icon: Rocket, label: "Rocket", iconName: "Rocket" },
  { key: "trophy", Icon: Trophy, label: "Trophy", iconName: "Trophy" },
  { key: "gift", Icon: Gift, label: "Gift", iconName: "Gift" },
  { key: "star", Icon: Star, label: "Star", iconName: "Star" },
  { key: "heart", Icon: Heart, label: "Heart", iconName: "Heart" },
  { key: "zap", Icon: Zap, label: "Zap", iconName: "Zap" },
  { key: "book", Icon: BookOpen, label: "Book", iconName: "BookOpen" },
  { key: "code", Icon: Code, label: "Code", iconName: "Code" },
  { key: "laptop", Icon: Laptop, label: "Laptop", iconName: "Laptop" },
  { key: "users", Icon: Users, label: "Users", iconName: "Users" },
  { key: "handshake", Icon: Handshake, label: "Handshake", iconName: "Handshake" },
  { key: "ticket", Icon: Ticket, label: "Ticket", iconName: "Ticket" },
  { key: "pin", Icon: MapPin, label: "Pin", iconName: "MapPin" },
  { key: "clock", Icon: Clock, label: "Clock", iconName: "Clock" },
  { key: "link", Icon: Link, label: "Link", iconName: "Link" },
  { key: "shield", Icon: Shield, label: "Shield", iconName: "Shield" },
  { key: "wrench", Icon: Wrench, label: "Wrench", iconName: "Wrench" },
  { key: "coffee", Icon: Coffee, label: "Coffee", iconName: "Coffee" },
  { key: "music", Icon: Music, label: "Music", iconName: "Music" },
  { key: "camera", Icon: Camera, label: "Camera", iconName: "Camera" },
  { key: "gamepad", Icon: Gamepad2, label: "Gamepad", iconName: "Gamepad2" },
  { key: "graduation", Icon: GraduationCap, label: "Graduation", iconName: "GraduationCap" },
  { key: "bulb", Icon: Lightbulb, label: "Idea", iconName: "Lightbulb" },
  { key: "flag", Icon: Flag, label: "Flag", iconName: "Flag" },
  { key: "crown", Icon: Crown, label: "Crown", iconName: "Crown" },
  { key: "thumbsup", Icon: ThumbsUp, label: "Thumbs up", iconName: "ThumbsUp" },
  { key: "message", Icon: MessageCircle, label: "Message", iconName: "MessageCircle" },
  { key: "mic", Icon: Mic, label: "Mic", iconName: "Mic" },
  { key: "newspaper", Icon: Newspaper, label: "News", iconName: "Newspaper" },
  { key: "tag", Icon: Tag, label: "Tag", iconName: "Tag" },
  { key: "gem", Icon: Gem, label: "Gem", iconName: "Gem" },
  { key: "globe", Icon: Globe, label: "Globe", iconName: "Globe" },
  { key: "coins", Icon: Coins, label: "Coins", iconName: "Coins" },
  { key: "cpu", Icon: Cpu, label: "CPU", iconName: "Cpu" },
  { key: "blocks", Icon: Blocks, label: "Blocks", iconName: "Blocks" },
  { key: "hash", Icon: Hash, label: "Hash", iconName: "Hash" },
  { key: "scroll", Icon: ScrollText, label: "Scroll", iconName: "ScrollText" },
  { key: "target", Icon: Target, label: "Target", iconName: "Target" },
  { key: "board", Icon: Columns3, label: "Board", iconName: "Columns3" },
  { key: "list", Icon: List, label: "List", iconName: "List" },
  { key: "lock", Icon: LockKeyhole, label: "Lock", iconName: "LockKeyhole" },
  { key: "folder", Icon: Globe2, label: "Folder", iconName: "Globe" },
];

const EMOJI_CHOICES = ["📣", "📅", "🎉", "✨", "⚠️", "🔥", "🚀", "🏆", "🎁", "⭐", "❤️", "⚡", "📚", "💻", "👥", "🎫", "📍", "⏰", "🔗", "🛠", "☕", "🎵", "📷", "🎮", "🎓", "💡", "🚩", "👑", "👍", "💬", "🎤", "📰", "🏷", "💎", "🌐", "🪙", "🧩"];

function EmojiIconInput({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = (next: string) => {
    setDraft(next);
    const segments = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(next.trim())];
    if (segments.length === 1) onChange(segments[0].segment);
  };
  return (
    <input
      type="text"
      value={draft}
      maxLength={8}
      placeholder="Paste one emoji"
      aria-label="Custom emoji icon"
      onChange={(event) => commit(event.target.value)}
      className="h-9 w-full rounded-lg border border-border bg-bg px-2 text-sm text-text outline-none focus:border-blue"
    />
  );
}

export function AssetIconPicker({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"icons" | "emoji">("icons");
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const isEmoji = !!value && !ASSET_ICON_OPTIONS.some((option) => option.key === value);
  const selectedOption = ASSET_ICON_OPTIONS.find((option) => option.key === value);
  const SelectedIcon = selectedOption?.Icon;

  const filtered = ASSET_ICON_OPTIONS.filter((option) =>
    !query || option.label.toLowerCase().includes(query.toLowerCase()) || option.iconName.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <Menu
      trigger={(props) => (
        <button
          type="button"
          ref={(node) => { triggerRef.current = node; props.ref(node); }}
          onClick={props.onClick}
          onKeyDown={props.onKeyDown}
          aria-haspopup={props.hasPopup}
          aria-expanded={props.open}
          aria-controls={props.open ? props.controls : undefined}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-bg px-3 text-sm text-text hover:bg-surface"
        >
          <span className="flex h-6 w-6 items-center justify-center text-blue">
            {isEmoji ? (
              <span style={{ fontSize: 16, lineHeight: 1 }}>{value}</span>
            ) : SelectedIcon ? (
              <SelectedIcon style={{ width: 16, height: 16 }} aria-hidden="true" />
            ) : (
              <Hash style={{ width: 16, height: 16 }} aria-hidden="true" />
            )}
          </span>
          <span className="text-muted">Icon</span>
        </button>
      )}
      ariaLabel="Choose icon"
      open={open}
      onOpenChange={setOpen}
      placement="bottom"
      align="start"
      minWidth={300}
    >
      <div className="w-[320px] space-y-3 p-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search icons"
          className="h-9 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text outline-none focus:border-blue"
          aria-label="Search icons"
        />
        <div className="flex gap-2" role="tablist" aria-label="Icon type">
          <button type="button" role="tab" aria-selected={tab === "icons"} onClick={() => setTab("icons")} className={`rounded-lg px-3 py-1.5 text-sm ${tab === "icons" ? "bg-surface text-text" : "text-muted hover:text-text"}`}>Icons</button>
          <button type="button" role="tab" aria-selected={tab === "emoji"} onClick={() => setTab("emoji")} className={`rounded-lg px-3 py-1.5 text-sm ${tab === "emoji" ? "bg-surface text-text" : "text-muted hover:text-text"}`}>Emoji</button>
        </div>
        {tab === "icons" ? (
          <div className="grid grid-cols-6 gap-1" role="radiogroup" aria-label="Lucide icons">
            {filtered.map((option) => {
              const Icon = option.Icon;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={value === option.key}
                  aria-label={option.label}
                  title={option.label}
                  onClick={() => { onChange(option.key); setOpen(false); }}
                  className={`flex h-9 items-center justify-center rounded-lg border text-muted transition-colors hover:bg-surface hover:text-text ${value === option.key ? "border-blue bg-blue/10 text-blue" : "border-border"}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-8 gap-1" role="radiogroup" aria-label="Emoji icons">
              {EMOJI_CHOICES.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  role="radio"
                  aria-checked={value === emoji}
                  aria-label={`Emoji ${emoji}`}
                  onClick={() => { onChange(emoji); setOpen(false); }}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border text-base transition-colors hover:bg-surface ${value === emoji ? "border-blue bg-blue/10" : "border-border"}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <EmojiIconInput value={isEmoji ? value ?? "" : ""} onChange={(emoji) => { onChange(emoji); setOpen(false); }} />
          </div>
        )}
      </div>
    </Menu>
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

const kindFallback: Record<AssetKind, string> = {
  chat: "hash",
  feed: "message",
  rules: "scroll",
  events: "calendar",
  board: "board",
  list: "list",
  campaigns: "trophy",
};

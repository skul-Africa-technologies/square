"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity, AlertCircle, Archive, Award, Banknote, Bell, Blocks, BookOpen, Brain, Briefcase, Building2, CalendarDays, Camera, Car, CheckCircle2, ClipboardList, Clock, Cloud, Code, Coffee, Coins, Columns3, Compass, Cpu, CreditCard, Crown, Database, FileText, Flag, Flame, Folder, Gamepad2, Gem, Gift, Globe, Globe2, GraduationCap, Handshake, Hash, Heart, Hotel, Image, Info, Laptop, Lightbulb, Link, List, LockKeyhole, Luggage, Map, MapPin, Megaphone, MessageCircle, Mic, Monitor, Mountain, Music, Newspaper, Notebook, Package, PartyPopper, PenTool, PiggyBank, Pin, Plane, Printer, Puzzle, RefreshCw, Rocket, ScrollText, Search, Server, Settings, Shield, Ship, ShoppingCart, Sparkles, Star, Tag, Target, Terminal, ThumbsUp, Ticket, Train, TrendingUp, TriangleAlert, Trophy, User, UserCheck, UserPlus, Users, Video, Wallet, Wifi, Wrench, Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Menu } from "@/components/ui/dropdown";
import type { Asset, AssetKind } from "@square/shared";
import { effectiveAssetIcon } from "@square/shared";

export type IconOption = { key: string; Icon: LucideIcon; label: string; iconName: string; group: string; keywords: string[] };

export const ICON_GROUPS = ["General", "People", "Learning", "Tech and Web3", "Money", "Travel", "Fun"] as const;

export const ASSET_ICON_OPTIONS: IconOption[] = [
  // General
  { key: "hash", Icon: Hash, label: "Hash", iconName: "Hash", group: "General", keywords: ["hash", "channel", "chat", "general"] },
  { key: "message", Icon: MessageCircle, label: "Message", iconName: "MessageCircle", group: "General", keywords: ["message", "chat", "conversation", "comment"] },
  { key: "megaphone", Icon: Megaphone, label: "Megaphone", iconName: "Megaphone", group: "General", keywords: ["megaphone", "announcement", "broadcast", "news"] },
  { key: "bell", Icon: Bell, label: "Bell", iconName: "Bell", group: "General", keywords: ["bell", "notification", "alert", "reminder"] },
  { key: "calendar", Icon: CalendarDays, label: "Calendar", iconName: "CalendarDays", group: "General", keywords: ["calendar", "date", "event", "schedule"] },
  { key: "info", Icon: Info, label: "Info", iconName: "Info", group: "General", keywords: ["info", "information", "about", "help"] },
  { key: "alert", Icon: TriangleAlert, label: "Alert", iconName: "TriangleAlert", group: "General", keywords: ["alert", "warning", "caution", "danger"] },
  { key: "flag", Icon: Flag, label: "Flag", iconName: "Flag", group: "General", keywords: ["flag", "report", "marker", "important"] },
  { key: "star", Icon: Star, label: "Star", iconName: "Star", group: "General", keywords: ["star", "favorite", "rating", "featured"] },
  { key: "heart", Icon: Heart, label: "Heart", iconName: "Heart", group: "General", keywords: ["heart", "love", "like", "favorite"] },
  { key: "zap", Icon: Zap, label: "Zap", iconName: "Zap", group: "General", keywords: ["zap", "lightning", "fast", "energy", "power"] },
  { key: "sparkles", Icon: Sparkles, label: "Sparkles", iconName: "Sparkles", group: "General", keywords: ["sparkles", "magic", "shine", "new"] },
  { key: "target", Icon: Target, label: "Target", iconName: "Target", group: "General", keywords: ["target", "goal", "aim", "focus"] },
  { key: "pin", Icon: MapPin, label: "Pin", iconName: "MapPin", group: "General", keywords: ["pin", "location", "place", "map"] },
  { key: "clock", Icon: Clock, label: "Clock", iconName: "Clock", group: "General", keywords: ["clock", "time", "schedule", "deadline"] },
  { key: "link", Icon: Link, label: "Link", iconName: "Link", group: "General", keywords: ["link", "url", "connect", "chain"] },
  { key: "shield", Icon: Shield, label: "Shield", iconName: "Shield", group: "General", keywords: ["shield", "security", "protection", "safe"] },
  { key: "wrench", Icon: Wrench, label: "Wrench", iconName: "Wrench", group: "General", keywords: ["wrench", "settings", "tools", "repair"] },
  { key: "search", Icon: Search, label: "Search", iconName: "Search", group: "General", keywords: ["search", "find", "lookup", "query"] },
  { key: "settings", Icon: Settings, label: "Settings", iconName: "Settings", group: "General", keywords: ["settings", "config", "preferences", "gear"] },
  { key: "folder", Icon: Folder, label: "Folder", iconName: "Folder", group: "General", keywords: ["folder", "files", "directory", "organize"] },
  { key: "archive", Icon: Archive, label: "Archive", iconName: "Archive", group: "General", keywords: ["archive", "storage", "history", "backup"] },
  { key: "lock", Icon: LockKeyhole, label: "Lock", iconName: "LockKeyhole", group: "General", keywords: ["lock", "private", "secure", "restricted"] },
  { key: "scroll", Icon: ScrollText, label: "Scroll", iconName: "ScrollText", group: "General", keywords: ["scroll", "rules", "guidelines", "document"] },
  { key: "list", Icon: List, label: "List", iconName: "List", group: "General", keywords: ["list", "items", "checklist", "tasks"] },
  { key: "board", Icon: Columns3, label: "Board", iconName: "Columns3", group: "General", keywords: ["board", "kanban", "projects", "columns"] },
  { key: "refresh", Icon: RefreshCw, label: "Refresh", iconName: "RefreshCw", group: "General", keywords: ["refresh", "update", "sync", "reload"] },
  { key: "flame", Icon: Flame, label: "Flame", iconName: "Flame", group: "General", keywords: ["flame", "fire", "hot", "trending"] },
  { key: "rocket", Icon: Rocket, label: "Rocket", iconName: "Rocket", group: "General", keywords: ["rocket", "launch", "startup", "boost"] },
  { key: "trophy", Icon: Trophy, label: "Trophy", iconName: "Trophy", group: "General", keywords: ["trophy", "win", "award", "achievement"] },
  { key: "gift", Icon: Gift, label: "Gift", iconName: "Gift", group: "General", keywords: ["gift", "present", "reward", "bonus"] },
  { key: "tag", Icon: Tag, label: "Tag", iconName: "Tag", group: "General", keywords: ["tag", "label", "category", "price"] },
  { key: "gem", Icon: Gem, label: "Gem", iconName: "Gem", group: "General", keywords: ["gem", "diamond", "premium", "rare"] },
  { key: "globe", Icon: Globe, label: "Globe", iconName: "Globe", group: "General", keywords: ["globe", "world", "global", "earth"] },
  { key: "cloud", Icon: Cloud, label: "Cloud", iconName: "Cloud", group: "General", keywords: ["cloud", "weather", "storage", "online"] },
  { key: "package", Icon: Package, label: "Package", iconName: "Package", group: "General", keywords: ["package", "box", "delivery", "shipment"] },
  { key: "file", Icon: FileText, label: "File", iconName: "FileText", group: "General", keywords: ["file", "document", "text", "paper"] },
  { key: "clipboard", Icon: ClipboardList, label: "Clipboard", iconName: "ClipboardList", group: "General", keywords: ["clipboard", "list", "tasks", "notes"] },
  { key: "award", Icon: Award, label: "Award", iconName: "Award", group: "General", keywords: ["award", "badge", "prize", "recognition"] },
  { key: "check", Icon: CheckCircle2, label: "Check", iconName: "CheckCircle2", group: "General", keywords: ["check", "done", "complete", "success"] },
  { key: "activity", Icon: Activity, label: "Activity", iconName: "Activity", group: "General", keywords: ["activity", "pulse", "health", "stats"] },
  { key: "monitor", Icon: Monitor, label: "Monitor", iconName: "Monitor", group: "General", keywords: ["monitor", "screen", "display", "computer"] },
  { key: "image", Icon: Image, label: "Image", iconName: "Image", group: "General", keywords: ["image", "photo", "picture", "media"] },
  { key: "video", Icon: Video, label: "Video", iconName: "Video", group: "General", keywords: ["video", "film", "movie", "camera"] },
  { key: "printer", Icon: Printer, label: "Printer", iconName: "Printer", group: "General", keywords: ["printer", "print", "document", "paper"] },
  { key: "puzzle", Icon: Puzzle, label: "Puzzle", iconName: "Puzzle", group: "General", keywords: ["puzzle", "piece", "game", "solve"] },
  { key: "pen", Icon: PenTool, label: "Pen", iconName: "PenTool", group: "General", keywords: ["pen", "write", "draw", "create"] },
  { key: "building", Icon: Building2, label: "Building", iconName: "Building2", group: "General", keywords: ["building", "office", "company", "org"] },

  // People
  { key: "users", Icon: Users, label: "Users", iconName: "Users", group: "People", keywords: ["users", "people", "members", "group"] },
  { key: "user", Icon: User, label: "User", iconName: "User", group: "People", keywords: ["user", "person", "profile", "account"] },
  { key: "userplus", Icon: UserPlus, label: "User plus", iconName: "UserPlus", group: "People", keywords: ["userplus", "invite", "add member", "join"] },
  { key: "usercheck", Icon: UserCheck, label: "User check", iconName: "UserCheck", group: "People", keywords: ["usercheck", "verified", "approved", "member"] },
  { key: "handshake", Icon: Handshake, label: "Handshake", iconName: "Handshake", group: "People", keywords: ["handshake", "partner", "collaborate", "agreement"] },
  { key: "crown", Icon: Crown, label: "Crown", iconName: "Crown", group: "People", keywords: ["crown", "leader", "owner", "admin"] },
  { key: "thumbsup", Icon: ThumbsUp, label: "Thumbs up", iconName: "ThumbsUp", group: "People", keywords: ["thumbsup", "like", "approve", "positive"] },

  // Learning
  { key: "book", Icon: BookOpen, label: "Book", iconName: "BookOpen", group: "Learning", keywords: ["book", "read", "library", "study"] },
  { key: "graduation", Icon: GraduationCap, label: "Graduation", iconName: "GraduationCap", group: "Learning", keywords: ["graduation", "school", "class", "exams", "education"] },
  { key: "bulb", Icon: Lightbulb, label: "Idea", iconName: "Lightbulb", group: "Learning", keywords: ["bulb", "idea", "innovation", "creative"] },
  { key: "brain", Icon: Brain, label: "Brain", iconName: "Brain", group: "Learning", keywords: ["brain", "think", "mind", "intelligence"] },
  { key: "notebook", Icon: Notebook, label: "Notebook", iconName: "Notebook", group: "Learning", keywords: ["notebook", "notes", "journal", "write"] },

  // Tech and Web3
  { key: "code", Icon: Code, label: "Code", iconName: "Code", group: "Tech and Web3", keywords: ["code", "dev", "programming", "build", "developer"] },
  { key: "laptop", Icon: Laptop, label: "Laptop", iconName: "Laptop", group: "Tech and Web3", keywords: ["laptop", "computer", "device", "tech"] },
  { key: "cpu", Icon: Cpu, label: "CPU", iconName: "Cpu", group: "Tech and Web3", keywords: ["cpu", "chip", "hardware", "processor"] },
  { key: "blocks", Icon: Blocks, label: "Blocks", iconName: "Blocks", group: "Tech and Web3", keywords: ["blocks", "modular", "components", "web3"] },
  { key: "terminal", Icon: Terminal, label: "Terminal", iconName: "Terminal", group: "Tech and Web3", keywords: ["terminal", "console", "command", "cli"] },
  { key: "database", Icon: Database, label: "Database", iconName: "Database", group: "Tech and Web3", keywords: ["database", "data", "storage", "sql"] },
  { key: "server", Icon: Server, label: "Server", iconName: "Server", group: "Tech and Web3", keywords: ["server", "host", "backend", "infrastructure"] },
  { key: "wifi", Icon: Wifi, label: "Wifi", iconName: "Wifi", group: "Tech and Web3", keywords: ["wifi", "network", "connection", "internet"] },
  { key: "globe2", Icon: Globe2, label: "Globe alt", iconName: "Globe2", group: "Tech and Web3", keywords: ["globe2", "world", "web", "internet"] },

  // Money
  { key: "coins", Icon: Coins, label: "Coins", iconName: "Coins", group: "Money", keywords: ["coins", "money", "tokens", "funds", "crypto"] },
  { key: "wallet", Icon: Wallet, label: "Wallet", iconName: "Wallet", group: "Money", keywords: ["wallet", "money", "payment", "funds"] },
  { key: "creditcard", Icon: CreditCard, label: "Credit card", iconName: "CreditCard", group: "Money", keywords: ["creditcard", "card", "payment", "bank"] },
  { key: "banknote", Icon: Banknote, label: "Banknote", iconName: "Banknote", group: "Money", keywords: ["banknote", "cash", "money", "currency"] },
  { key: "piggybank", Icon: PiggyBank, label: "Piggy bank", iconName: "PiggyBank", group: "Money", keywords: ["piggybank", "savings", "money", "finance"] },
  { key: "trending", Icon: TrendingUp, label: "Trending", iconName: "TrendingUp", group: "Money", keywords: ["trending", "growth", "profit", "chart"] },
  { key: "shopping", Icon: ShoppingCart, label: "Shopping", iconName: "ShoppingCart", group: "Money", keywords: ["shopping", "cart", "buy", "store"] },

  // Travel
  { key: "plane", Icon: Plane, label: "Plane", iconName: "Plane", group: "Travel", keywords: ["plane", "flight", "flights", "travel", "airport", "trip"] },
  { key: "map", Icon: Map, label: "Map", iconName: "Map", group: "Travel", keywords: ["map", "location", "directions", "navigation"] },
  { key: "compass", Icon: Compass, label: "Compass", iconName: "Compass", group: "Travel", keywords: ["compass", "direction", "navigate", "explore"] },
  { key: "luggage", Icon: Luggage, label: "Luggage", iconName: "Luggage", group: "Travel", keywords: ["luggage", "bag", "travel", "trip"] },
  { key: "hotel", Icon: Hotel, label: "Hotel", iconName: "Hotel", group: "Travel", keywords: ["hotel", "stay", "accommodation", "travel"] },
  { key: "car", Icon: Car, label: "Car", iconName: "Car", group: "Travel", keywords: ["car", "drive", "vehicle", "transport"] },
  { key: "train", Icon: Train, label: "Train", iconName: "Train", group: "Travel", keywords: ["train", "rail", "transport", "travel"] },
  { key: "ship", Icon: Ship, label: "Ship", iconName: "Ship", group: "Travel", keywords: ["ship", "boat", "cruise", "travel"] },
  { key: "mountain", Icon: Mountain, label: "Mountain", iconName: "Mountain", group: "Travel", keywords: ["mountain", "hike", "outdoor", "nature"] },

  // Fun
  { key: "party", Icon: PartyPopper, label: "Party", iconName: "PartyPopper", group: "Fun", keywords: ["party", "celebration", "event", "fun"] },
  { key: "music", Icon: Music, label: "Music", iconName: "Music", group: "Fun", keywords: ["music", "audio", "song", "sound"] },
  { key: "gamepad", Icon: Gamepad2, label: "Gamepad", iconName: "Gamepad2", group: "Fun", keywords: ["gamepad", "game", "gaming", "play"] },
  { key: "camera", Icon: Camera, label: "Camera", iconName: "Camera", group: "Fun", keywords: ["camera", "photo", "picture", "media"] },
  { key: "coffee", Icon: Coffee, label: "Coffee", iconName: "Coffee", group: "Fun", keywords: ["coffee", "cafe", "drink", "break"] },
  { key: "mic", Icon: Mic, label: "Mic", iconName: "Mic", group: "Fun", keywords: ["mic", "microphone", "voice", "audio"] },
  { key: "newspaper", Icon: Newspaper, label: "News", iconName: "Newspaper", group: "Fun", keywords: ["newspaper", "news", "article", "media"] },
  { key: "ticket", Icon: Ticket, label: "Ticket", iconName: "Ticket", group: "Fun", keywords: ["ticket", "event", "entry", "pass"] },
  { key: "briefcase", Icon: Briefcase, label: "Briefcase", iconName: "Briefcase", group: "Fun", keywords: ["briefcase", "jobs", "opportunities", "internships", "work"] },
];

const EMOJI_CHOICES = ["📣", "📅", "🎉", "✨", "⚠️", "🔥", "🚀", "🏆", "🎁", "⭐", "❤️", "⚡", "📚", "💻", "👥", "🎫", "📍", "⏰", "🔗", "🛠", "☕", "🎵", "📷", "🎮", "🎓", "💡", "🚩", "👑", "👍", "💬", "🎤", "📰", "🏷", "💎", "🌐", "🪙", "🧩", "✈️", "🗺️", "💰"];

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

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = ASSET_ICON_OPTIONS.filter((option) => {
    if (!normalizedQuery) return true;
    return (
      option.label.toLowerCase().includes(normalizedQuery) ||
      option.key.toLowerCase().includes(normalizedQuery) ||
      option.iconName.toLowerCase().includes(normalizedQuery) ||
      option.keywords.some((keyword) => keyword.toLowerCase().includes(normalizedQuery))
    );
  });

  const grouped = ICON_GROUPS.map((group) => ({
    group,
    items: filtered.filter((option) => option.group === group),
  })).filter((group) => group.items.length > 0);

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
            ) : selectedOption ? (
              <selectedOption.Icon style={{ width: 16, height: 16 }} aria-hidden="true" />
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
      minWidth={320}
    >
      <div className="w-[340px] space-y-3 p-3">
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
          <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
            {grouped.map(({ group, items }) => (
              <section key={group}>
                <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">{group}</h3>
                <div className="grid grid-cols-6 gap-1" role="radiogroup" aria-label={`${group} icons`}>
                  {items.map((option) => {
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
              </section>
            ))}
            {grouped.length === 0 && <p className="py-3 text-center text-sm text-muted">No icons match your search.</p>}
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
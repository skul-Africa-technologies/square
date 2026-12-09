"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, LockKeyhole, Sparkles, Shuffle } from "lucide-react";
import {
  AVATAR_CATEGORIES,
  AVATARS,
  getAvatar,
  getRank,
  isAvatarUnlocked,
  type AvatarDefinition,
  type AvatarCategory,
} from "@square/shared";
import { Avatar } from "@/components/ui/redesign";
import { Username } from "@/components/ui/Username";
import { RankBadge } from "@/components/rank/RankBadge";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

export interface AvatarPickerProps {
  open: boolean;
  onClose: () => void;
  onChoose: (avatarId: string) => Promise<void>;
  rankKey?: string;
  username?: string;
  firstSignup?: boolean;
  saving?: boolean;
  error?: string;
}

export function AvatarPicker({
  open,
  onClose,
  onChoose,
  rankKey = "nobis",
  username = "your-name",
  firstSignup = false,
  saving = false,
  error,
}: AvatarPickerProps) {
  const [category, setCategory] = useState<AvatarCategory | "All" | "Unlocked" | "Exclusive">(
    firstSignup ? "All" : "All"
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<AvatarCategory>("Bots");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const stored = window.sessionStorage.getItem("square:avatar-category");
    if (stored === "All" || stored === "Unlocked" || stored === "Exclusive" || AVATAR_CATEGORIES.includes(stored as AvatarCategory))
      setCategory(stored as AvatarCategory | "All" | "Unlocked" | "Exclusive");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !firstSignup) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, firstSignup, onClose]);

  const visible = useMemo(() => {
    if (category === "Unlocked")
      return AVATARS.filter((avatar) => isAvatarUnlocked(avatar.id, rankKey));
    if (category === "Exclusive")
      return AVATARS.filter((avatar) => avatar.tier === "exclusive");
    if (category === "All") return AVATARS;
    return AVATARS.filter((avatar) => avatar.category === category);
  }, [category, rankKey]);

  const selected = selectedId ? getAvatar(selectedId) : undefined;
  const locked = selected?.tier === "exclusive"
    ? !isAvatarUnlocked(selected.id, rankKey)
    : false;
  const requiredRank = selected?.rankRequired ? getRank(selected.rankRequired) : undefined;

  const choose = () => {
    if (!selectedId || locked || saving) return;
    void onChoose(selectedId);
  };

  const surprise = () => {
    const unlocked = AVATARS.filter((avatar) => isAvatarUnlocked(avatar.id, rankKey));
    if (!unlocked.length) return;
    const picked = unlocked[Math.floor(Math.random() * unlocked.length)];
    setSelectedId(picked.id);
    setSelectedCategory(picked.category);
  };

  if (!open) return null;

  const categories: readonly (AvatarCategory | "All" | "Unlocked" | "Exclusive")[] = [
    "All",
    "Unlocked",
    "Exclusive",
    ...AVATAR_CATEGORIES.filter((item) => item !== "Exclusive"),
  ];

  const tileGrid = (
    <div
      ref={rootRef}
      className="grid grid-cols-4 gap-2 overflow-y-auto pb-24 sm:grid-cols-5 md:grid-cols-5 md:pb-0"
      role="radiogroup"
      aria-label="Avatar choices"
      style={{ alignContent: "start" }}
    >
      {visible.map((avatar) => {
        const isLocked = avatar.tier === "exclusive"
          ? !isAvatarUnlocked(avatar.id, rankKey)
          : false;
        const rank = avatar.rankRequired ? getRank(avatar.rankRequired) : undefined;
        const selectedTile = selectedId === avatar.id;
        return (
          <button
            key={avatar.id}
            type="button"
            role="radio"
            aria-checked={selectedTile}
            aria-label={`${avatar.name}${isLocked && rank ? `, requires ${rank.name}` : ""}`}
            onClick={() => {
              setSelectedId(avatar.id);
              setSelectedCategory(avatar.category);
            }}
            className="relative aspect-square min-h-11 min-w-11 rounded-xl border border-[#222c27] bg-[#121a16] p-1.5 outline-none transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-[#38c0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0D0B]"
            style={{
              borderColor: selectedTile ? "#38c0ff" : "#222c27",
              boxShadow: selectedTile ? "0 0 0 2px #38c0ff" : undefined,
              transform: selectedTile ? "scale(1.03)" : undefined,
            }}
          >
            <span
              className={isLocked ? "block h-full w-full opacity-45 grayscale-[35%]" : "block h-full w-full"}
            >
              <Avatar avatar={avatar.id} alt="" size={999} imageSize="thumb" className="!h-full !w-full" />
            </span>
            {selectedTile && (
              <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-[#38c0ff] text-[#0B0D0B]" aria-hidden="true">
                <Check size={13} strokeWidth={3} />
              </span>
            )}
            {isLocked && rank && (
              <>
                <span className="absolute bottom-1 left-1 grid h-5 w-5 place-items-center rounded-md bg-[#121a16] text-[#7f8c85]" aria-hidden="true">
                  <LockKeyhole size={12} />
                </span>
                <span className="absolute bottom-1 right-1 max-w-[calc(100%-28px)] truncate text-[9px] font-semibold" style={{ color: rank.color }}>
                  {rank.name}
                </span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <OverlayPortal>
    <div
      className="flex min-h-0 flex-1 items-end justify-center md:items-center md:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (!firstSignup && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose your avatar"
        className="h-full w-full overflow-hidden bg-[#0B0D0B] md:h-[600px] md:w-[880px] md:rounded-2xl md:border md:border-[#222c27]"
      >
        <header className="flex h-14 items-center gap-2 border-b border-[#222c27] px-3 md:px-4">
          {firstSignup ? (
            <span className="min-w-8 text-xs text-[#7f8c85]">Step 2 of 3</span>
          ) : (
            <button type="button" aria-label="Back" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-[10px] text-[#7f8c85] md:hidden">
              <ArrowLeft size={20} />
            </button>
          )}
          <h2 className="font-heading flex-1 text-[17px] font-semibold md:text-[20px]">Choose your avatar</h2>
        </header>

        <div className="flex h-[calc(100dvh-56px)] md:h-[544px]">
          <div className="flex min-w-0 flex-1 flex-col md:w-[520px] md:flex-none">
            <div className="flex gap-2 overflow-x-auto border-b border-[#222c27] px-3 py-2 md:px-4">
              {categories.map((item) => {
                const active =
                  item === "Exclusive"
                    ? category === "Exclusive"
                    : item === category;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      const next = item;
                      setCategory(next);
                      window.sessionStorage.setItem("square:avatar-category", next);
                    }}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold"
                    style={{
                      color: active ? "#38c0ff" : "#F5F7F2",
                      background: active ? "#18211c" : "#121a16",
                      boxShadow: "inset 0 0 0 1px #222c27",
                    }}
                  >
                    {item === "Exclusive" && <Sparkles size={12} />}
                    {item}
                  </button>
                );
              })}
            </div>

            <div className="md:hidden">
              <div
                className="grid h-[24dvh] min-h-[190px] place-items-center border-b border-[#222c27]"
                style={{
                  background: selected?.tier === "exclusive" && requiredRank
                    ? `radial-gradient(circle, ${requiredRank.color}33 0, transparent 68%)`
                    : "radial-gradient(circle, #38c0ff33 0, transparent 68%)",
                }}
              >
                {selected ? (
                  <Avatar avatar={selected.id} alt={selected.name} size={150} imageSize="display" shape="circle" priority />
                ) : (
                  <span className="h-32 w-32 rounded-full border border-[#222c27] bg-[#121a16]" aria-label="No avatar selected" />
                )}
              </div>
              {selected && (
                <div className="border-b border-[#222c27] px-3 py-2">
                  <p className="truncate text-sm font-semibold">{selected.name}</p>
                  {selected.rankRequired && <RankBadge rankKey={selected.rankRequired} size={22} showName />}
                  <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#222c27] bg-[#121a16] px-2 py-1.5">
                    {selected ? <Avatar avatar={selected.id} alt="" size={28} /> : null}
                    <Username username={username} rank={rankKey} size={13} />
                    <span className="text-muted truncate text-xs">Nice to meet you!</span>
                  </div>
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-4">
              {visible.length ? tileGrid : (
                <p className="text-muted p-6 text-center text-sm">No avatars in this category.</p>
              )}
            </div>
          </div>

          <aside className="hidden w-[360px] border-l border-[#222c27] bg-[#101410] p-5 md:flex md:flex-col">
            <div
              className="grid h-[280px] place-items-center rounded-xl"
              style={{
                background: selected?.tier === "exclusive" && requiredRank
                  ? `radial-gradient(circle, ${requiredRank.color}33 0, transparent 68%)`
                  : "radial-gradient(circle, #38c0ff33 0, transparent 68%)",
              }}
            >
              {selected ? (
                <Avatar avatar={selected.id} alt={selected.name} size={220} imageSize="display" shape="circle" priority />
              ) : (
                <span className="h-44 w-44 rounded-full border border-[#222c27] bg-[#121a16]" aria-label="No avatar selected" />
              )}
            </div>
            <div className="mt-4">
              <p className="truncate font-heading text-lg font-semibold">{selected?.name ?? "Choose an avatar"}</p>
              <p className="text-muted mt-1 text-xs">{selected?.category ?? "Avatar library"}</p>
              {selected?.rankRequired && <div className="mt-2"><RankBadge rankKey={selected.rankRequired} size={24} showName /></div>}
              {selected && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#222c27] bg-[#121a16] px-2 py-2">
                  <Avatar avatar={selected.id} alt="" size={32} />
                  <Username username={username} rank={rankKey} size={13} />
                  <span className="text-muted truncate text-xs">Nice to meet you!</span>
                </div>
              )}
            </div>
            <div className="mt-auto space-y-2">
              {error && <p className="text-sm text-[#F87171]" role="alert">{error}</p>}
              <button type="button" onClick={surprise} className="h-10 w-full rounded-lg border border-[#222c27] bg-[#18211c] text-sm font-semibold text-[#38c0ff]">
                <Shuffle size={15} className="mr-1 inline" /> Surprise me
              </button>
              <button
                type="button"
                disabled={!selected || locked || saving}
                onClick={choose}
                className="h-11 w-full rounded-lg bg-[#B6FF3B] text-sm font-bold text-[#0B0D0B] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Saving..." : locked ? `Reach ${requiredRank?.name ?? "rank"} to unlock` : firstSignup && !selected ? "Pick an avatar to continue" : "Choose this avatar"}
              </button>
            </div>
          </aside>
        </div>

        <div className="fixed bottom-0 left-0 right-0 border-t border-[#222c27] bg-[#101410] p-3 pb-[max(12px,env(safe-area-inset-bottom))] md:hidden">
          {error && <p className="mb-2 text-sm text-[#F87171]" role="alert">{error}</p>}
          <div className="mb-2 flex">
            <button type="button" onClick={surprise} className="h-9 rounded-lg border border-[#222c27] bg-[#18211c] px-3 text-xs font-semibold text-[#38c0ff]">
              <Shuffle size={14} className="mr-1 inline" /> Surprise me
            </button>
          </div>
          <button
            type="button"
            disabled={!selected || locked || saving}
            onClick={choose}
            className="h-11 w-full rounded-lg bg-[#B6FF3B] text-sm font-bold text-[#0B0D0B] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving..." : locked ? `Reach ${requiredRank?.name ?? "rank"} to unlock` : firstSignup && !selected ? "Pick an avatar to continue" : "Choose this avatar"}
          </button>
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
}

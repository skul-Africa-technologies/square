"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Lock, Sparkles, Shuffle } from "lucide-react";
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
  currentAvatarId?: string | null;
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
  currentAvatarId = null,
}: AvatarPickerProps) {
  const [category, setCategory] = useState<AvatarCategory | "All" | "Unlocked" | "Exclusive">(
    firstSignup ? "All" : "All"
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<AvatarCategory>("Bots");
  const [lockedAvatarId, setLockedAvatarId] = useState<string | null>(null);
  const [savingLocal, setSavingLocal] = useState(false);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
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
    const base =
      category === "Unlocked"
        ? AVATARS.filter((avatar) => isAvatarUnlocked(avatar.id, rankKey))
        : category === "Exclusive"
          ? AVATARS.filter((avatar) => avatar.tier === "exclusive")
          : category === "All"
            ? AVATARS
            : AVATARS.filter((avatar) => avatar.category === category);
    if (firstSignup) return base.filter((avatar) => isAvatarUnlocked(avatar.id, rankKey));
    return base;
  }, [category, rankKey, firstSignup]);

  const selected = selectedId ? getAvatar(selectedId) : undefined;
  const locked = selected?.tier === "exclusive"
    ? !isAvatarUnlocked(selected.id, rankKey)
    : false;
  const requiredRank = selected?.rankRequired ? getRank(selected.rankRequired) : undefined;

  const effectiveSaving = saving || savingLocal;
  const effectiveError = error ?? errorLocal;
  const choose = async () => {
    if (!selectedId || locked || effectiveSaving) return;
    setSavingLocal(true);
    setErrorLocal(null);
    try {
      await onChoose(selectedId);
    } catch (err) {
      setErrorLocal(err instanceof Error ? err.message : "Could not save avatar");
    } finally {
      setSavingLocal(false);
    }
  };

  const surprise = () => {
    const unlocked = AVATARS.filter((avatar) => isAvatarUnlocked(avatar.id, rankKey));
    if (!unlocked.length) return;
    const picked = unlocked[Math.floor(Math.random() * unlocked.length)];
    setSelectedId(picked.id);
    setSelectedCategory(picked.category);
  };

  if (!open) return null;

  const categories: readonly (AvatarCategory | "All" | "Unlocked" | "Exclusive")[] = firstSignup
    ? ["All", "Unlocked", ...AVATAR_CATEGORIES.filter((item) => item !== "Exclusive")]
    : ["All", "Unlocked", "Exclusive", ...AVATAR_CATEGORIES.filter((item) => item !== "Exclusive")];

  const availableAvatars = visible.filter((avatar) => isAvatarUnlocked(avatar.id, rankKey));
  const lockedAvatars = visible.filter((avatar) => !isAvatarUnlocked(avatar.id, rankKey));

  const renderTile = (avatar: AvatarDefinition) => {
    const isLocked = !isAvatarUnlocked(avatar.id, rankKey);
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
          if (isLocked) {
            setLockedAvatarId(avatar.id);
            return;
          }
          setSelectedId(avatar.id);
          setSelectedCategory(avatar.category);
        }}
        className="relative aspect-square min-h-11 min-w-11 rounded-full bg-transparent outline-none transition-transform duration-150 focus-visible:ring-2 focus-visible:ring-[#38c0ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0D0B]"
        style={{
          borderColor: selectedTile ? "#38c0ff" : "#222c27",
          boxShadow: selectedTile ? "0 0 0 2px #38c0ff" : undefined,
          transform: selectedTile ? "scale(1.03)" : undefined,
        }}
      >
        <Avatar avatar={avatar.id} alt="" size={64} className="!h-full !w-full" selected={selectedTile && !isLocked} locked={isLocked} />
        {selectedTile && !isLocked && (
          <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-[#38c0ff] text-[#0B0D0B]" aria-hidden="true">
            <Check size={13} strokeWidth={3} />
          </span>
        )}
      </button>
    );
  };

  const tileGrid = (
    <div className="space-y-4">
      <section>
        <h3 className="mb-2 text-sm font-semibold text-[#F5F7F2]">Available</h3>
        <div
          ref={rootRef}
          className="grid grid-cols-4 gap-3 md:grid-cols-6"
          role="radiogroup"
          aria-label="Available avatars"
        >
          {availableAvatars.map(renderTile)}
        </div>
      </section>
      {!firstSignup && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-[#F5F7F2]">Locked</h3>
          <div className="grid grid-cols-4 gap-3 md:grid-cols-6" aria-label="Locked avatars">
            {lockedAvatars.map(renderTile)}
          </div>
        </section>
      )}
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
        className="h-full w-full overflow-hidden glass-surface md:h-[600px] md:w-[880px] md:rounded-2xl md:border md:border-[rgba(255,255,255,0.08)]"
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

            <div className="md:hidden px-4 pt-4 text-center">
              {selected ? (
                <>
                  <Avatar avatar={selected.id} alt={selected.name} size={160} priority />
                  <p className="mt-4 font-heading text-[17px] font-semibold" style={{ fontFamily: "Sora, var(--font-heading), sans-serif" }}>{selected.name}</p>
                  <p className="mt-1 text-xs text-muted">{selected.spec ?? selected.name}</p>
                  {selected.tier === "exclusive" && (
                    <span className="mt-2 inline-block rounded-full bg-[#18211c] px-2 py-0.5 text-[11px] text-[#7f8c85]">Exclusive</span>
                  )}
                  {locked && (
                    <span className="mt-2 inline-block rounded-full bg-[#18211c] px-2 py-0.5 text-[11px] text-[#7f8c85]">Locked</span>
                  )}
                </>
              ) : (
                <span className="mx-auto mt-4 block h-40 w-40 rounded-full border border-[#222c27] bg-[#121a16]" aria-label="No avatar selected" />
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-4">
              {visible.length ? tileGrid : (
                <p className="text-muted p-6 text-center text-sm">No avatars in this category.</p>
              )}
            </div>
          </div>

          <aside className="hidden w-[360px] border-l border-[#222c27] bg-[#101410] p-5 md:flex md:flex-col">
            <div className="pt-2 text-center">
              {selected ? (
                <>
                  <Avatar avatar={selected.id} alt={selected.name} size={160} priority />
                  <p className="mt-4 font-heading text-[17px] font-semibold" style={{ fontFamily: "Sora, var(--font-heading), sans-serif" }}>{selected.name}</p>
                  <p className="mt-1 text-xs text-muted">{selected.spec ?? selected.name}</p>
                  {selected.tier === "exclusive" && (
                    <span className="mt-2 inline-block rounded-full bg-[#18211c] px-2 py-0.5 text-[11px] text-[#7f8c85]">Exclusive</span>
                  )}
                  {locked && (
                    <span className="mt-2 inline-block rounded-full bg-[#18211c] px-2 py-0.5 text-[11px] text-[#7f8c85]">Locked</span>
                  )}
                </>
              ) : (
                <span className="mx-auto block h-40 w-40 rounded-full border border-[#222c27] bg-[#121a16]" aria-label="No avatar selected" />
              )}
            </div>
            <div className="mt-4">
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
              {effectiveError && <p className="text-sm text-[#F87171]" role="alert">{effectiveError}</p>}
              <button type="button" onClick={surprise} className="h-10 w-full rounded-lg border border-[#222c27] bg-[#18211c] text-sm font-semibold text-[#38c0ff]">
                <Shuffle size={15} className="mr-1 inline" /> Surprise me
              </button>
              {selectedId && selectedId !== currentAvatarId && (
                <button
                  type="button"
                  disabled={!selected || locked || effectiveSaving}
                  onClick={choose}
                  className="h-11 w-full rounded-[10px] bg-[#38c0ff] text-sm font-bold text-[#0B0D0B] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {effectiveSaving ? "Saving..." : "Save avatar"}
                </button>
              )}
            </div>
          </aside>
        </div>

        <div className="fixed bottom-0 left-0 right-0 border-t border-[#222c27] bg-[#101410] p-3 pb-[max(12px,env(safe-area-inset-bottom))] md:hidden">
          {effectiveError && <p className="mb-2 text-sm text-[#F87171]" role="alert">{error}</p>}
          <div className="mb-2 flex">
            <button type="button" onClick={surprise} className="h-9 rounded-lg border border-[#222c27] bg-[#18211c] px-3 text-xs font-semibold text-[#38c0ff]">
              <Shuffle size={14} className="mr-1 inline" /> Surprise me
            </button>
          </div>
          {selectedId && selectedId !== currentAvatarId && (
            <button
              type="button"
              disabled={!selected || locked || effectiveSaving}
              onClick={choose}
              className="h-11 w-full rounded-[10px] bg-[#38c0ff] text-sm font-bold text-[#0B0D0B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {effectiveSaving ? "Saving..." : "Save avatar"}
            </button>
          )}
        </div>
      </div>
    </div>
    {lockedAvatarId && (
      <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="presentation" onMouseDown={() => setLockedAvatarId(null)}>
        <div className="glass-surface w-full max-w-sm rounded-2xl border border-[#222c27] p-5" onMouseDown={(e) => e.stopPropagation()}>
          {(() => {
            const avatar = getAvatar(lockedAvatarId);
            const reqRank = avatar?.rankRequired ? getRank(avatar.rankRequired) : undefined;
            return (
              <>
                <div className="mx-auto h-24 w-24">
                  <Avatar avatar={lockedAvatarId} alt={avatar?.name ?? ""} size={96} imageSize="display" />
                </div>
                <p className="mt-3 text-center font-heading text-lg font-semibold">{avatar?.name}</p>
                <p className="mt-1 text-center text-sm text-muted">Unlocks at {reqRank?.name ?? "Validator"}</p>
                <p className="mt-1 text-center text-xs text-muted">Your rank: {getRank(rankKey)?.name ?? rankKey}</p>
                <button type="button" onClick={() => setLockedAvatarId(null)} className="mt-4 h-10 w-full rounded-[10px] bg-[#38c0ff] text-sm font-bold text-[#0B0D0B]">
                  Got it
                </button>
              </>
            );
          })()}
        </div>
      </div>
    )}
    </OverlayPortal>
  );
}

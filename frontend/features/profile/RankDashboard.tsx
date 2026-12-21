"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { getRank, type MeRank, type RankLadderItem } from "@square/shared";
import { RankIcon } from "@/components/rank/RankBadge";
import { BackButton } from "@/components/ui/back-button";
import { QueryError } from "@/components/ui/query-error";

const nf = new Intl.NumberFormat("en-US");
function fmt(n: number | null | undefined): string {
  return n == null ? "" : nf.format(n);
}
function pct(n: number): string {
  return `${Math.max(0, Math.min(100, n))}%`;
}
function dateLabel(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}
function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Hero({ me }: { me: MeRank }) {
  const def = getRank(me.rank);
  const nextDef = me.nextRank ? getRank(me.nextRank) : null;
  const showNumbers = me.xpTotal != null;
  return (
    <div className="px-0 py-2">
      <div className="text-center">
        <div
          className="font-heading tabular-nums"
          style={{ fontSize: "clamp(32px, 8vw, 40px)", fontWeight: 700, lineHeight: 1.05, color: "var(--profile-text)" }}
        >
          {showNumbers ? fmt(me.xpTotal) : pct(me.progressPercent)}
        </div>
        <div
          className="mt-0.5 text-[11px] font-semibold uppercase tracking-widest"
          style={{ color: "var(--profile-muted)" }}
        >
          {showNumbers ? "total XP" : "progress"}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-center gap-2">
        <span className={me.isMaxRank ? "rank-glow" : ""}>
          <RankIcon rankKey={me.rank} size={24} />
        </span>
        <span className="font-kaushan" style={{ fontSize: 22, color: def?.color, lineHeight: 1 }}>
          {def?.name ?? me.rank}
        </span>
      </div>

      {me.isMaxRank || !me.nextRank ? (
        <p className="mt-3 text-center text-sm font-medium" style={{ color: "var(--profile-muted)" }}>
          You reached the top
        </p>
      ) : (
        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-2 font-kaushan" style={{ fontSize: 14 }}>
            <span style={{ color: def?.color }}>{def?.name ?? me.rank}</span>
            <span style={{ color: nextDef?.color }}>{nextDef?.name ?? me.nextRank}</span>
          </div>
          <div
            className="mt-1.5 h-2 overflow-hidden rounded-full"
            style={{ background: "var(--profile-chip)" }}
          >
            <div
              className="h-full rounded-full transition-all"
              style={{ width: pct(me.progressPercent), background: def?.color ?? "var(--profile-blue)" }}
            />
          </div>
          {showNumbers && (
            <p className="mt-1.5 text-center text-xs" style={{ color: "var(--profile-muted)" }}>
              {fmt(me.xpToNext)} XP to {nextDef?.name ?? me.nextRank}
            </p>
          )}
        </div>
      )}
      {me.frozen && (
        <p className="mt-2 text-center text-[11px]" style={{ color: "var(--profile-muted)" }}>
          XP frozen
        </p>
      )}
    </div>
  );
}

function LadderRow({
  item,
  me,
  open,
  onToggle,
  currentRef,
}: {
  item: RankLadderItem;
  me: MeRank;
  open: boolean;
  onToggle: () => void;
  currentRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const def = getRank(item.key);
  const achieved = item.state === "achieved" || item.state === "current";
  const color = achieved ? (def?.color ?? "var(--profile-muted)") : "var(--profile-muted)";
  const nameColor = achieved ? (def?.color ?? "var(--profile-muted)") : "var(--profile-muted)";
  const isCurrent = item.state === "current";
  const isNext = item.state === "next";
  const showNumbers = me.xpTotal != null && item.minXp != null;
  const toGo = showNumbers ? Math.max(0, item.minXp! - me.xpTotal!) : null;
  return (
    <div
      ref={currentRef}
      data-testid="ladder-row"
      data-state={item.state}
      className="relative flex items-center gap-3 rounded-2xl px-3 py-1.5 transition-colors hover:bg-[var(--surface-hi)]"
      style={{
        minHeight: "var(--ladder-row-h, 44px)",
        background: isCurrent ? "var(--surface-hi)" : "transparent",
        borderBottom: "1px solid var(--profile-line)",
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center text-left"
        style={{ gap: 12, minHeight: "var(--ladder-row-h, 56px)", padding: 0, background: "none", border: 0, cursor: "pointer" }}
      >
        <span
          className="inline-flex shrink-0 items-center justify-center rounded-full"
          style={{
            width: 32,
            height: 32,
            background: achieved ? `${def?.color ?? "var(--profile-blue)"}1f` : "var(--profile-chip)",
            boxShadow: achieved ? `inset 0 0 0 1px ${def?.color ?? "var(--profile-blue)"}55` : "none",
          }}
        >
          <RankIcon rankKey={item.key} size={16} color={color} opacity={achieved ? 1 : 0.5} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-kaushan" style={{ fontSize: 16, color: nameColor, textTransform: "none", lineHeight: 1.1 }}>
            {def?.name ?? item.key}
          </span>
          {item.state === "achieved" && item.achievedAt && (
            <span className="block text-[12px]" style={{ color: "var(--profile-muted)" }}>
              Reached {dateLabel(item.achievedAt)}
            </span>
          )}
          {isCurrent && (
            <span className="block text-[12px]" style={{ color: "var(--profile-blue)" }}>
              You are here
            </span>
          )}
          {isNext && (
            <span className="block text-[12px]" style={{ color: "var(--profile-blue)" }}>
              Next{showNumbers && toGo != null ? ` · ${fmt(toGo)} XP to go` : ""}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {showNumbers && (
            <span className="tabular-nums text-[13px]" style={{ color: "var(--profile-muted)" }}>
              {item.position === 1 ? "Start" : fmt(item.minXp)}
            </span>
          )}
          {achieved && (
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-label="Achieved"
            >
              <path d="M3 8l3.5 3.5L13 5" />
            </svg>
          )}
        </span>
      </button>
      {open && (
        <div className="px-1 pb-2 pt-1 text-[12px]" style={{ color: "var(--profile-muted)" }}>
          <div className="pl-12">
            {item.state === "locked" && showNumbers && toGo != null && (
              <span>
                {fmt(item.minXp)} XP needed, {fmt(toGo)} to go
              </span>
            )}
            {item.state === "achieved" && item.achievedAt && <span>Reached {dateLabel(item.achievedAt)}</span>}
            {isCurrent && (
              <span>
                {me.isMaxRank
                  ? "Top rank"
                  : showNumbers
                    ? `${fmt(me.xpToNext)} XP to ${getRank(me.nextRank ?? "")?.name ?? me.nextRank}`
                    : `${pct(me.progressPercent)} complete`}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function LadderSkeleton() {
  return (
    <div data-testid="ladder-skeleton" className="space-y-2">
      {Array.from({ length: 13 }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-2xl"
          style={{ minHeight: "var(--ladder-row-h, 44px)", background: "var(--profile-chip)" }}
        />
      ))}
    </div>
  );
}

export function RankDashboard() {
  const rank = useQuery({ queryKey: ["rank", "me"], queryFn: () => api.getMyRank() });
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me() });

  const [openKey, setOpenKey] = useState<string | null>(null);
  const currentRowRef = useRef<HTMLDivElement | null>(null);

  const data = rank.data;
  const display = [...(data?.ladder ?? [])].reverse();

  if (rank.isError && !rank.data) return <QueryError onRetry={() => rank.refetch()} />;
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-[640px] px-4 py-5 sm:px-6 sm:py-6">
        <div className="mb-5 h-9 w-44 animate-pulse rounded" style={{ background: "var(--profile-chip)" }} />
        <div
          className="rounded-2xl border p-5 sm:p-6"
          style={{ borderColor: "var(--profile-line)", background: "var(--profile-panel)" }}
        >
          <div className="mx-auto h-12 w-32 animate-pulse rounded" style={{ background: "var(--profile-chip)" }} />
        </div>
        <div className="mt-5">
          <LadderSkeleton />
        </div>
      </div>
    );
  }

  const jump = () => currentRowRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 py-5 sm:px-6 sm:py-6">
      <header className="mb-5 flex items-center gap-3">
        <BackButton fallback={me.data ? `/u/${me.data.username}` : "/home"} />
        <div className="min-w-0">
          <h1 className="font-heading text-xl font-semibold sm:text-2xl">Rank &amp; Reputation</h1>
          <p className="text-sm" style={{ color: "var(--profile-muted)" }}>
            How you grow on the Square.
          </p>
        </div>
      </header>

      <Hero me={data} />

      <div className="mt-6 flex items-center justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: "var(--profile-muted)" }}>

        </h2>
        <button
          type="button"
          onClick={jump}
          className="text-[13px] font-semibold"
          style={{ color: "var(--profile-blue)", minHeight: 32 }}
        >
          Jump to my rank
        </button>
      </div>

      <div className="mt-2" data-testid="ladder">
        {display.map((item) => (
          <LadderRow
            key={item.key}
            item={item}
            me={data}
            open={openKey === item.key}
            onToggle={() => setOpenKey((k) => (k === item.key ? null : item.key))}
            currentRef={item.state === "current" ? currentRowRef : undefined}
          />
        ))}
      </div>
    </div>
  );
}


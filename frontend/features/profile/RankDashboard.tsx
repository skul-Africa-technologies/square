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
    <section className="rounded-xl border bg-surface p-5" style={{ borderColor: "var(--profile-line)" }}>
      <div className="text-center">
        <div className="font-heading tabular-nums" style={{ fontSize: "clamp(40px, 9vw, 44px)", fontWeight: 700, lineHeight: 1.05 }}>
          {showNumbers ? fmt(me.xpTotal) : pct(me.progressPercent)}
        </div>
        <div className="mt-1 text-[11px] uppercase tracking-wide" style={{ color: "var(--profile-muted)" }}>
          {showNumbers ? "total XP" : "progress"}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-2">
        <span className={me.isMaxRank ? "rank-glow" : ""}>
          <RankIcon rankKey={me.rank} size={26} />
        </span>
        <span className="font-kaushan" style={{ fontSize: 24, color: def?.color }}>
          {def?.name ?? me.rank}
        </span>
      </div>

      {me.isMaxRank || !me.nextRank ? (
        <p className="mt-4 text-center text-sm" style={{ color: "var(--profile-muted)" }}>You reached the top</p>
      ) : (
        <div className="mt-4">
          <div className="flex items-baseline justify-between font-kaushan" style={{ fontSize: 16 }}>
            <span style={{ color: def?.color }}>{def?.name ?? me.rank}</span>
            <span style={{ color: nextDef?.color }}>{nextDef?.name ?? me.nextRank}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full" style={{ background: "var(--profile-chip)" }}>
            <div className="h-full rounded-full" style={{ width: pct(me.progressPercent), background: def?.color ?? "var(--profile-blue)" }} />
          </div>
          {showNumbers && (
            <p className="mt-1.5 text-center text-xs" style={{ color: "var(--profile-muted)" }}>
              {fmt(me.xpToNext)} XP to {nextDef?.name ?? me.nextRank}
            </p>
          )}
        </div>
      )}
      {me.frozen && <p className="mt-2 text-center text-[11px]" style={{ color: "var(--profile-muted)" }}>XP frozen</p>}
    </section>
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
  const color = achieved ? def?.color : "var(--profile-muted)";
  const nameColor = achieved ? def?.color : "var(--profile-muted)";
  const isCurrent = item.state === "current";
  const isNext = item.state === "next";
  const showNumbers = me.xpTotal != null && item.minXp != null;
  const toGo = showNumbers ? Math.max(0, item.minXp! - me.xpTotal!) : null;
  return (
    <div
      ref={currentRef}
      data-testid="ladder-row"
      data-state={item.state}
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        gap: 12,
        minHeight: "var(--ladder-row-h, 52px)",
        padding: "0 12px",
        borderRadius: 12,
        background: isCurrent ? "var(--surface-hi)" : "transparent",
        borderBottom: "1px solid var(--profile-line)",
      }}
    >
      {isCurrent && <span aria-hidden="true" style={{ position: "absolute", left: 0, top: 8, bottom: 8, width: 3, borderRadius: 2, background: def?.color }} />}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center text-left"
        style={{ gap: 12, minHeight: "var(--ladder-row-h, 52px)", padding: "0", background: "none", border: 0, cursor: "pointer" }}
      >
        <span className={isCurrent ? "rank-glow" : ""}>
          <RankIcon rankKey={item.key} size={20} color={color} opacity={achieved ? 1 : 0.5} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-kaushan" style={{ fontSize: 18, color: nameColor, textTransform: "none" }}>
            {def?.name ?? item.key}
          </span>
          {item.state === "achieved" && item.achievedAt && (
            <span className="block text-[12px]" style={{ color: "var(--profile-muted)" }}>Reached {dateLabel(item.achievedAt)}</span>
          )}
          {isCurrent && (
            <span className="block text-[12px]" style={{ color: "var(--profile-blue)" }}>You are here</span>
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
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Achieved">
              <path d="M3 8l3.5 3.5L13 5" />
            </svg>
          )}
        </span>
      </button>
      {open && (
        <div className="px-1 pb-2 text-[12px]" style={{ color: "var(--profile-muted)" }}>
          {item.state === "locked" && showNumbers && toGo != null && (
            <span>{fmt(item.minXp)} XP needed, {fmt(toGo)} to go</span>
          )}
          {item.state === "achieved" && item.achievedAt && <span>Reached {dateLabel(item.achievedAt)}</span>}
          {isCurrent && (
            <span>{me.isMaxRank ? "Top rank" : showNumbers ? `${fmt(me.xpToNext)} XP to ${getRank(me.nextRank ?? "")?.name ?? me.nextRank}` : `${pct(me.progressPercent)} complete`}</span>
          )}
        </div>
      )}
    </div>
  );
}

function LadderSkeleton() {
  return (
    <div data-testid="ladder-skeleton">
      {Array.from({ length: 13 }).map((_, i) => (
        <div key={i} style={{ minHeight: "var(--ladder-row-h, 52px)", borderRadius: 12, background: "var(--profile-chip)", marginBottom: 4 }} />
      ))}
    </div>
  );
}

export function RankDashboard() {
  const rank = useQuery({ queryKey: ["rank", "me"], queryFn: () => api.getMyRank() });
  const me = useQuery({ queryKey: ["me"], queryFn: () => api.me(), staleTime: 30_000 });

  const [openKey, setOpenKey] = useState<string | null>(null);
  const currentRowRef = useRef<HTMLDivElement | null>(null);

  const data = rank.data;
  const display = [...(data?.ladder ?? [])].reverse();

  if (rank.isError) return <QueryError onRetry={() => rank.refetch()} />;
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-[640px] p-4 md:p-6">
        <div className="mb-4 h-9 w-40 rounded" style={{ background: "var(--profile-chip)" }} />
        <div className="rounded-xl border bg-surface p-5" style={{ borderColor: "var(--profile-line)" }}><div className="mx-auto h-12 w-32 rounded" style={{ background: "var(--profile-chip)" }} /></div>
        <div className="mt-5"><LadderSkeleton /></div>
      </div>
    );
  }

  const jump = () => currentRowRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });

  return (
    <div className="mx-auto w-full max-w-[640px] p-4 md:p-6">
      <header className="mb-4 flex items-center gap-2">
        <BackButton fallback={me.data ? `/u/${me.data.username}` : "/home"} />
        <div className="min-w-0">
          <h1 className="font-heading text-xl font-semibold">Rank &amp; Reputation</h1>
          <p className="text-sm" style={{ color: "var(--profile-muted)" }}>How you grow on the Square.</p>
        </div>
      </header>

      <Hero me={data} />

      <div className="mt-5 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--profile-muted)" }}>The Ladder</h2>
        <button type="button" onClick={jump} className="text-[13px] font-semibold" style={{ color: "var(--profile-blue)" }}>Jump to my rank</button>
      </div>

      <div className="mt-1" data-testid="ladder">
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
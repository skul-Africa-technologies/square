"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Username } from "@/components/ui/Username";
import {
  getGreetingPeriod,
  getSeasonalPill,
  resolveSeasonId,
  SEASONS,
} from "@/lib/seasons";

const subscribeToLocalClock = (callback: () => void) => {
  const update = () => {
    document.documentElement.dataset.squareSeason = resolveSeasonId(new Date()) ?? "normal";
    callback();
  };
  window.addEventListener("focus", update);
  document.addEventListener("visibilitychange", update);
  const timer = window.setInterval(update, 60_000);
  return () => {
    window.removeEventListener("focus", update);
    document.removeEventListener("visibilitychange", update);
    window.clearInterval(timer);
  };
};

const getMinuteSnapshot = () => Math.floor(Date.now() / 60_000);
const getServerMinuteSnapshot = () => 0;
const getSeasonSnapshot = () => resolveSeasonId(new Date()) ?? "";
const getServerSeasonSnapshot = () => "";

export function useSeasonId(): string | null {
  return useSyncExternalStore(
    subscribeToLocalClock,
    getSeasonSnapshot,
    getServerSeasonSnapshot,
  ) || null;
}

export function SeasonalGreetingHero({
  user,
  seasonId,
  desktop = false,
}: {
  user?: { username: string; rank?: string | null } | null;
  seasonId: string;
  desktop?: boolean;
}) {
  useSyncExternalStore(
    subscribeToLocalClock,
    getMinuteSnapshot,
    getServerMinuteSnapshot,
  );
  const season = SEASONS.find((item) => item.id === seasonId);
  if (!season) return null;

  const date = new Date();
  const copy = season.copy.periods[getGreetingPeriod(date)];
  const [greetingStart, greetingAccent] = copy.greeting.split(" ");
  const pill = seasonId === "christmas" ? getSeasonalPill(date) : null;

  return (
    <section
      role="banner"
      aria-label="Seasonal greeting"
      data-testid="seasonal-hero"
      className={`seasonal-hero relative isolate overflow-hidden rounded-[20px] text-white ${
        desktop ? "min-h-[220px] mb-5 md:mb-0" : "h-[180px] w-full"
      }`}
    >
      <picture aria-hidden="true" className="absolute inset-0 z-underlay block">
        <source media="(max-width: 767px)" srcSet={season.mobileAsset} width={800} height={400} />
        {/* Decorative seasonal artwork; explicit dimensions reserve the image box. */}
        <img
          src={season.desktopAsset}
          alt=""
          width={1600}
          height={530}
          fetchPriority="high"
          loading="eager"
          decoding="async"
          className="h-full w-full object-cover"
        />
      </picture>
      <div
        aria-hidden="true"
        className="absolute inset-0 z-backdrop bg-[linear-gradient(90deg,rgba(8,12,9,0)_0%,rgba(8,12,9,0.12)_38%,rgba(8,12,9,0.88)_53%,rgba(8,12,9,0.92)_100%)]"
      />
      <div className={`seasonal-hero-content ml-auto flex h-full min-w-0 flex-col justify-center ${
        desktop ? "w-[49%] px-5 py-4 md:px-8" : "w-[48%] px-3 py-3"
      }`}>
        <p
          className={`m-0 truncate font-[var(--font-kaushan)] leading-[1.05] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] ${
            desktop ? "text-[24px] md:text-[28px]" : "text-[18px] min-[380px]:text-[20px]"
          }`}
          data-testid="seasonal-greeting"
          aria-live="polite"
        >
          <span>{greetingStart} </span>
          <span className="text-lime">{greetingAccent ?? ""}{greetingAccent ? "," : ""}</span>
        </p>
        <div className="mt-1 min-w-0">
          <p
            className={`seasonal-hero-username m-0 min-w-0 truncate leading-tight ${
              desktop ? "text-[24px] md:text-[28px]" : "text-[14px] min-[380px]:text-[16px]"
            }`}
            data-testid="seasonal-hero-username"
            title={user?.username}
          >
            {user ? <Username user={user} size={desktop ? 28 : 16} /> : "…"}
          </p>
          <span aria-hidden="true" className="mt-1 block h-[2px] w-12 rounded-full bg-lime shadow-[0_0_8px_rgba(182,255,59,0.75)]" />
        </div>
        <p
          className={`mt-2 max-w-full text-white drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)] ${
            desktop ? "text-[12px] leading-[1.35] md:text-[13px]" : "text-[10px] leading-[1.25] min-[380px]:text-[11px]"
          }`}
          data-testid="seasonal-tagline"
        >
          {copy.tagline}
        </p>
        {pill && (
          <span className="mt-2 inline-flex w-fit items-center rounded-full border border-[rgba(182,255,59,0.45)] bg-[rgba(8,12,9,0.72)] px-2 py-0.5 text-[10px] font-semibold text-lime shadow-sm">
            {pill}
          </span>
        )}
        {desktop && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }))}
              className="inline-flex h-[44px] items-center justify-center whitespace-nowrap rounded-[12px] bg-lime px-4 font-[var(--font-inter)] text-[13px] font-semibold text-bg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-strong md:text-[14px]"
              aria-label="Find people"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.47" /><path d="M16 3.13a4 4 0 0 1 0 5.74" /></svg>
              Find people
            </button>
            <Link
              href="/explore"
              prefetch={false}
              className="inline-flex h-[44px] items-center justify-center whitespace-nowrap rounded-[12px] border border-[rgba(255,255,255,0.12)] bg-[rgba(11,13,11,0.35)] px-4 font-[var(--font-inter)] text-[13px] font-semibold text-[var(--text)] backdrop-blur-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-strong md:text-[14px]"
            >
              Explore
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

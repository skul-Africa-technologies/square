export type SeasonConfig = {
  id: string;
  start: `${number}-${number}`;
  end: `${number}-${number}`;
  desktopAsset: string;
  mobileAsset: string;
  copy: {
    periods: Record<GreetingPeriod, { greeting: string; tagline: string }>;
    pill: {
      christmas: string;
      newYear: string;
    };
  };
};

export type GreetingPeriod = "morning" | "afternoon" | "evening" | "night";

export const GREETING_COPY: Record<GreetingPeriod, { greeting: string; tagline: string }> = {
  morning: {
    greeting: "Good morning",
    tagline: "May your day be filled with purpose, progress and joy.",
  },
  afternoon: {
    greeting: "Good afternoon",
    tagline: "Keep the momentum going. Your people are here.",
  },
  evening: {
    greeting: "Good evening",
    tagline: "Catch up and see what your squad built today.",
  },
  night: {
    greeting: "Good night",
    tagline: "Rest well. Big things tomorrow.",
  },
};

export const SEASONS: SeasonConfig[] = [
  {
    id: "christmas",
    start: "12-01",
    end: "01-05",
    desktopAsset: "/seasonal/christmas/hero-desktop.webp",
    mobileAsset: "/seasonal/christmas/hero-mobile.webp",
    copy: {
      periods: GREETING_COPY,
      pill: {
        christmas: "Merry Christmas!",
        newYear: "Happy New Year!",
      },
    },
  },
];

function isWithinRange(date: Date, start: string, end: string): boolean {
  const monthDay = (value: string) => {
    const [month, day] = value.split("-").map(Number);
    return month * 100 + day;
  };
  const today = (date.getMonth() + 1) * 100 + date.getDate();
  const from = monthDay(start);
  const to = monthDay(end);
  return from <= to ? today >= from && today <= to : today >= from || today <= to;
}

export function resolveSeasonId(
  date: Date = new Date(),
  override: string | undefined = process.env.NEXT_PUBLIC_SEASON_OVERRIDE,
): string | null {
  if (override === "off" || override === "normal") return null;
  if (override && override !== "auto") {
    return SEASONS.some((season) => season.id === override) ? override : null;
  }
  return SEASONS.find((season) => isWithinRange(date, season.start, season.end))?.id ?? null;
}

export function isSeasonDate(
  seasonId: string,
  date: Date,
): boolean {
  const season = SEASONS.find((item) => item.id === seasonId);
  return season ? isWithinRange(date, season.start, season.end) : false;
}

export function getGreetingPeriod(date: Date): GreetingPeriod {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 5 * 60 && minutes < 12 * 60) return "morning";
  if (minutes >= 12 * 60 && minutes < 17 * 60) return "afternoon";
  if (minutes >= 17 * 60 && minutes < 21 * 60) return "evening";
  return "night";
}

export function getSeasonalPill(date: Date): string | null {
  const christmas = SEASONS.find((season) => season.id === "christmas");
  if (!christmas) return null;
  const key = `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  if (["12-24", "12-25", "12-26"].includes(key)) return christmas.copy.pill.christmas;
  if (["12-31", "01-01", "01-02"].includes(key)) return christmas.copy.pill.newYear;
  return null;
}

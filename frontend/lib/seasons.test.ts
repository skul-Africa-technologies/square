import { describe, expect, it } from "vitest";
import {
  getGreetingPeriod,
  getSeasonalPill,
  resolveSeasonId,
} from "./seasons";

describe("season dates in the local timezone", () => {
  it.each([
    [new Date(2026, 10, 30, 12), null],
    [new Date(2026, 11, 1, 0), "christmas"],
    [new Date(2027, 0, 5, 23, 59), "christmas"],
    [new Date(2027, 0, 6, 0), null],
  ])("resolves %s to %s", (date, expected) => {
    expect(resolveSeasonId(date, "auto")).toBe(expected);
  });

  it("supports forcing a season on and off", () => {
    const date = new Date(2026, 6, 1);
    expect(resolveSeasonId(date, "christmas")).toBe("christmas");
    expect(resolveSeasonId(new Date(2026, 11, 25), "off")).toBeNull();
  });
});

describe("time-aware greeting periods", () => {
  it.each([
    [4, 59, "night"],
    [5, 0, "morning"],
    [11, 59, "morning"],
    [12, 0, "afternoon"],
    [16, 59, "afternoon"],
    [17, 0, "evening"],
    [20, 59, "evening"],
    [21, 0, "night"],
  ] as const)("uses the correct greeting at %02d:%02d", (hour, minute, expected) => {
    expect(getGreetingPeriod(new Date(2026, 11, 25, hour, minute))).toBe(expected);
  });
});

describe("seasonal greeting pills", () => {
  it.each([
    [new Date(2026, 11, 24), "Merry Christmas!"],
    [new Date(2026, 11, 26), "Merry Christmas!"],
    [new Date(2026, 11, 31), "Happy New Year!"],
    [new Date(2027, 0, 2), "Happy New Year!"],
    [new Date(2027, 0, 3), null],
  ])("returns the configured pill on %s", (date, expected) => {
    expect(getSeasonalPill(date)).toBe(expected);
  });
});

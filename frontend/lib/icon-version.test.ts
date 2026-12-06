import { describe, expect, it } from "vitest";
import { reconcileIconVersion, shouldNotifyIconChange, type IconVersionState } from "./icon-version";

const initial: IconVersionState = {
  season: "normal",
  normalHash: "normal-a",
  christmasHash: "christmas-a",
};

describe("installed icon version", () => {
  it("does not notify on first install or an unchanged version", () => {
    expect(shouldNotifyIconChange(null, initial, true, true)).toBe(false);
    expect(shouldNotifyIconChange(initial, initial, true, true)).toBe(false);
  });

  it("notifies for a permanent logo change", () => {
    expect(shouldNotifyIconChange(
      initial,
      { ...initial, normalHash: "normal-b" },
      true,
      false,
    )).toBe(true);
  });

  it("only notifies for a seasonal switch when enabled", () => {
    const christmas = { ...initial, season: "christmas" as const };
    expect(shouldNotifyIconChange(initial, christmas, true, false)).toBe(false);
    expect(shouldNotifyIconChange(initial, christmas, true, true)).toBe(true);
  });

  it("does not notify browser-tab users or when local storage is unavailable", () => {
    expect(shouldNotifyIconChange(initial, { ...initial, normalHash: "normal-b" }, false, true)).toBe(false);
    expect(reconcileIconVersion(undefined, initial, true, true)).toBe(false);
  });

  it("stores the first version without notifying and detects a later change", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    expect(reconcileIconVersion(storage, initial, true, true)).toBe(false);
    expect(reconcileIconVersion(storage, { ...initial, christmasHash: "christmas-b" }, true, false)).toBe(true);
  });
});

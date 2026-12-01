import { describe, expect, it } from "vitest";
import {
  MAX_DISTINCT_REACTIONS_PER_MESSAGE,
  MAX_REACTIONS_PER_USER_PER_MESSAGE,
  isAllowedReactionEmoji,
  normalizeReactionEmoji,
  setMyReactionSummary,
} from "../src/reactions";

describe("message reaction rules", () => {
  it("accepts fully-qualified RGI emoji and skin-tone sequences only", () => {
    expect(isAllowedReactionEmoji("❤️")).toBe(true);
    expect(isAllowedReactionEmoji("👍🏽")).toBe(true);
    expect(isAllowedReactionEmoji("👨‍👩‍👧‍👦")).toBe(true);
    expect(isAllowedReactionEmoji("❤")).toBe(false);
    expect(isAllowedReactionEmoji("not emoji")).toBe(false);
    expect(isAllowedReactionEmoji("")).toBe(false);
  });

  it("publishes the shared per-message limit and one reaction per user", () => {
    expect(MAX_DISTINCT_REACTIONS_PER_MESSAGE).toBe(20);
    expect(MAX_REACTIONS_PER_USER_PER_MESSAGE).toBe(1);
  });

  it("normalizes visually identical emoji (NFC, strips FE0F, keeps ZWJ and skin tones)", () => {
    expect(normalizeReactionEmoji("❤️")).toBe("❤");
    expect(normalizeReactionEmoji("❤")).toBe("❤");
    expect(normalizeReactionEmoji("👍🏽")).toBe("👍🏽");
    expect(normalizeReactionEmoji("👨‍👩‍👧‍👦")).toBe("👨‍👩‍👧‍👦");
  });

  it("adds, moves and removes the single reaction atomically in first-use order", () => {
    const initial = [
      { emoji: "👍", count: 2, me: false },
      { emoji: "❤", count: 1, me: false },
    ];
    // add
    const added = setMyReactionSummary(initial, "👍", "u1");
    expect(added).toEqual([
      { emoji: "👍", count: 3, me: true },
      { emoji: "❤", count: 1, me: false },
    ]);
    // move to a new emoji (old -1, new +1)
    const moved = setMyReactionSummary(added, "🔥", "u1");
    expect(moved).toEqual([
      { emoji: "👍", count: 2, me: false },
      { emoji: "❤", count: 1, me: false },
      { emoji: "🔥", count: 1, me: true },
    ]);
    // same emoji is a no-op (same reference)
    expect(setMyReactionSummary(moved, "🔥", "u1")).toBe(moved);
    // remove
    expect(setMyReactionSummary(moved, null, "u1")).toEqual([
      { emoji: "👍", count: 2, me: false },
      { emoji: "❤", count: 1, me: false },
    ]);
  });

  it("groups the heart with and without FE0F into one chip", () => {
    const withVs = [{ emoji: "❤️", count: 1, me: false }];
    const normalized = setMyReactionSummary(withVs, "❤", "u1");
    expect(normalized).toEqual([{ emoji: "❤️", count: 2, me: true }]);
  });

  it("rejects a new distinct emoji beyond the per-message cap", () => {
    const full = Array.from({ length: MAX_DISTINCT_REACTIONS_PER_MESSAGE }, (_, i) => ({
      emoji: `e${i}`,
      count: 1,
      me: false,
    }));
    expect(() => setMyReactionSummary(full, "🔥", "u1")).toThrow("Reaction limit reached");
  });
});
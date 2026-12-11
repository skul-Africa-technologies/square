import { describe, expect, it } from "vitest";
import {
  PERSIST_FORMAT,
  PERSIST_MAX_ENTRIES,
  isPayloadUsable,
  persistenceKey,
  selectPersistableEntries,
  type PersistedPayload,
} from "./persistence";

const now = 10 * 24 * 60 * 60 * 1000;

function payload(overrides: Partial<PersistedPayload> = {}): PersistedPayload {
  return {
    format: PERSIST_FORMAT,
    version: "1.0.0+abc",
    userId: "u1",
    savedAt: now - 60_000,
    entries: [{ key: ["me"], data: { id: "u1" }, updatedAt: now - 60_000 }],
    ...overrides,
  };
}

describe("persisted query cache", () => {
  it("keys the cache by app version and user id", () => {
    expect(persistenceKey("1.0.0+abc", "u1")).toContain("u1");
    expect(persistenceKey("1.0.0+abc", "u1")).not.toBe(persistenceKey("1.0.0+abc", "u2"));
  });

  it("accepts only the same user, version and age window", () => {
    const expected = { version: "1.0.0+abc", userId: "u1", now };
    expect(isPayloadUsable(payload(), expected)).toBe(true);
    expect(isPayloadUsable(payload({ userId: "u2" }), expected)).toBe(false);
    expect(isPayloadUsable(payload({ version: "0.9.0+old" }), expected)).toBe(false);
    expect(isPayloadUsable(payload({ savedAt: now - 25 * 60 * 60 * 1000 }), expected)).toBe(false);
    expect(isPayloadUsable(null, expected)).toBe(false);
  });

  it("never serves one user's cache to another after a switch", () => {
    // A stored payload for u1 must be rejected when the server says u2.
    expect(isPayloadUsable(payload({ userId: "u1" }), { version: "1.0.0+abc", userId: "u2", now })).toBe(false);
  });

  it("persists only successful, fresh responses and caps the count", () => {
    const entries: Parameters<typeof selectPersistableEntries>[0] = Array.from(
      { length: PERSIST_MAX_ENTRIES + 10 },
      (_, index) => ({
        queryKey: ["discover", index],
        state: { status: "success", data: { index }, dataUpdatedAt: now - index, error: null },
      }),
    );
    entries.push({
      queryKey: ["messages", "dm1"],
      state: { status: "error", data: undefined, dataUpdatedAt: 0, error: new Error("boom") },
    });
    entries.push({
      queryKey: ["too-old"],
      state: { status: "success", data: 1, dataUpdatedAt: now - 25 * 60 * 60 * 1000, error: null },
    });
    const selected = selectPersistableEntries(entries, now, now);
    expect(selected).toHaveLength(PERSIST_MAX_ENTRIES);
    expect(selected.some((entry) => entry.key[0] === "messages")).toBe(false);
    expect(selected.some((entry) => entry.key[0] === "too-old")).toBe(false);
  });
});

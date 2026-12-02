import { describe, expect, it } from "vitest";
import { mockApi } from "./mock";
import { friendlyErrorMessage } from "../errors";

describe("mock reaction realtime contract", () => {
  it("does not fabricate reaction updates without a real toggle", async () => {
    const events: unknown[] = [];
    const unsubscribe = mockApi.subscribeReactionEvents(
      "asset",
      "wc-general",
      event => events.push(event),
    );

    await new Promise(resolve => setTimeout(resolve, 550));
    unsubscribe();

    expect(events).toEqual([]);
  });
});

describe("mock reaction removal", () => {
  it("removes my reaction without an emoji body", async () => {
    const before = await mockApi.listPosts("wc-general");
    const target = before.items.find(p => p.id === "p2")!;
    expect(target.reactions?.find(r => r.emoji === "🔥")?.me).toBe(true);

    const result = await mockApi.removeMyReaction("asset", "wc-general", "p2", "test");
    const fire = result.reactions.find(r => r.emoji === "🔥");
    expect(fire?.me).toBe(false);
    expect(fire?.count).toBe(3);

    const repeated = await mockApi.removeMyReaction("asset", "wc-general", "p2", "test");
    expect(repeated.reactions.find(r => r.emoji === "🔥")?.count).toBe(3);
  });

  it("rejects an empty emoji on set", async () => {
    await expect(mockApi.setMyReaction("asset", "wc-general", "p2", "", "test")).rejects.toThrow(/non-empty emoji/);
  });
});

describe("reaction error messages", () => {
  it("maps API codes without exposing the technical error", () => {
    expect(friendlyErrorMessage({ code: "REACTION_LIMIT_REACHED" })).toBe("This message has too many different reactions.");
    expect(friendlyErrorMessage({ code: "EMOJI_NOT_ALLOWED" })).toBe("That reaction isn't available.");
    expect(friendlyErrorMessage({ code: "RATE_LIMITED" })).toBe("Slow down a little.");
    expect(friendlyErrorMessage({ issues: [{ code: "too_small" }] }, "Couldn't update your reaction. Try again."))
      .toBe("Couldn't update your reaction. Try again.");
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { mockApi } from "./mock";

describe("mockApi DM start and effective presence", () => {
  afterEach(async () => {
    await mockApi.updateSettings({ showOnline: true });
  });

  it("returns an existing conversation and restores it when hidden", async () => {
    await mockApi.hideConversation("dm7");

    await expect(mockApi.listConversations()).resolves.not.toContainEqual(
      expect.objectContaining({ id: "dm7" }),
    );
    await expect(mockApi.getOrCreateConversation("kemi-obi")).resolves.toEqual({
      conversationId: "dm7",
    });
    await expect(mockApi.getConversation("dm7")).resolves.toMatchObject({ id: "dm7" });
  });

  it("rejects self, blocked, and unknown targets with application error codes", async () => {
    await expect(mockApi.getOrCreateConversation("amaka-eze")).rejects.toMatchObject({
      code: "cannot_message_self",
      status: 422,
    });
    await expect(mockApi.getOrCreateConversation("victory-gray")).rejects.toMatchObject({
      code: "dm_blocked",
      status: 403,
    });
    await expect(mockApi.getOrCreateConversation("missing-person")).rejects.toMatchObject({
      code: "not_found",
      status: 404,
    });
  });

  it("never reports the viewer online after choosing to appear offline", async () => {
    await mockApi.updateSettings({ showOnline: false });

    await expect(mockApi.getSettings()).resolves.toMatchObject({ showOnline: false });
    await expect(mockApi.getPresence(["u1"])).resolves.toEqual({ u1: "offline" });
  });
});

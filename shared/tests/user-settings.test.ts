import { describe, expect, it } from "vitest";
import { userSettingsSchema, userSettingsUpdateSchema } from "../src/schemas";

const notifications = {
  directMessages: true,
  mentions: true,
  replies: true,
  eventReminders: true,
  communityAnnouncements: true,
  birthdays: false,
  reactions: false,
  inApp: true,
  email: true,
};

describe("user settings discoverability", () => {
  it("defaults existing settings payloads to discoverable", () => {
    expect(userSettingsSchema.parse({
      dmPolicy: "communities",
      showOnline: true,
      showBirthday: false,
      showCommunities: true,
      notifications,
    })).toMatchObject({ discoverable: true });
  });

  it("accepts an explicit discoverability preference", () => {
    expect(userSettingsUpdateSchema.parse({ discoverable: false })).toEqual({ discoverable: false });
  });
});

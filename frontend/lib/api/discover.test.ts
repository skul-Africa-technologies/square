import { describe, expect, it } from "vitest";
import { discoverResponseSchema } from "@square/shared";

describe("discoverResponseSchema", () => {
  it("fills omitted suggestion arrays from the current gateway response", () => {
    const response = discoverResponseSchema.parse({
      sections: [
        {
          id: "peopleYouMayKnow",
          items: [{ id: "member-2", username: "member-two", canMessage: true }],
        },
      ],
    });

    expect(response.sections[0]?.items[0]).toMatchObject({
      id: "member-2",
      username: "member-two",
      sharedCommunities: 0,
      sharedInterests: [],
      interests: [],
      canMessage: true,
    });
  });
});

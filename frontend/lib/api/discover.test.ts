import { describe, expect, it } from "vitest";
import { discoverResponseSchema, newSchoolPageSchema } from "@square/shared";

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
      rank: "nobis",
    });
  });

  it("defaults missing birthday and new-school ranks at the API boundary", () => {
    const response = discoverResponseSchema.parse({
      sections: [
        { id: "birthdays", items: [{ id: "member-2", username: "member-two" }] },
      ],
    });
    const page = newSchoolPageSchema.parse({
      items: [{ id: "member-3", username: "member-three", verifiedStudent: true }],
      nextCursor: null,
      hasMore: false,
    });

    expect(response.sections[0]).toMatchObject({
      items: [{ id: "member-2", username: "member-two", rank: "nobis" }],
    });
    expect(page.items[0]).toMatchObject({ rank: "nobis", verifiedStudent: true });
  });
});

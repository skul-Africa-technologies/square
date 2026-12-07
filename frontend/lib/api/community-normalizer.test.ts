import { describe, expect, it } from "vitest";
import { normalizeCommunityDetail, normalizeExploreCommunityPage } from "./community-normalizer";

describe("normalizeCommunityDetail", () => {
  it("defaults arrays and numeric counts when fields are absent", () => {
    const detail = normalizeCommunityDetail({
      id: "community-1",
      slug: "community-1",
      name: "Community",
    });

    expect(detail.assets).toEqual([]);
    expect(detail.community.memberCount).toBe(0);
    expect(detail.community.onlineCount).toBe(0);
    expect(detail.community.members).toEqual([]);
    expect(detail.community.tags).toEqual([]);
    expect(detail.community.roles).toEqual([]);
  });

  it("normalizes the legacy database response and tolerates missing asset arrays", () => {
    const detail = normalizeCommunityDetail({
      id: "community-2",
      slug: "community-two",
      name: "Community Two",
      member_count: "14",
      online_count: "3",
      icon_url: "https://images.example.test/community.webp",
      avatar: "CT",
      role: "owner",
    });

    expect(detail.community.memberCount).toBe(14);
    expect(detail.community.onlineCount).toBe(3);
    expect(detail.community.iconUrl).toBe("https://images.example.test/community.webp");
    expect(detail.community.joined).toBe(true);
    expect(detail.assets).toEqual([]);
  });

  it("normalizes SQL asset permissions and numeric ordering", () => {
    const detail = normalizeCommunityDetail({
      id: "community-3",
      slug: "community-three",
      name: "Community Three",
      assets: [{
        id: "asset-general",
        community_id: "community-3",
        name: "General",
        slug: "general",
        kind: "chat",
        category: "Community",
        catalog_key: "general",
        sort_order: "0",
        is_default: true,
        can_read_roles: ["owner", "moderator", "member"],
        can_post_roles: ["owner", "moderator", "member"],
        can_pin_roles: ["owner", "moderator"],
      }],
    });

    expect(detail.assets[0]).toMatchObject({
      communityId: "community-3",
      catalogKey: "general",
      order: 0,
      permissions: {
        canRead: ["owner", "moderator", "member"],
        canPost: ["owner", "moderator", "member"],
        canPin: ["owner", "moderator"],
      },
    });
  });

  it("normalizes discovery rows before community cards consume them", () => {
    const page = normalizeExploreCommunityPage({
      items: [{
        id: "community-4",
        slug: "community-four",
        name: "Community Four",
        member_count: "9",
        icon_thumb_url: "https://images.example.test/community-thumb.webp",
        relation: "member",
      }],
      nextCursor: null,
    });

    expect(page.items[0]).toMatchObject({
      memberCount: 9,
      iconThumbUrl: "https://images.example.test/community-thumb.webp",
      relation: "member",
      tags: [],
    });
  });
});

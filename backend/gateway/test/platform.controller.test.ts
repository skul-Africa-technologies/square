import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import type { DatabaseService, RedisRateLimiter } from "@square/kernel";
import { PlatformController } from "../src/platform.controller";
import { CloudinaryUploadError, MEDIA_STORAGE_MISCONFIGURED, uploadImageBuffer } from "../src/cloudinary";

vi.mock("../src/cloudinary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/cloudinary")>();
  return { ...actual, uploadImageBuffer: vi.fn() };
});
const uploadMock = vi.mocked(uploadImageBuffer);
const uploadedUrl = "https://res.cloudinary.com/demo/image/upload/v123/square/communities/community-1/icon.png";

const user = { id: "owner-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 };
const request = { user } as never;

function makeController(
  joinLimitAllowed = true,
  config = {
    UPLOADS_ENABLED: false,
    CLOUDINARY_CLOUD_NAME: "",
    CLOUDINARY_API_KEY: "",
    CLOUDINARY_API_SECRET: "",
  },
) {
  const query = vi.fn(async (..._args: unknown[]) => ({
    rows: [] as Record<string, unknown>[],
    rowCount: 0,
  }));
  const transactionQuery = vi.fn(async (..._args: unknown[]) => ({
    rows: [] as Record<string, unknown>[],
    rowCount: 0,
  }));
  const database = {
    pool: { query },
    transaction: vi.fn(async (work: (client: unknown) => Promise<unknown>) => work({ query: transactionQuery })),
  } as unknown as DatabaseService;
  const limiter = {
    consume: vi.fn(async () => ({
      allowed: joinLimitAllowed,
      limit: 10,
      remaining: joinLimitAllowed ? 9 : 0,
      retryAfterMs: joinLimitAllowed ? 0 : 30_000,
    })),
  } as unknown as RedisRateLimiter;
  return {
    controller: new PlatformController(database, { load: vi.fn() } as never, config as never, limiter),
    query,
    transactionQuery,
  };
}

describe("PlatformController", () => {
  beforeEach(() => {
    uploadMock.mockReset();
  });

  it("returns an empty community list for a new member", async () => {
    const { controller, query } = makeController();

    await expect(controller.myCommunities(request)).resolves.toEqual([]);
    expect(query).toHaveBeenCalledOnce();
  });

  it("rate-limits community joins with a retry interval", async () => {
    const { controller, query } = makeController(false);

    await expect(controller.join("club", request)).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: 30,
    });
    expect(query).not.toHaveBeenCalled();
  });

  it("supports public, cursor-paged community exploration", async () => {
    const { controller, query } = makeController();
    query.mockResolvedValueOnce({
      rows: [{
        id: "community-1",
        slug: "club",
        name: "Club",
        blurb: "A club",
        member_count: "12",
        category: "Build",
        school_name: null,
        avatar: null,
        banner_url: null,
        is_public: true,
        role: null,
      }],
      rowCount: 1,
    });

    await expect(controller.exploreCommunities(request, { q: "club", sort: "new", cursor: "previous" }))
      .resolves.toMatchObject({
        items: [{ id: "community-1", memberCount: 12, relation: "none" }],
        nextCursor: null,
      });
    expect(query.mock.calls[0][1]).toEqual(["club", null, null, "new", "previous", "owner-1", 31]);
  });

  it("returns the full community contract with the four seeded assets", async () => {
    const { controller, query, transactionQuery } = makeController();
    query
      .mockResolvedValueOnce({
        rows: [{
          id: "community-1",
          slug: "club",
          name: "Club",
          blurb: "",
          category: "Community",
          school_name: null,
          avatar: "CL",
          icon_url: null,
          icon_thumb_url: null,
          banner_url: null,
          is_public: true,
          member_count: "1",
          online_count: "0",
          role: "owner",
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: ["announcements", "guidelines", "events", "general", "tickets", "support"].map((key, order) => ({
          id: `asset-${key}`,
          community_id: "community-1",
          name: key,
          slug: key,
          kind: "chat",
          category: "Community",
          description: "",
          catalog_key: key,
          is_default: true,
          sort_order: order,
          hidden_from_members: false,
          can_read_roles: ["owner", "admin", "member"],
          can_post_roles: ["owner", "admin", "member"],
          can_pin_roles: ["owner", "admin"],
          unread_count: 0,
        })),
        rowCount: 6,
      });

    const result = await controller.createCommunity(request, { name: "Club" });

    expect(result.community).toMatchObject({ id: "community-1", role: "owner", memberCount: 1 });
    expect(result.assets.map((asset) => asset.catalogKey))
      .toEqual(["announcements", "guidelines", "events", "general", "tickets", "support"]);
    expect(transactionQuery).toHaveBeenCalledTimes(8);
  });

  it("center-crops wide icons to a square and returns optimized Cloudinary URLs", async () => {
    const { controller, query } = makeController(true, {
      UPLOADS_ENABLED: true,
      CLOUDINARY_CLOUD_NAME: "demo",
      CLOUDINARY_API_KEY: "key",
      CLOUDINARY_API_SECRET: "secret",
    });
    query
      .mockResolvedValueOnce({ rows: [{ id: "community-1" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ icon_version: 2 }], rowCount: 1 });
    let uploadedBuffer: Buffer | undefined;
    uploadMock.mockImplementationOnce(async (_config, buffer) => {
      uploadedBuffer = buffer;
      return { secure_url: uploadedUrl } as never;
    });
    const image = await sharp({
      create: {
        width: 1200,
        height: 600,
        channels: 3,
        background: { r: 20, g: 200, b: 40 },
      },
    })
      .composite([
        {
          input: await sharp({ create: { width: 300, height: 600, channels: 3, background: { r: 220, g: 20, b: 20 } } }).png().toBuffer(),
          left: 0,
          top: 0,
        },
        {
          input: await sharp({ create: { width: 300, height: 600, channels: 3, background: { r: 20, g: 20, b: 220 } } }).png().toBuffer(),
          left: 900,
          top: 0,
        },
      ])
      .png()
      .toBuffer();

    try {
      await expect(controller.uploadCommunityImage("club", "icon", image, {
        headers: { "content-type": "image/png" },
        user,
      } as never)).resolves.toEqual({
        kind: "icon",
        iconUrl: "https://res.cloudinary.com/demo/image/upload/c_fill,g_center,w_512,h_512,f_webp,q_auto/v123/square/communities/community-1/icon.png",
        iconThumbUrl: "https://res.cloudinary.com/demo/image/upload/c_fill,g_center,w_64,h_64,f_webp,q_auto/v123/square/communities/community-1/icon.png",
        iconVersion: 2,
      });
      expect(uploadedBuffer).toBeDefined();
      const uploadedMetadata = await sharp(uploadedBuffer!).metadata();
      expect(uploadedMetadata).toMatchObject({ width: 512, height: 512, format: "webp" });
      const leftPixel = await sharp(uploadedBuffer!).extract({ left: 8, top: 8, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
      const rightPixel = await sharp(uploadedBuffer!).extract({ left: 504, top: 8, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
      expect(leftPixel[1]).toBeGreaterThan(150);
      expect(rightPixel[1]).toBeGreaterThan(150);
      expect(leftPixel[0]).toBeLessThan(80);
      expect(rightPixel[2]).toBeLessThan(80);
      expect(query).toHaveBeenCalledTimes(2);
      expect(query.mock.calls[1][0]).toContain("icon_thumb_url");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("accepts tall icons when the shortest side is at least 256 pixels", async () => {
    const { controller, query } = makeController(true, {
      UPLOADS_ENABLED: true,
      CLOUDINARY_CLOUD_NAME: "demo",
      CLOUDINARY_API_KEY: "key",
      CLOUDINARY_API_SECRET: "secret",
    });
    query.mockResolvedValue({ rows: [{ id: "community-1", icon_version: 2 }], rowCount: 1 });
    let uploadedBuffer: Buffer | undefined;
    uploadMock.mockImplementationOnce(async (_config, buffer) => {
      uploadedBuffer = buffer;
      return { secure_url: uploadedUrl } as never;
    });
    const image = await sharp({
      create: {
        width: 600,
        height: 1200,
        channels: 4,
        background: { r: 12, g: 34, b: 56, alpha: 0 },
      },
    }).png().toBuffer();

    try {
      await expect(controller.uploadCommunityImage("club", "icon", image, {
        headers: { "content-type": "image/png" },
        user,
      } as never)).resolves.toMatchObject({ kind: "icon", iconVersion: 2 });
      expect(query).toHaveBeenCalledTimes(2);
      expect(uploadedBuffer).toBeDefined();
      const output = await sharp(uploadedBuffer!).raw().toBuffer({ resolveWithObject: true });
      expect(output.info).toMatchObject({ width: 512, height: 512, channels: 4 });
      expect(output.data[3]).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("maps a Cloudinary 401 to MEDIA_STORAGE_MISCONFIGURED instead of a vague 502", async () => {
    const { controller, query } = makeController(true, {
      UPLOADS_ENABLED: true,
      CLOUDINARY_CLOUD_NAME: "demo",
      CLOUDINARY_API_KEY: "key",
      CLOUDINARY_API_SECRET: "secret",
    });
    query.mockResolvedValueOnce({ rows: [{ id: "community-1" }], rowCount: 1 });
    uploadMock.mockImplementationOnce(async () => {
      throw new CloudinaryUploadError({
        code: MEDIA_STORAGE_MISCONFIGURED,
        status: 503,
        message: "Couldn't upload the photo. Please try again.",
        detail: "status=401 message=Invalid Signature abcdef. String to sign",
      });
    });
    const image = await sharp({
      create: { width: 512, height: 512, channels: 3, background: { r: 1, g: 2, b: 3 } },
    }).png().toBuffer();

    await expect(controller.uploadCommunityImage("club", "icon", image, {
      headers: { "content-type": "image/png" },
      user,
    } as never)).rejects.toMatchObject({ status: 503, code: MEDIA_STORAGE_MISCONFIGURED });
    expect(query).toHaveBeenCalledOnce();
  });

  it("rejects an icon whose shortest side is below 256 pixels", async () => {
    const { controller, query } = makeController(true, {
      UPLOADS_ENABLED: true,
      CLOUDINARY_CLOUD_NAME: "demo",
      CLOUDINARY_API_KEY: "key",
      CLOUDINARY_API_SECRET: "secret",
    });
    query.mockResolvedValueOnce({ rows: [{ id: "community-1" }], rowCount: 1 });
    const image = await sharp({
      create: {
        width: 1200,
        height: 255,
        channels: 4,
        background: { r: 12, g: 34, b: 56, alpha: 1 },
      },
    }).png().toBuffer();

    await expect(controller.uploadCommunityImage("club", "icon", image, {
      headers: { "content-type": "image/png" },
      user,
    } as never)).rejects.toMatchObject({ status: 400, code: "validation_failed" });
    expect(query).toHaveBeenCalledOnce();
  });

  it("rejects icons larger than 5 MB", async () => {
    const { controller, query } = makeController();
    const image = Buffer.alloc(5 * 1024 * 1024 + 1);
    await expect(controller.uploadCommunityImage("club", "icon", image, {
      headers: { "content-type": "image/png" },
      user,
    } as never)).rejects.toMatchObject({
      status: 400,
      code: "validation_failed",
      message: expect.stringContaining("5 MB"),
    });
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects community image content whose magic bytes do not match its MIME type", async () => {
    const { controller, query } = makeController(true, {
      UPLOADS_ENABLED: true,
      CLOUDINARY_CLOUD_NAME: "demo",
      CLOUDINARY_API_KEY: "key",
      CLOUDINARY_API_SECRET: "secret",
    });
    await expect(controller.uploadCommunityImage("club", "icon", Buffer.from("not a PNG"), {
      headers: { "content-type": "image/png" },
      user,
    } as never)).rejects.toMatchObject({ status: 400, code: "validation_failed" });
    expect(query).not.toHaveBeenCalled();
  });

  it("creates opaque, expiring community invite codes", async () => {
    const { controller, query, transactionQuery } = makeController();
    query.mockResolvedValueOnce({ rows: [{ id: "community-1", role: "owner" }], rowCount: 1 });

    const invite = await controller.createInvite("club", request, {});

    expect(invite.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(invite.expiresAt).toBeTruthy();
    const inserted = transactionQuery.mock.calls[1][1] as unknown[];
    expect(inserted[2]).not.toBe(invite.code);
    expect(String(inserted[2])).toMatch(/^[a-f0-9]{64}$/);
  });

  it("limits community editing to owners", async () => {
    const { controller, query } = makeController();
    await expect(controller.updateCommunity("club", request, { name: "Updated Club" }))
      .rejects.toMatchObject({ status: 404, code: "not_found" });
    expect(query.mock.calls[0][0]).toContain("membership.role IN ('owner','admin')");
  });

  it("does not allow a member to change an owner's role", async () => {
    const { controller, query } = makeController();
    await expect(controller.updateCommunityMember("club", "owner-2", request, { role: "member" }))
      .rejects.toMatchObject({ status: 404, code: "not_found" });
    expect(query.mock.calls[0][0]).toContain("target.role<>'owner'");
  });

  it("rejects asset order requests containing duplicate IDs", async () => {
    const { controller, transactionQuery } = makeController();
    transactionQuery
      .mockResolvedValueOnce({ rows: [{ id: "community-1" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          { id: "general", is_default: true, sort_order: 0 },
          { id: "resources", is_default: true, sort_order: 1 },
        ],
        rowCount: 2,
      });

    await expect(controller.reorderAssets("club", request, { assetIds: ["general", "general"] }))
      .rejects.toMatchObject({ status: 400, code: "validation_failed" });
    expect(transactionQuery).toHaveBeenCalledTimes(2);
  });

  it("prevents owners from removing themselves through the moderation endpoint", async () => {
    const { controller, transactionQuery } = makeController();
    await expect(controller.removeCommunityMember("club", "owner-1", request))
      .rejects.toMatchObject({ status: 409, code: "conflict" });
    expect(transactionQuery).not.toHaveBeenCalled();
  });

  it("approves a pending request and records the join in one transaction", async () => {
    const { controller, transactionQuery } = makeController();
    transactionQuery
      .mockResolvedValueOnce({ rows: [{ id: "community-1", role: "admin" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ user_id: "member-2" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ "?column?": 1 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await expect(controller.decideJoinRequest("club", "request-1", request, { approve: true }))
      .resolves.toEqual({ ok: true });

    expect(transactionQuery).toHaveBeenCalledTimes(7);
    expect(transactionQuery.mock.calls[3][0]).toContain("INSERT INTO communities.memberships");
    expect(transactionQuery.mock.calls[6][0]).toContain("moderation.community_audit_log");
  });
});

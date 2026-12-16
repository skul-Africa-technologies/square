import { describe, expect, it } from "vitest";
import { assertRequestContentType } from "../src/request-content-type";

describe("request content type guard", () => {
  it.each(["image/jpeg", "image/png", "image/gif", "application/pdf", "application/octet-stream"])(
    "allows card attachment uploads with %s",
    (contentType) => {
      expect(() => assertRequestContentType({
        method: "POST",
        path: "/v1/cards/attachments",
        contentType,
      })).not.toThrow();
    },
  );

  it("rejects video content types on card attachment uploads with a clear 415", () => {
    expect(() => assertRequestContentType({
      method: "POST",
      path: "/v1/cards/attachments",
      contentType: "video/mp4",
    })).toThrow(expect.objectContaining({
      status: 415,
      code: "unsupported_media_type",
      message: "Videos are not allowed in cards",
    }));
  });

  it("keeps JSON-only validation for other routes", () => {
    expect(() => assertRequestContentType({
      method: "POST",
      path: "/v1/assets/asset-1/messages",
      contentType: "text/plain",
    })).toThrow(expect.objectContaining({
      status: 415,
      message: "Requests must use application/json",
    }));
  });

  it("keeps community image uploads working", () => {
    expect(() => assertRequestContentType({
      method: "POST",
      path: "/v1/communities/club/media/icon",
      contentType: "image/png",
    })).not.toThrow();
  });
});

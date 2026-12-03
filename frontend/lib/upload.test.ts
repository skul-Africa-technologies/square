import { describe, expect, it } from "vitest";
import { validateUpload } from "./upload";

describe("avatar upload removal", () => {
  it("rejects banner and post-media file types that are not images", () => {
    const bannerError = validateUpload("banner", new File(["x"], "banner.txt", { type: "text/plain" }));
    const mediaError = validateUpload("post-media", new File(["x"], "video.txt", { type: "text/plain" }));
    expect(bannerError).toMatch(/image/);
    expect(mediaError).toMatch(/image/);
  });
});

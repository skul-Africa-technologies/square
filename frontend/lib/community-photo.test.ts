import { describe, expect, it } from "vitest";
import {
  communityPhotoError,
  communityPhotoPassed,
  detectCommunityPhotoType,
  evaluateCommunityPhoto,
} from "./community-photo";

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function photo(size: number, type = "image/png") {
  return new File([new Uint8Array(size)], "community.png", { type });
}

describe("community photo checks", () => {
  it("accepts square, wide, and tall images when the shortest side is at least 256px", () => {
    const file = photo(1024);
    for (const dimensions of [
      { width: 256, height: 256 },
      { width: 1200, height: 600 },
      { width: 600, height: 1200 },
    ]) {
      expect(communityPhotoPassed(evaluateCommunityPhoto(file, dimensions, "image/png"))).toBe(true);
    }
  });

  it("rejects images whose shortest side is smaller than 256 pixels", () => {
    const checks = evaluateCommunityPhoto(photo(1024), { width: 1200, height: 255 }, "image/png");

    expect(checks.isLargeEnough).toBe(false);
    expect(communityPhotoError(checks, 1024)).toBe(
      "1200 x 255. The shortest side must be at least 256px.",
    );
  });

  it("does not apply a client-side maximum-dimensions check", () => {
    const checks = evaluateCommunityPhoto(photo(1024), { width: 4096, height: 4096 }, "image/png");

    expect(communityPhotoPassed(checks)).toBe(true);
  });

  it("rejects files larger than 5 MB", () => {
    const checks = evaluateCommunityPhoto(
      photo(5 * 1024 * 1024 + 1),
      { width: 512, height: 512 },
      "image/png",
    );

    expect(checks.isWithinFileSize).toBe(false);
    expect(communityPhotoError(checks, 5 * 1024 * 1024 + 1)).toMatch(/maximum is 5 MB/);
  });

  it("rejects a declared type that does not match the file signature", () => {
    const checks = evaluateCommunityPhoto(
      photo(1024, "image/webp"),
      { width: 512, height: 512 },
      detectCommunityPhotoType(PNG_SIGNATURE),
    );

    expect(checks.isSupportedType).toBe(false);
  });

  it("rejects unreadable image data", () => {
    const checks = evaluateCommunityPhoto(
      photo(1024),
      { width: 0, height: 0, isReadable: false },
      "image/png",
    );

    expect(checks.isReadable).toBe(false);
    expect(communityPhotoPassed(checks)).toBe(false);
  });
});

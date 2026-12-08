import { describe, expect, it } from "vitest";
import {
  communityPhotoPassed,
  detectCommunityPhotoType,
  evaluateCommunityPhoto,
} from "./community-photo";

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function photo(size: number, type = "image/png") {
  return new File([new Uint8Array(size)], "community.png", { type });
}

describe("community photo checks", () => {
  it("accepts a correctly typed square image at the minimum dimensions", () => {
    const file = photo(1024);
    const checks = evaluateCommunityPhoto(file, { width: 256, height: 256 }, "image/png");

    expect(communityPhotoPassed(checks)).toBe(true);
  });

  it("rejects images that are not square", () => {
    const checks = evaluateCommunityPhoto(photo(1024), { width: 800, height: 600 }, "image/png");

    expect(checks.isSquare).toBe(false);
    expect(communityPhotoPassed(checks)).toBe(false);
  });

  it("rejects images smaller than 256 pixels", () => {
    const checks = evaluateCommunityPhoto(photo(1024), { width: 255, height: 255 }, "image/png");

    expect(checks.isLargeEnough).toBe(false);
  });

  it("rejects images larger than the maximum dimensions", () => {
    const checks = evaluateCommunityPhoto(photo(1024), { width: 2049, height: 2049 }, "image/png");

    expect(checks.isWithinDimensions).toBe(false);
  });

  it("rejects files larger than 2 MB", () => {
    const checks = evaluateCommunityPhoto(
      photo(2 * 1024 * 1024 + 1),
      { width: 512, height: 512 },
      "image/png",
    );

    expect(checks.isWithinFileSize).toBe(false);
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

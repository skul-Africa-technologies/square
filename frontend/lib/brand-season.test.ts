import { describe, expect, it } from "vitest";
import { createBrandManifest } from "./brand-manifest";
import { resolveBrandSeason } from "./brand-season";

describe("brand season", () => {
  it("uses the user's local date at the Christmas boundaries", () => {
    expect(resolveBrandSeason(new Date(2026, 10, 30), "auto")).toBe("normal");
    expect(resolveBrandSeason(new Date(2026, 11, 1), "auto")).toBe("christmas");
    expect(resolveBrandSeason(new Date(2027, 0, 5), "auto")).toBe("christmas");
    expect(resolveBrandSeason(new Date(2027, 0, 6), "auto")).toBe("normal");
  });

  it("supports a season override", () => {
    expect(resolveBrandSeason(new Date(2026, 6, 1), "christmas")).toBe("christmas");
    expect(resolveBrandSeason(new Date(2026, 11, 1), "normal")).toBe("normal");
    expect(resolveBrandSeason(new Date(2026, 11, 1), "off")).toBe("normal");
  });

  it("keeps install identity stable while versioning seasonal icon URLs", () => {
    const normal = createBrandManifest("normal");
    const christmas = createBrandManifest("christmas");
    expect(normal).toMatchObject({ id: "/", start_url: "/home", scope: "/" });
    expect(christmas).toMatchObject({ id: "/", start_url: "/home", scope: "/" });
    expect(normal.icons.map((icon) => icon.purpose)).toEqual([
      "any",
      "any",
      "maskable",
      "monochrome",
    ]);
    expect(normal.icons.map((icon) => icon.src)).not.toEqual(christmas.icons.map((icon) => icon.src));
    expect(normal.icons.every((icon) => icon.src.includes("/brand/normal/"))).toBe(true);
    expect(christmas.icons.every((icon) => icon.src.includes("/brand/christmas/"))).toBe(true);
  });
});

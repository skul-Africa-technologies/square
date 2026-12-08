import { describe, it, expect } from "vitest";
import type { Role, AssetPermissions } from "../src/types";
import { ASSET_CATALOG, DEFAULT_ASSETS, FULL_CATALOG } from "../src/assetCatalog";

function canPost(role: Role, p: AssetPermissions) { return p.canPost.includes(role); }
function canRead(role: Role, p: AssetPermissions) { return p.canRead.includes(role); }

describe("asset permission logic", () => {
  const general: AssetPermissions = { canRead: ["owner","admin","member"], canPost: ["owner","admin","member"], canPin: ["owner","admin"] };
  const announcements: AssetPermissions = { canRead: ["owner","admin","member"], canPost: ["owner","admin"], canPin: ["owner","admin"] };
  it("general allows all members to post", () => {
    expect(canPost("member", general)).toBe(true);
  });
  it("announcements restricts posting to owners and admins", () => {
    expect(canPost("member", announcements)).toBe(false);
    expect(canPost("admin", announcements)).toBe(true);
  });
  it("admins-only is hidden from members", () => {
    const modsOnly = FULL_CATALOG.find(a => a.key === "mods-only");
    expect(modsOnly).toBeTruthy();
    expect(modsOnly!.hiddenFromMembers).toBe(true);
    expect(canRead("member", modsOnly!.permissions)).toBe(false);
  });
  it("ships six non-deletable defaults and unique suggestions", () => {
    expect(DEFAULT_ASSETS.map(a => a.key)).toEqual(["announcements", "guidelines", "events", "general", "tickets", "support"]);
    expect(DEFAULT_ASSETS.every(a => a.isDefault)).toBe(true);
    expect(DEFAULT_ASSETS.filter(a => a.key !== "general").every(a =>
      a.permissions.canRead.includes("member") && !a.permissions.canPost.includes("member"),
    )).toBe(true);
    const keys = ASSET_CATALOG.map(a => a.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

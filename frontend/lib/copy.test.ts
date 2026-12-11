import { describe, it, expect } from "vitest";
import { plural } from "@square/shared";
import { copy, UNIT_NAME, UNIT_NAME_PLURAL } from "./copy";

describe("cluster terminology", () => {
  it("uses the cluster term everywhere copy is built", () => {
    expect(UNIT_NAME).toBe("cluster");
    expect(UNIT_NAME_PLURAL).toBe("clusters");
    expect(copy.unit.settings).toBe("Cluster settings");
    expect(copy.unit.create).toBe("Create cluster");
    expect(copy.unit.searchPlaceholder).toBe("Search clusters");
    expect(copy.unit.deleteLabel).toBe("Delete cluster");
    expect(copy.unit.photo).toBe("Cluster photo");
    expect(copy.unit.rules).toBe("Cluster rules");
  });

  it("never builds a wrong plural", () => {
    const strings = Object.values(copy.unit).filter((value) => typeof value === "string") as string[];
    for (const value of strings) expect(value.toLowerCase()).not.toContain("community");
    expect(copy.unit.create).not.toContain("communitys");
  });
});

describe("counts on the Explore page", () => {
  it("writes 0, 1 and 2 members correctly", () => {
    expect(plural(0, "member", "members")).toBe("0 members");
    expect(plural(1, "member", "members")).toBe("1 member");
    expect(plural(2, "member", "members")).toBe("2 members");
  });

  it("writes cluster and clusters correctly", () => {
    expect(plural(0, "cluster", "clusters")).toBe("0 clusters");
    expect(plural(1, "cluster", "clusters")).toBe("1 cluster");
    expect(plural(2, "cluster", "clusters")).toBe("2 clusters");
  });
});

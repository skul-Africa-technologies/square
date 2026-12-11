import { describe, expect, it } from "vitest";
import { HOUR, MINUTE, cacheGroupFor, cachePolicyFor } from "./cache-policy";

describe("cache policy", () => {
  it("groups query keys by resource", () => {
    expect(cacheGroupFor(["my-communities"])).toBe("my-communities");
    expect(cacheGroupFor(["community", "web3-club"])).toBe("community");
    expect(cacheGroupFor(["messages", "dm1"])).toBe("messages");
    expect(cacheGroupFor(["conversations"])).toBe("dm");
    expect(cacheGroupFor(["discover", "new-school"])).toBe("discovery");
    expect(cacheGroupFor(["profile", "amaka"])).toBe("profile");
    expect(cacheGroupFor(["unread"])).toBe("counts");
    expect(cacheGroupFor(["asset-catalog"])).toBe("static");
    expect(cacheGroupFor(["something-new"])).toBe("default");
  });

  it("uses the policy per group", () => {
    expect(cachePolicyFor(["my-communities"]).staleTime).toBe(5 * MINUTE);
    expect(cachePolicyFor(["community", "x"]).staleTime).toBe(3 * MINUTE);
    expect(cachePolicyFor(["messages", "dm1"]).staleTime).toBe(30_000);
    expect(cachePolicyFor(["unread"]).staleTime).toBe(30_000);
    expect(cachePolicyFor(["asset-catalog"]).staleTime).toBe(24 * HOUR);
    expect(cachePolicyFor(["me"]).gcTime).toBe(HOUR);
  });
});

import { describe, expect, it } from "vitest";
import { mockGoogleSignIn } from "./mock";

describe("mock Google auth", () => {
  it("uses the returning-account path for login mode", async () => {
    const result = await mockGoogleSignIn("login");
    expect(result.kind).toBe("existing");
    if (result.kind === "existing") expect(result.user.profileComplete).toBe(true);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

describe("avatar uploads", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("uses the signed backend response and returns Cloudinary's secure URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK", "true");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_PROFILE", "false");
    vi.resetModules();
    const [{ uploadAvatar }, { realApi }] = await Promise.all([
      import("./upload"),
      import("./api/real"),
    ]);
    const signing = {
      signature: "signed-value",
      timestamp: 1_800_000_000,
      cloudName: "square-test",
      apiKey: "public-key",
      folder: "square/avatar",
    };
    vi.spyOn(realApi, "signUpload").mockResolvedValue(signing);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ secure_url: "https://res.cloudinary.com/square-test/image/upload/avatar.png" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const file = new File([new Uint8Array([1, 2, 3])], "avatar.png", { type: "image/png" });

    await expect(uploadAvatar(file)).resolves.toBe(
      "https://res.cloudinary.com/square-test/image/upload/avatar.png",
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://api.cloudinary.com/v1_1/square-test/image/upload",
    );
    const form = fetchMock.mock.calls[0][1]?.body as FormData;
    expect(form.get("file")).toBe(file);
    expect(form.get("signature")).toBe(signing.signature);
    expect(form.get("folder")).toBe(signing.folder);
  });

  it("rejects invalid file types before requesting an upload signature", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK", "true");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_PROFILE", "false");
    vi.resetModules();
    const [{ uploadAvatar }, { realApi }] = await Promise.all([
      import("./upload"),
      import("./api/real"),
    ]);
    const sign = vi.spyOn(realApi, "signUpload");
    const file = new File(["not an image"], "avatar.txt", { type: "text/plain" });

    await expect(uploadAvatar(file)).rejects.toThrow("Avatar must be an image.");
    expect(sign).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import { resolveInstallButtonState } from "./install-state";

const android = {
  userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile",
  platform: "Linux armv8l",
  maxTouchPoints: 5,
  standalone: false,
  installed: false,
};

describe("install button state", () => {
  it("hides the button on iPhone, iPad, and touch-enabled iPadOS", () => {
    expect(resolveInstallButtonState({
      ...android,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)",
      promptAvailable: false,
    })).toBe("hidden");
    expect(resolveInstallButtonState({
      ...android,
      userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0)",
      promptAvailable: false,
    })).toBe("hidden");
    expect(resolveInstallButtonState({
      ...android,
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)",
      platform: "MacIntel",
      promptAvailable: false,
    })).toBe("hidden");
  });

  it("uses the native prompt when Android has offered installation", () => {
    expect(resolveInstallButtonState({ ...android, promptAvailable: true })).toBe("native-prompt");
  });

  it("offers the one-line instructions when no prompt was offered", () => {
    expect(resolveInstallButtonState({ ...android, promptAvailable: false })).toBe("instructions");
  });

  it("hides the button for related-app installs and standalone mode", () => {
    expect(resolveInstallButtonState({ ...android, installed: true, promptAvailable: true })).toBe("hidden");
    expect(resolveInstallButtonState({ ...android, standalone: true, promptAvailable: true })).toBe("hidden");
  });
});

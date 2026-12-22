// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next/image", async () => {
  const React = await import("react");
  return {
    default: (props: React.ImgHTMLAttributes<HTMLImageElement>) =>
      React.createElement("img", props),
  };
});

vi.mock("@/components/brand/Logo", async () => {
  const React = await import("react");
  return { Logo: () => React.createElement("span", null, "logo") };
});

vi.mock("@/lib/client-error-reporting", () => ({ reportClientError: vi.fn() }));
vi.mock("@/lib/pwa-recovery", () => ({
  attemptAutomaticRecovery: vi.fn().mockResolvedValue("not-needed"),
  clearAppShellData: vi.fn().mockResolvedValue(undefined),
  isRecoverableClientError: () => false,
}));
vi.mock("@/lib/query/persistence", () => ({ clearPersistedQueryCache: vi.fn().mockResolvedValue(undefined) }));

import { RecoveryErrorScreen } from "./RecoveryErrorScreen";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  root.unmount();
  container.remove();
});

describe("RecoveryErrorScreen", () => {
  it("renders the error heading and buttons", () => {
    const err = new Error("boom") as Error & { digest?: string };
    err.digest = "abc123";
    act(() => root.render(React.createElement(RecoveryErrorScreen, { error: err })));
    expect(container.textContent).toContain("Something went wrong");
    expect(container.textContent).toContain("Reload");
    expect(container.textContent).toContain("Go to Home");
  });
});

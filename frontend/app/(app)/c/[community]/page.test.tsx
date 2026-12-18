// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("@/features/communities/CommunityAssetsPage", () => ({
  default: ({ community }: { community: string }) => React.createElement("div", null, `assets:${community}`),
}));

import CommunityPage from "./page";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 390 });
  (window as unknown as { matchMedia: (q: string) => unknown }).matchMedia = (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("CommunityPage desktop redirect", () => {
  it("renders asset list on mobile width", async () => {
    await act(async () => {
      root.render(React.createElement(CommunityPage, { params: Promise.resolve({ community: "web3-club" }) } as React.ComponentProps<typeof CommunityPage>));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(document.body.textContent).toContain("assets:web3-club");
  });
});

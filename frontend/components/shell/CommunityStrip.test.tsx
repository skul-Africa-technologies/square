// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityStrip } from "./CommunityStrip";

const apiMocks = vi.hoisted(() => ({
  myCommunities: vi.fn<() => Promise<unknown>>(),
  me: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@/lib/api", () => ({
  api: { myCommunities: apiMocks.myCommunities, me: apiMocks.me },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/home",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
      React.createElement("a", { href, ...props }, children),
  };
});

vi.mock("@/lib/query/prefetch", () => ({ prefetchIfNeeded: vi.fn() }));

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

async function renderStrip() {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <CommunityStrip />
      </QueryClientProvider>,
    );
  });
}

async function waitFor(assertion: () => void) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  throw lastError;
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  apiMocks.me.mockResolvedValue({ id: "u1" });
});

afterEach(async () => {
  await act(async () => root?.unmount());
  queryClient?.clear();
  container.remove();
});

describe("CommunityStrip with missing community data", () => {
  it("renders a tile when name, avatar and icon are missing", async () => {
    apiMocks.myCommunities.mockResolvedValue([
      { id: "c1", slug: "broken", name: undefined, avatar: undefined },
    ]);
    await renderStrip();
    await waitFor(() => expect(container.querySelectorAll('[data-testid="strip-icon"]').length).toBeGreaterThan(2));
    expect(container.textContent).not.toContain("undefined");
  });

  it("keeps cached tiles when the network is offline", async () => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    queryClient.setQueryData(["my-communities"], [
      { id: "c1", slug: "cached", name: "Cached", avatar: "CA" },
    ]);
    apiMocks.myCommunities.mockRejectedValue(new Error("Cannot reach the server"));
    root = createRoot(container);
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <CommunityStrip />
        </QueryClientProvider>,
      );
    });
    expect(container.querySelectorAll('[data-testid="strip-icon"]').length).toBeGreaterThan(2);
    expect(container.textContent).toContain("CA");
  });
});

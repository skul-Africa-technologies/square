// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchScreen } from "./SearchScreen";

const apiMocks = vi.hoisted(() => ({
  listBlocked: vi.fn<() => Promise<unknown[]>>(),
  listConversations: vi.fn<() => Promise<unknown[]>>(),
  search: vi.fn<(query: string, options: { type: string; limit?: number; cursor?: string }) => Promise<unknown>>(),
  searchSuggested: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    listBlocked: apiMocks.listBlocked,
    listConversations: apiMocks.listConversations,
    search: apiMocks.search,
    searchSuggested: apiMocks.searchSuggested,
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/ui/Username", async () => {
  const React = await import("react");
  return { Username: ({ username }: { username: string }) => React.createElement("span", null, `#${username}`) };
});

vi.mock("@/components/ui/redesign", async () => {
  const React = await import("react");
  return {
    RobotAvatar: () => React.createElement("span", { "aria-hidden": true }),
    ClusterIcon: () => React.createElement("span", { "aria-hidden": true }),
  };
});

vi.mock("@/components/ui/badge", () => ({ Badge: () => null }));
vi.mock("@/components/ui/query-error", () => ({ QueryError: () => null }));
vi.mock("@/lib/time", () => ({ relativeTime: () => "now", useNow: () => 0 }));
vi.mock("@/lib/navigation", () => ({ useBack: () => vi.fn() }));
vi.mock("@/lib/usePresence", () => ({ usePresence: () => ({ data: undefined }) }));

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

async function renderSearch() {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <SearchScreen />
      </QueryClientProvider>,
    );
  });
}

async function waitFor(assertion: () => void) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 60; attempt += 1) {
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
  apiMocks.listBlocked.mockResolvedValue([]);
  apiMocks.listConversations.mockResolvedValue([]);
  apiMocks.searchSuggested.mockResolvedValue({ people: [], communities: [] });
  apiMocks.search.mockImplementation(async (_query, options) => {
    if (options.type === "people" && options.cursor) {
      return {
        items: [{ kind: "person", id: "u2", username: "alex-two", rank: "nobis" }],
        hasMore: false,
        nextCursor: null,
      };
    }
    if (options.type === "people") {
      return {
        items: [{ kind: "person", id: "u1", username: "alex-one", rank: "nobis" }],
        hasMore: true,
        nextCursor: "people-cursor",
      };
    }
    return {
      items: [{ kind: "community", id: "c1", name: "Alumni", slug: "alumni", memberCount: 2 }],
      hasMore: false,
      nextCursor: null,
    };
  });
});

afterEach(async () => {
  await act(async () => root?.unmount());
  queryClient?.clear();
  container.remove();
});

describe("SearchScreen paginated search", () => {
  it("does not fetch search results on mount and loads 3 then 10 with a cursor", async () => {
    await renderSearch();
    expect(apiMocks.search).not.toHaveBeenCalled();

    const input = container.querySelector<HTMLInputElement>('[role="searchbox"]');
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "al");
      input!.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 350));
    });

    await waitFor(() => expect(container.textContent).toContain("#alex-one"));
    expect(apiMocks.search).toHaveBeenCalledWith("al", expect.objectContaining({
      type: "people",
      limit: 3,
      cursor: undefined,
    }));

    const seeMore = [...container.querySelectorAll("button")].find((button) => button.textContent?.trim() === "See more");
    expect(seeMore).toBeDefined();
    await act(async () => seeMore?.click());

    await waitFor(() => expect(container.textContent).toContain("#alex-two"));
    expect(apiMocks.search).toHaveBeenCalledWith("al", expect.objectContaining({
      type: "people",
      limit: 10,
      cursor: "people-cursor",
    }));
    expect(container.textContent).toContain("#alex-one");
  });
});

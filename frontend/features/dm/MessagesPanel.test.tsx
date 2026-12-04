// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MessagesPanel } from "./MessagesPanel";

const apiMocks = vi.hoisted(() => ({
  listConversations: vi.fn<() => Promise<unknown[]>>(),
}));

vi.mock("@/lib/api", () => ({
  api: { listConversations: apiMocks.listConversations },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/messages",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
      React.createElement("a", { href, ...props }, children),
  };
});

vi.mock("@/components/shell/UserPanel", () => ({ UserPanel: () => null }));
vi.mock("@/lib/time", () => ({ relativeTime: () => "now", useNow: () => 0 }));
vi.mock("@/components/ui/redesign", async () => {
  const React = await import("react");
  return {
    CountBadge: ({ count }: { count: number }) => React.createElement("span", null, count),
    RobotAvatar: () => React.createElement("span", { "aria-hidden": true }),
  };
});
vi.mock("@/components/ui/badge", async () => {
  const React = await import("react");
  return {
    BadgeCorner: ({ children }: { children: React.ReactNode }) =>
      React.createElement("span", null, children),
  };
});

const conversation = {
  id: "dm-test",
  participant: { id: "u2", username: "tunde-ade", rank: "nobis" },
  lastMessage: "See you soon",
  lastMessageAt: "2026-12-04T01:00:00.000Z",
  unreadCount: 0,
};

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

async function renderPanel() {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <MessagesPanel />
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
  apiMocks.listConversations.mockReset();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  queryClient?.clear();
  container.remove();
});

describe("MessagesPanel query states", () => {
  it("shows loading skeletons, then the conversation list", async () => {
    let resolve!: (items: unknown[]) => void;
    apiMocks.listConversations.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );

    await renderPanel();
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    expect(container.textContent).not.toContain("No conversations yet.");

    await act(async () => resolve([conversation]));
    await waitFor(() => expect(container.textContent).toContain("#tunde-ade"));
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });

  it("shows the error state and retries once when requested", async () => {
    apiMocks.listConversations
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValueOnce([]);

    await renderPanel();
    await waitFor(() => expect(container.textContent).toContain("Could not load messages."));
    const retry = container.querySelector<HTMLButtonElement>('button[aria-label="Retry"]');
    expect(retry).not.toBeNull();

    await act(async () => retry?.click());
    await waitFor(() => expect(container.textContent).toContain("No conversations yet."));
    expect(apiMocks.listConversations).toHaveBeenCalledTimes(2);
  });

  it("shows the empty state after a successful empty response", async () => {
    apiMocks.listConversations.mockResolvedValue([]);

    await renderPanel();
    await waitFor(() => expect(container.textContent).toContain("No conversations yet."));
    expect(container.textContent).not.toContain("Could not load messages.");
  });
});

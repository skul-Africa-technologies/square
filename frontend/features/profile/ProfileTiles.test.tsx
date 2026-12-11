// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileView } from "./ProfileView";

const apiMocks = vi.hoisted(() => ({
  me: vi.fn<() => Promise<unknown>>(),
  getProfile: vi.fn<() => Promise<unknown>>(),
  listConversations: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    me: apiMocks.me,
    getProfile: apiMocks.getProfile,
    listConversations: apiMocks.listConversations,
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("tab=people"),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
      React.createElement("a", { href, ...props }, children),
  };
});

vi.mock("@/lib/usePresence", () => ({ usePresence: () => ({ data: undefined }) }));
vi.mock("@/features/dm/useStartConversation", () => ({
  useStartConversation: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/navigation", () => ({
  useBack: () => vi.fn(),
  canGoBack: () => false,
}));

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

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

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  apiMocks.me.mockResolvedValue({ id: "u1", username: "amaka-eze" });
  apiMocks.getProfile.mockResolvedValue({
    id: "u2",
    username: undefined,
    displayName: undefined,
    joinedAt: undefined,
    joinedCommunities: [{ id: "c1", slug: "broken", name: undefined, memberCount: 1 }],
    mutualAvatars: [{ id: "u3", username: undefined, rank: undefined }],
    badges: [],
    badgeIds: [],
    relations: { blocked: false, blockedBy: false, inCommonCount: 0 },
  });
  apiMocks.listConversations.mockResolvedValue([]);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <ProfileView username="broken-profile" mode="other" />
      </QueryClientProvider>,
    );
  });
});

afterEach(async () => {
  await act(async () => root?.unmount());
  queryClient?.clear();
  container.remove();
});

describe("ProfileView tiles with missing data", () => {
  it("renders community and people tiles without crashing", async () => {
    await waitFor(() => expect(container.textContent).toContain("Communities"));
    expect(container.textContent).toContain("People");
    expect(container.textContent).not.toContain("undefined");
  });
});

// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CommunityAssetsPage from "./CommunityAssetsPage";
import { ExploreView } from "./ExploreView";
import { setCommunityMembership } from "@/lib/community-membership";

const apiMocks = vi.hoisted(() => ({
  getCommunity: vi.fn<(slug: string) => Promise<unknown>>(),
  myCommunities: vi.fn<() => Promise<unknown[]>>(),
  joinCommunity: vi.fn<(id: string) => Promise<{ ok: true }>>(),
  exploreCommunities: vi.fn<(params?: unknown) => Promise<unknown>>(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    getCommunity: apiMocks.getCommunity,
    myCommunities: apiMocks.myCommunities,
    joinCommunity: apiMocks.joinCommunity,
    exploreCommunities: apiMocks.exploreCommunities,
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/c/campus-builders",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
      React.createElement("a", { href, ...props }, children),
  };
});

vi.mock("@/components/ui/redesign", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui/redesign")>();
  const React = await import("react");
  return {
    ...actual,
    ClusterIcon: ({ label }: { label: string }) => React.createElement("span", { "aria-hidden": true }, label),
    FilterMenu: ({ value, options, onChange }: { value: string; options: string[]; onChange: (value: string) => void }) =>
      React.createElement(
        "select",
        { "aria-label": "Category", value, onChange: (event) => onChange((event.target as HTMLSelectElement).value) },
        options.map((option) => React.createElement("option", { key: option, value: option }, option)),
      ),
  };
});

type Mounted = { container: HTMLDivElement; root: Root };
const mounted: Mounted[] = [];

async function mount(element: React.ReactNode, client: QueryClient): Promise<Mounted> {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  mounted.push({ container, root });
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
  });
  return { container, root };
}

async function waitFor(assertion: () => void, attempts = 80) {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    }
  }
  throw lastError;
}

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
}

function detail(slug: string, name: string, role: "owner" | "admin" | "member" | null) {
  const joined = Boolean(role);
  return {
    community: {
      id: `id-${slug}`,
      slug,
      name,
      blurb: "",
      category: "Web2",
      memberCount: 10,
      onlineCount: 0,
      avatar: name.slice(0, 2),
      joined,
      isPublic: true,
      allowMemberCards: true,
      allowMemberAll: true,
      notifyAll: true,
      role,
      categories: [],
      tags: [],
      roles: [],
      members: [],
      unreadCount: 0,
      mentions: 0,
      iconVersion: 1,
    },
    assets: [
      {
        id: `${slug}-general`,
        communityId: `id-${slug}`,
        name: "general",
        slug: "general",
        description: "General chat",
        kind: "chat",
        category: "Community",
        permissions: { canRead: ["owner", "admin", "member"], canPost: ["owner", "admin", "member"], canPin: ["owner", "admin"] },
        isDefault: true,
        catalogKey: "general",
        order: 0,
        hiddenFromMembers: false,
        locked: false,
        unreadCount: 0,
        mentions: 0,
      },
    ],
  };
}

function listed(slug: string, name: string, role: "owner" | "admin" | "member" = "member") {
  return {
    id: `id-${slug}`,
    slug,
    name,
    blurb: "",
    category: "Web2",
    memberCount: 10,
    onlineCount: 0,
    avatar: name.slice(0, 2),
    joined: true,
    role,
    isPublic: true,
    allowMemberCards: true,
    allowMemberAll: true,
    notifyAll: true,
    categories: [],
    tags: [],
    roles: [],
    members: [],
    unreadCount: 0,
    mentions: 0,
    iconVersion: 1,
  };
}

function joinButton(container: Element) {
  return [...container.querySelectorAll("button")].find((button) => /^Join\b/.test((button.textContent || "").trim()));
}

function openLink(container: Element) {
  return [...container.querySelectorAll("a")].find((link) => (link.textContent || "").trim() === "Open");
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  apiMocks.getCommunity.mockReset();
  apiMocks.myCommunities.mockReset();
  apiMocks.joinCommunity.mockReset();
  apiMocks.exploreCommunities.mockReset();
  apiMocks.myCommunities.mockResolvedValue([]);
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() { return []; }
    root = null;
    rootMargin = "";
    thresholds = [];
  } as unknown as typeof IntersectionObserver;
});

afterEach(async () => {
  for (const item of mounted.splice(0)) {
    await act(async () => item.root.unmount());
    item.container.remove();
  }
});

describe("cluster membership is tri-state", () => {
  it("never renders Join for a member during a slow cluster load", async () => {
    let resolveDetail!: (value: unknown) => void;
    let resolveMine!: (value: unknown[]) => void;
    apiMocks.getCommunity.mockReturnValue(new Promise((resolve) => { resolveDetail = resolve; }));
    apiMocks.myCommunities.mockReturnValue(new Promise((resolve) => { resolveMine = resolve; }));

    const client = newClient();
    const { container } = await mount(<CommunityAssetsPage community="campus-builders" />, client);
    expect(joinButton(container)).toBeUndefined();

    await act(async () => resolveDetail(detail("campus-builders", "Campus Builders", "member")));
    await waitFor(() => expect(container.textContent).toContain("Campus Builders"));
    expect(joinButton(container)).toBeUndefined();

    await act(async () => resolveMine([listed("campus-builders", "Campus Builders", "member")]));
    expect(joinButton(container)).toBeUndefined();
  });

  it("never renders Join for a cached member whose old detail cache says non-member", async () => {
    apiMocks.getCommunity.mockReturnValue(new Promise(() => {}));
    apiMocks.myCommunities.mockReturnValue(new Promise(() => {}));
    const client = newClient();
    client.setQueryData(["my-communities"], [listed("campus-builders", "Campus Builders", "member")]);
    client.setQueryData(["community", "campus-builders"], detail("campus-builders", "Campus Builders", null));

    const { container } = await mount(<CommunityAssetsPage community="campus-builders" />, client);
    expect(container.textContent).toContain("Campus Builders");
    expect(joinButton(container)).toBeUndefined();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(joinButton(container)).toBeUndefined();
  });

  it("shows Join only after a non-member membership is known", async () => {
    let resolveDetail!: (value: unknown) => void;
    let resolveMine!: (value: unknown[]) => void;
    apiMocks.getCommunity.mockReturnValue(new Promise((resolve) => { resolveDetail = resolve; }));
    apiMocks.myCommunities.mockReturnValue(new Promise((resolve) => { resolveMine = resolve; }));

    const client = newClient();
    const { container } = await mount(<CommunityAssetsPage community="campus-builders" />, client);
    expect(joinButton(container)).toBeUndefined();

    await act(async () => resolveDetail(detail("campus-builders", "Campus Builders", null)));
    await act(async () => resolveMine([]));
    await waitFor(() => expect(joinButton(container)).toBeDefined());
    expect(joinButton(container)?.textContent).toContain("Join Campus Builders");
  });

  it("keeps member state after Join and an immediate refresh with cached data", async () => {
    let calls = 0;
    apiMocks.getCommunity.mockImplementation(async () => {
      calls += 1;
      return detail("campus-builders", "Campus Builders", calls === 1 ? null : "member");
    });
    apiMocks.myCommunities.mockResolvedValueOnce([]).mockResolvedValue([listed("campus-builders", "Campus Builders", "member")]);
    let resolveJoin!: (value: { ok: true }) => void;
    apiMocks.joinCommunity.mockReturnValue(new Promise((resolve) => { resolveJoin = resolve; }));

    const client = newClient();
    const { container } = await mount(<CommunityAssetsPage community="campus-builders" />, client);
    await waitFor(() => expect(joinButton(container)).toBeDefined());

    await act(async () => {
      joinButton(container)?.click();
      await Promise.resolve();
    });
    await waitFor(() => expect(joinButton(container)).toBeUndefined());
    expect((client.getQueryData(["community", "campus-builders"]) as ReturnType<typeof detail>).community.role).toBe("member");
    expect((client.getQueryData(["my-communities"]) as ReturnType<typeof listed>[]).some((item) => item.slug === "campus-builders")).toBe(true);

    await act(async () => resolveJoin({ ok: true }));
    await waitFor(() => expect((client.getQueryData(["community", "campus-builders"]) as ReturnType<typeof detail>).community.role).toBe("member"));

    // Simulate a reload that restored the persisted cache while the network is slow.
    const persistedMine = client.getQueryData(["my-communities"]);
    const persistedDetail = client.getQueryData(["community", "campus-builders"]);
    apiMocks.getCommunity.mockReturnValue(new Promise(() => {}));
    apiMocks.myCommunities.mockReturnValue(new Promise(() => {}));
    const freshClient = newClient();
    freshClient.setQueryData(["my-communities"], persistedMine);
    freshClient.setQueryData(["community", "campus-builders"], persistedDetail);
    const { container: fresh } = await mount(<CommunityAssetsPage community="campus-builders" />, freshClient);
    expect(joinButton(fresh)).toBeUndefined();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(joinButton(fresh)).toBeUndefined();
  });

  it("keeps last known membership when a refetch fails offline", async () => {
    apiMocks.getCommunity.mockRejectedValue(new Error("offline"));
    apiMocks.myCommunities.mockRejectedValue(new Error("offline"));

    const memberClient = newClient();
    memberClient.setQueryData(["my-communities"], [listed("campus-builders", "Campus Builders", "member")]);
    memberClient.setQueryData(["community", "campus-builders"], detail("campus-builders", "Campus Builders", "member"));
    const { container: member } = await mount(<CommunityAssetsPage community="campus-builders" />, memberClient);
    await waitFor(() => expect(member.textContent).toContain("Campus Builders"));
    await act(async () => { await memberClient.invalidateQueries(); });
    expect(member.textContent).toContain("Campus Builders");
    expect(joinButton(member)).toBeUndefined();

    const outsiderClient = newClient();
    outsiderClient.setQueryData(["my-communities"], []);
    outsiderClient.setQueryData(["community", "campus-builders"], detail("campus-builders", "Campus Builders", null));
    const { container: outsider } = await mount(<CommunityAssetsPage community="campus-builders" />, outsiderClient);
    await waitFor(() => expect(joinButton(outsider)).toBeDefined());
    await act(async () => { await outsiderClient.invalidateQueries(); });
    expect(joinButton(outsider)).toBeDefined();
  });

  it("Explore shows Open for a member cluster and never Join while membership is unknown", async () => {
    let resolveExplore!: (value: unknown) => void;
    let resolveMine!: (value: unknown[]) => void;
    apiMocks.exploreCommunities.mockReturnValue(new Promise((resolve) => { resolveExplore = resolve; }));
    apiMocks.myCommunities.mockReturnValue(new Promise((resolve) => { resolveMine = resolve; }));

    const client = newClient();
    const { container } = await mount(<ExploreView />, client);
    expect(joinButton(container)).toBeUndefined();

    await act(async () => resolveExplore({
      items: [
        {
          ...listed("campus-builders", "Campus Builders", "member"),
          relation: "none",
          joined: false,
          role: null,
        },
      ],
      nextCursor: null,
    }));
    await waitFor(() => expect(container.textContent).toContain("Campus Builders"));
    expect(joinButton(container)).toBeUndefined();

    await act(async () => resolveMine([listed("campus-builders", "Campus Builders", "member")]));
    await waitFor(() => expect(openLink(container)).toBeDefined());
    expect(joinButton(container)).toBeUndefined();
  });

  it("reconciles join and leave across detail, my clusters and Explore caches", () => {
    const client = newClient();
    client.setQueryData(["community", "campus-builders"], detail("campus-builders", "Campus Builders", null));
    client.setQueryData(["my-communities"], []);
    client.setQueryData(["explore-communities", "All", "top", ""], {
      pages: [{ items: [{ ...listed("campus-builders", "Campus Builders", "member"), relation: "none", joined: false, role: null }] }],
    });

    setCommunityMembership(client, { slug: "campus-builders", id: "id-campus-builders", community: listed("campus-builders", "Campus Builders", "member") }, { status: "member", role: "member" });
    expect((client.getQueryData(["community", "campus-builders"]) as ReturnType<typeof detail>).community.role).toBe("member");
    expect((client.getQueryData(["my-communities"]) as ReturnType<typeof listed>[]).some((item) => item.slug === "campus-builders")).toBe(true);
    expect((client.getQueryData(["explore-communities", "All", "top", ""]) as { pages: Array<{ items: Array<{ relation: string }> }> }).pages[0].items[0].relation).toBe("member");

    setCommunityMembership(client, { slug: "campus-builders", id: "id-campus-builders" }, { status: "not-member" });
    expect((client.getQueryData(["community", "campus-builders"]) as ReturnType<typeof detail>).community.role).toBeNull();
    expect((client.getQueryData(["my-communities"]) as ReturnType<typeof listed>[]).some((item) => item.slug === "campus-builders")).toBe(false);
    expect((client.getQueryData(["explore-communities", "All", "top", ""]) as { pages: Array<{ items: Array<{ relation: string }> }> }).pages[0].items[0].relation).toBe("none");
  });
});

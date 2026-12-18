// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddAssetDialog } from "./AddAssetDialog";

const apiMocks = vi.hoisted(() => ({
  getAssetCatalog: vi.fn<() => Promise<unknown>>(),
  addAsset: vi.fn<(slug: string, key: string) => Promise<unknown>>(),
  createCommunityAsset: vi.fn<(slug: string, data: unknown) => Promise<unknown>>(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    getAssetCatalog: apiMocks.getAssetCatalog,
    addAsset: apiMocks.addAsset,
    createCommunityAsset: apiMocks.createCommunityAsset,
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/",
  useParams: () => ({}),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...props }: React.ComponentProps<"a">) => React.createElement("a", { href, ...props }, children) };
});

const catalog = [
  { key: "introductions", name: "introductions", description: "Say hello", kind: "chat", category: "Community", permissions: { canRead: ["owner", "admin", "member"], canPost: ["owner", "admin", "member"], canPin: ["owner", "admin"] }, unique: true },
  { key: "resources", name: "resources", description: "Links", kind: "list", category: "Resources", permissions: { canRead: ["owner", "admin", "member"], canPost: ["owner", "admin", "member"], canPin: ["owner", "admin"] }, unique: true },
];

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function waitFor(assertion: () => void, attempts = 80) {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try { assertion(); return; } catch (error) { lastError = error; await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); }); }
  }
  throw lastError;
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  root = createRoot(container);
  apiMocks.getAssetCatalog.mockResolvedValue(catalog);
  apiMocks.addAsset.mockResolvedValue({ id: "a1", name: "introductions", slug: "introductions" });
  apiMocks.createCommunityAsset.mockResolvedValue({ id: "c1", name: "flights", slug: "flights" });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("AddAssetDialog", () => {
  it("renders the soft modal and closes on Escape", async () => {
    const onClose = vi.fn();
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <AddAssetDialog communitySlug="web3-club" existing={[]} onClose={onClose} />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => expect(document.body.textContent).toContain("Add an asset"));
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("shows custom asset form validation", async () => {
    const onClose = vi.fn();
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <AddAssetDialog communitySlug="web3-club" existing={[]} onClose={onClose} />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => expect(document.body.textContent).toContain("Create"));
    const createBtn = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Create");
    await act(async () => { createBtn?.click(); });
    await waitFor(() => expect(document.body.textContent).toContain("Create custom asset"));
    const nameInput = document.querySelector('input[aria-label="Asset name"]') as HTMLInputElement;
    expect(nameInput).not.toBeNull();
  });
});

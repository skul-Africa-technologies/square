// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RulesList } from "./ClusterModeration";

const apiMocks = vi.hoisted(() => ({
  listClusterRules: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@/lib/api", () => ({
  api: { listClusterRules: apiMocks.listClusterRules },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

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
  apiMocks.listClusterRules.mockResolvedValue({ items: [], agreementRequired: false, acknowledged: true, rulesVersion: 1 });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("Guidelines TOC", () => {
  it("renders table of contents when there are 3+ headings", async () => {
    const guidelines = "1. First rule\n\n2. Second rule\n\n3. Third rule\n\nSome body text.";
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <RulesList slug="c1" guidelines={guidelines} canManage={false} />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => expect(document.body.textContent).toContain("On this page"));
    expect(document.body.textContent).toContain("First rule");
  });
});

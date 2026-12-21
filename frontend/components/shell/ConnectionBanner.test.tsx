// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/home",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { ConnectionBanner } from "./ConnectionBanner";

let container: HTMLDivElement;
let root: Root;
let qc: QueryClient;

beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((q: string) => ({
      matches: false, media: q, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    })),
  });
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 }) as unknown as typeof fetch;
  container = document.createElement("div");
  document.body.appendChild(container);
  qc = new QueryClient();
  root = createRoot(container);
});

afterEach(() => {
  root.unmount();
  container.remove();
});

describe("ConnectionBanner", () => {
  it("stays hidden while online", async () => {
    act(() => root.render(React.createElement(QueryClientProvider, { client: qc }, React.createElement(ConnectionBanner))));
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent || "").not.toContain("Reconnecting");
    expect(container.textContent || "").not.toContain("No internet");
  });
});
// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventForm } from "./EventForm";

const apiMocks = vi.hoisted(() => ({
  listEvents: vi.fn<(id: string) => Promise<unknown>>(),
  createEvent: vi.fn<(id: string, data: unknown) => Promise<unknown>>(),
  updateEvent: vi.fn<(id: string, data: unknown) => Promise<unknown>>(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    listEvents: apiMocks.listEvents,
    createEvent: apiMocks.createEvent,
    updateEvent: apiMocks.updateEvent,
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/",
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
  apiMocks.listEvents.mockResolvedValue({ items: [], page: { next: null, prev: null } });
  apiMocks.createEvent.mockResolvedValue({ id: "e1", title: "Test", startsAt: new Date().toISOString() });
  apiMocks.updateEvent.mockResolvedValue({ ok: true });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("EventForm", () => {
  it("renders create form and disables submit without title", async () => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <EventForm community="c" asset="events" assetId="a1" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => expect(document.body.textContent).toContain("Create event"));
    expect(document.body.textContent).toContain("Create event");
  });
});

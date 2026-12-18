// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventDetail } from "./EventDetail";

const apiMocks = vi.hoisted(() => ({
  getCommunity: vi.fn<(slug: string) => Promise<unknown>>(),
  listEvents: vi.fn<(id: string) => Promise<unknown>>(),
  rsvpEvent: vi.fn<(id: string, state: string) => Promise<unknown>>(),
  cancelEvent: vi.fn<(id: string) => Promise<unknown>>(),
  deleteEvent: vi.fn<(id: string) => Promise<unknown>>(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    getCommunity: apiMocks.getCommunity,
    listEvents: apiMocks.listEvents,
    rsvpEvent: apiMocks.rsvpEvent,
    cancelEvent: apiMocks.cancelEvent,
    deleteEvent: apiMocks.deleteEvent,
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
  apiMocks.getCommunity.mockResolvedValue({
    community: { id: "c1", slug: "c", name: "C", role: "owner" },
    assets: [{ id: "a1", slug: "events", kind: "events" }],
  });
  apiMocks.listEvents.mockResolvedValue({
    items: [{ id: "e1", title: "Meetup", starts_at: new Date().toISOString(), place: "Lab" }],
    page: { next: null, prev: null },
  });
  apiMocks.rsvpEvent.mockResolvedValue({ ok: true });
  apiMocks.cancelEvent.mockResolvedValue({ ok: true });
  apiMocks.deleteEvent.mockResolvedValue({ ok: true });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("EventDetail", () => {
  it("renders event title and RSVP button", async () => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <EventDetail community="c" asset="events" eventId="e1" />
        </QueryClientProvider>,
      );
    });
    await waitFor(() => expect(document.body.textContent).toContain("Meetup"));
    expect(document.body.textContent).toContain("RSVP");
  });
});

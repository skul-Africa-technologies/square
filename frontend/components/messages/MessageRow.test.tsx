// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MessageRow, canGroup, dayLabel, type MessageItem } from "./MessageRow";
import { LocalErrorBoundary } from "@/components/ui/error-boundary";

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
      React.createElement("a", { href, ...props }, children),
  };
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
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
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
});

async function render(element: React.ReactNode) {
  await act(async () => root.render(element));
}

const base: MessageItem = {
  id: "m1",
  authorId: "u2",
  authorUsername: "tunde-ade",
  content: "Hello",
  createdAt: "2026-12-10T10:00:00.000Z",
};

describe("MessageRow with missing data", () => {
  it("renders a message whose content is undefined", async () => {
    await render(<MessageRow item={{ ...base, content: undefined }} />);
    expect(container.querySelector('[data-testid="message-row"]')).not.toBeNull();
    expect(container.textContent).toContain("#tunde-ade");
  });

  it("renders a message whose content is null and author name is missing", async () => {
    await render(
      <MessageRow item={{ ...base, content: null, authorUsername: undefined, rank: undefined }} />,
    );
    expect(container.querySelector('[data-testid="message-row"]')).not.toBeNull();
    expect(container.innerHTML).not.toContain("undefined");
  });

  it("renders a reply preview whose snippet and author are missing", async () => {
    await render(
      <MessageRow
        item={{
          ...base,
          replyPreview: {
            id: "m0",
            authorUsername: "",
            snippet: "",
          } as MessageItem["replyPreview"],
        }}
      />,
    );
    expect(container.textContent).toContain("Message");
  });

  it("keeps dates safe when createdAt is missing", () => {
    expect(dayLabel(undefined)).toBe("");
    expect(canGroup({ ...base, createdAt: undefined }, { ...base, createdAt: undefined })).toBe(false);
  });
});

describe("LocalErrorBoundary", () => {
  it("shows the item placeholder and keeps the rest of the screen", async () => {
    function Broken(): React.ReactNode {
      throw new Error("tile failed");
    }
    await render(
      <div>
        <span>still here</span>
        <LocalErrorBoundary fallback={<span>placeholder</span>}>
          <Broken />
        </LocalErrorBoundary>
      </div>,
    );
    expect(container.textContent).toContain("still here");
    expect(container.textContent).toContain("placeholder");
  });
});

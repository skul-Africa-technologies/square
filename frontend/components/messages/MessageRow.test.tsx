// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MessageRow, canGroup, dayLabel, type MessageItem } from "./MessageRow";
import { LocalErrorBoundary } from "@/components/ui/error-boundary";

vi.mock("next/font/google", () => {
  const font = () => ({ className: "font-test", style: {}, variable: "" });
  return { Sora: font, IBM_Plex_Mono: font };
});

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

describe("MessageRow layout and avatars", () => {
  it("lets a two-mention message use the full body width and keeps mention chips inline", async () => {
    await render(
      <MessageRow
        item={{ ...base, content: "Welcome guys @amaka-eze @tunde-ade today is the community link up" }}
        onReply={() => {}}
      />,
    );
    const paragraph = container.querySelector('[data-testid="message-row"] p');
    expect(paragraph).not.toBeNull();
    expect(paragraph?.className).toContain("w-full");
    expect(paragraph?.className).toContain("min-w-0");
    expect(paragraph?.className).toContain("[overflow-wrap:anywhere]");
    expect(paragraph?.className).not.toContain("max-w-3xl");
    const pills = container.querySelectorAll('[data-testid="mention-pill"]');
    expect(pills).toHaveLength(2);
    for (const pill of pills) {
      expect(pill.parentElement?.className).toContain("inline-block");
    }
    const actions = container.querySelector('[data-testid="message-row"] button');
    expect(actions?.parentElement?.className).toContain("absolute");
  });

  it("wraps a long unbroken string anywhere instead of overflowing", async () => {
    const longWord = "a".repeat(160);
    await render(<MessageRow item={{ ...base, content: longWord }} />);
    const paragraph = container.querySelector('[data-testid="message-row"] p');
    expect(paragraph?.textContent).toBe(longWord);
    expect(paragraph?.className).toContain("[overflow-wrap:anywhere]");
  });

  it("shows the real avatar picture in a message and a placeholder only without one", async () => {
    await render(
      <MessageRow item={{ ...base, authorAvatar: { id: "guardians/neon-spiky-01" } }} />,
    );
    const image = container.querySelector('img[alt="tunde-ade avatar"]');
    expect(image?.getAttribute("src")).toBe("/avatars/small/guardians/neon-spiky-01.webp");
    await render(<MessageRow item={{ ...base }} />);
    expect(container.querySelector('img[alt="tunde-ade avatar"]')).toBeNull();
    expect(container.querySelector('[role="img"][aria-label="tunde-ade avatar"]')).not.toBeNull();
  });

  it("renders a notification card avatar with the same picture and no ring", async () => {
    await render(
      <MessageRow
        item={{
          ...base,
          authorUsername: "amaka-eze",
          authorAvatar: { id: "guardians/neon-spiky-01" },
          kind: "card",
          card: { tone: "blue", title: "Welcome", body: "Hello", attachments: [] },
        }}
      />,
    );
    const card = container.querySelector('[data-testid="notification-card"]');
    const image = container.querySelector('img[alt="amaka-eze avatar"]');
    expect(image?.getAttribute("src")).toBe("/avatars/small/guardians/neon-spiky-01.webp");
    let node: Element | null | undefined = image?.parentElement;
    while (node && node !== card) {
      expect(node.getAttribute("style") ?? "").not.toContain("box-shadow");
      node = node.parentElement;
    }
    expect(card?.textContent).toContain("Nobis");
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

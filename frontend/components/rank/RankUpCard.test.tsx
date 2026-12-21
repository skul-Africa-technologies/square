// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RankUpCard } from "./RankUpCard";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  (window as unknown as { matchMedia: unknown }).matchMedia = () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
  HTMLCanvasElement.prototype.getContext = (() => ({})) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
});

describe("RankUpCard", () => {
  it("shows unlocked avatars and choose-avatar calls handler", async () => {
    const onChooseAvatar = vi.fn();
    const onClose = vi.fn();
    await act(async () => {
      root.render(
        <RankUpCard
          rankKey="validator"
          username="preview-user"
          unlockedAvatarIds={["exclusive/neon-green-09"]}
          onChooseAvatar={onChooseAvatar}
          onClose={onClose}
        />,
      );
    });
    expect(document.body.textContent).toContain("New avatars unlocked");
    const btn = Array.from(document.body.querySelectorAll("button")).find((b) => b.textContent?.includes("Choose avatar"));
    expect(btn).toBeTruthy();
    await act(async () => {
      btn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onChooseAvatar).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Avatar } from "./redesign";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
});

describe("Avatar fallback", () => {
  it("renders the first letter when no avatar is provided", async () => {
    await act(async () => {
      root.render(<Avatar avatar={null} alt="Alice" size={40} />);
    });
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("A");
  });

  it("renders an img for a known avatar key", async () => {
    await act(async () => {
      root.render(<Avatar avatar="new/01_Crimson_Rogue" alt="Crimson Rogue" size={40} />);
    });
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    const expectedPath = ["", "avatars", "new", "256", "01_Crimson_Rogue.webp"].join("/");
    expect(img?.getAttribute("src")).toContain(expectedPath);
  });

  it("never renders an empty frame: fallback letter present when img errors", async () => {
    await act(async () => {
      root.render(<Avatar avatar="new/01_Crimson_Rogue" alt="Crimson Rogue" size={40} />);
    });
    const img = container.querySelector("img") as HTMLImageElement;
    await act(async () => {
      img.dispatchEvent(new Event("error"));
    });
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("C");
  });
});
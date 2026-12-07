// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Controller, useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Menu, Select } from "./dropdown";

const navigation = vi.hoisted(() => ({ pathname: "/home" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, ...props }: React.ComponentProps<"a">) =>
      React.createElement("a", { href, ...props }, children),
  };
});

let container: HTMLDivElement;
let root: Root;

async function render(element: React.ReactNode) {
  root = createRoot(container);
  await act(async () => root.render(element));
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  navigation.pathname = "/home";
  container = document.createElement("div");
  document.body.append(container);
  window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 0);
  window.cancelAnimationFrame = (frame) => window.clearTimeout(frame);
  window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  document.body.style.overflow = "";
  vi.restoreAllMocks();
});

function MenuHarness() {
  return (
    <Menu
      ariaLabel="Actions"
      items={[
        { id: "first", label: "First action" },
        { id: "second", label: "Second action" },
      ]}
      trigger={(props) => (
        <button
          ref={props.ref}
          type="button"
          onClick={props.onClick}
          onKeyDown={props.onKeyDown}
          aria-expanded={props.open}
          aria-controls={props.open ? props.controls : undefined}
          aria-haspopup={props.hasPopup}
        >
          Open menu
        </button>
      )}
    />
  );
}

describe("shared dropdown primitives", () => {
  it("supports menu keyboard navigation, Escape, and trigger focus restoration", async () => {
    await render(<MenuHarness />);
    const trigger = container.querySelector("button")!;
    await act(async () => trigger.click());
    await settle();

    const menu = document.body.querySelector<HTMLElement>('[role="menu"][aria-label="Actions"]')!;
    const options = menu.querySelectorAll<HTMLElement>('[role="menuitem"]');
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(menu.id);
    expect(document.activeElement).toBe(options[0]);

    await act(async () => {
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(document.activeElement).toBe(options[1]);

    await act(async () => {
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 170)));
    expect(document.body.querySelector('[role="menu"][aria-label="Actions"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on an outside pointer event and route changes", async () => {
    await render(<MenuHarness />);
    const trigger = container.querySelector("button")!;
    await act(async () => trigger.click());
    await settle();
    await act(async () => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 170)));
    expect(document.body.querySelector('[role="menu"][aria-label="Actions"]')).toBeNull();

    await act(async () => trigger.click());
    await settle();
    navigation.pathname = "/settings";
    await act(async () => root.render(<MenuHarness />));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 170)));
    expect(document.body.querySelector('[role="menu"][aria-label="Actions"]')).toBeNull();
  });

  it("opens long mobile selects in a sheet and updates the selection", async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    const changed = vi.fn();
    await render(
      <Select
        aria-label="Category"
        value="one"
        onChange={changed}
        options={["one", "two", "three", "four", "five", "six"].map((value) => ({ value, label: value }))}
      />,
    );
    const trigger = container.querySelector("button")!;
    await act(async () => trigger.click());
    await settle();

    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('[role="listbox"]')).not.toBeNull();
    expect(document.body.style.overflow).toBe("hidden");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    const six = dialog.querySelector<HTMLElement>('[role="option"][data-value="six"]')!;
    await act(async () => six.click());
    expect(changed).toHaveBeenCalledWith("six");
    await settle();
    expect(document.body.style.overflow).toBe("");
  });

  it("integrates with React Hook Form and exposes listbox semantics", async () => {
    const submit = vi.fn();
    function FormHarness() {
      const { control, handleSubmit } = useForm({ defaultValues: { feedback: "bug" } });
      return (
        <form onSubmit={handleSubmit(submit)}>
          <Controller
            name="feedback"
            control={control}
            render={({ field }) => (
              <Select
                aria-label="Feedback category"
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={[
                  { value: "bug", label: "Bug" },
                  { value: "idea", label: "Idea" },
                ]}
              />
            )}
          />
          <button type="submit">Submit</button>
        </form>
      );
    }

    await render(<FormHarness />);
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Feedback category"]')!;
    await act(async () => trigger.click());
    await settle();
    const option = document.body.querySelector<HTMLElement>('[role="option"][data-value="idea"]')!;
    expect(trigger.getAttribute("aria-controls")).toBe(option.closest('[role="listbox"]')?.id);
    await act(async () => option.click());
    await settle();
    await act(async () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(submit).toHaveBeenCalledWith({ feedback: "idea" }, expect.anything());
  });
});

// @vitest-environment jsdom

import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateCardScreen } from "./CreateCardScreen";
import { ClientApiError } from "@/lib/api/errors";

const apiMocks = vi.hoisted(() => ({
  uploadCardAttachment: vi.fn(),
  createCard: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    uploadCardAttachment: (...args: unknown[]) => apiMocks.uploadCardAttachment(...args),
    createCard: (...args: unknown[]) => apiMocks.createCard(...args),
  },
}));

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
  apiMocks.uploadCardAttachment.mockReset();
  apiMocks.createCard.mockReset();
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

async function render() {
  await act(async () => {
    root.render(
      <CreateCardScreen
        assetId="design-lab-general"
        assetName="general"
        communityName="Design Lab"
        currentUsername="amaka-eze"
        onClose={() => {}}
        onPosted={() => {}}
      />,
    );
  });
}

function chooseFiles(files: File[]) {
  const input = document.querySelector('input[type="file"][aria-label="Choose attachments"]') as HTMLInputElement;
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

async function waitFor(assertion: () => void, attempts = 80) {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    }
  }
  throw lastError;
}

function dialogText() {
  return document.querySelector('[role="dialog"][aria-label="New notification card"]')?.textContent ?? "";
}

describe("CreateCardScreen attachments", () => {
  it("shows a jpg, a png and a pdf in the card builder after upload", async () => {
    apiMocks.uploadCardAttachment.mockImplementation(async (file: File) => {
      const image = file.type.startsWith("image/");
      const url = `https://example.test/${file.name}`;
      return {
        id: `att-${file.name}`,
        kind: image ? "image" : "file",
        name: file.name,
        sizeBytes: file.size,
        mime: file.type || "application/octet-stream",
        url,
        ...(image ? { thumbUrl: url, displayUrl: url } : {}),
      };
    });
    await render();

    await act(async () => {
      chooseFiles([
        new File(["jpg"], "campus-photo.jpg", { type: "image/jpeg" }),
        new File(["png"], "club-logo.png", { type: "image/png" }),
        new File(["%PDF-1.7"], "event-brief.pdf", { type: "application/pdf" }),
      ]);
    });

    await waitFor(() => {
      const text = dialogText();
      expect(text).toContain("campus-photo.jpg");
      expect(text).toContain("club-logo.png");
      expect(text).toContain("event-brief.pdf");
      expect(text).not.toContain("Uploading");
    });
    expect(apiMocks.uploadCardAttachment).toHaveBeenCalledTimes(3);
    expect(document.querySelector('img[alt="campus-photo.jpg"]')).not.toBeNull();
    expect(document.querySelector('img[alt="club-logo.png"]')).not.toBeNull();
  });

  it("rejects an mp4 with a clear message and does not call the upload API", async () => {
    await render();

    await act(async () => {
      chooseFiles([new File(["video"], "clip.mp4", { type: "video/mp4" })]);
    });

    await waitFor(() => {
      expect(dialogText()).toContain("Videos are not allowed in cards.");
    });
    expect(apiMocks.uploadCardAttachment).not.toHaveBeenCalled();
    expect(document.querySelector('[aria-label="Remove clip.mp4"]')).toBeNull();
  });

  it("shows a friendly upload error with retry and no raw status code", async () => {
    apiMocks.uploadCardAttachment
      .mockRejectedValueOnce(new ClientApiError({ code: "card_attachment_upload_failed", message: "Upload failed. Try again." }, 415))
      .mockResolvedValueOnce({
        id: "att-retry",
        kind: "file",
        name: "notes.pdf",
        sizeBytes: 12,
        mime: "application/pdf",
        url: "https://example.test/notes.pdf",
      });
    await render();

    await act(async () => {
      chooseFiles([new File(["%PDF-1.7"], "notes.pdf", { type: "application/pdf" })]);
    });

    await waitFor(() => {
      expect(dialogText()).toContain("Upload failed. Try again.");
      expect(document.querySelector('[aria-label="Retry notes.pdf"]')).not.toBeNull();
    });
    expect(dialogText()).not.toContain("415");

    await act(async () => {
      (document.querySelector('[aria-label="Retry notes.pdf"]') as HTMLButtonElement).click();
    });

    await waitFor(() => {
      expect(document.querySelector('[aria-label="Retry notes.pdf"]')).toBeNull();
      expect(document.querySelector('[aria-label="Remove notes.pdf"]')).not.toBeNull();
      expect(dialogText()).not.toContain("Uploading");
    });
    expect(apiMocks.uploadCardAttachment).toHaveBeenCalledTimes(2);
  });

  it("renders one tail svg with the expected path and no clipPath leftovers", async () => {
    await render();
    await waitFor(() => {
      const card = document.querySelector('[data-testid="notification-card"]') as HTMLElement | null;
      expect(card).not.toBeNull();
      expect(card?.style.borderRadius).toBe("20px 0px 20px 20px");
      const tails = Array.from(document.querySelectorAll('svg')).filter((svg) => svg.getAttribute("viewBox") === "0 0 12 16");
      expect(tails).toHaveLength(2);
      const path = tails[0].querySelector("path");
      expect(path?.getAttribute("d")).toBe("M0 0 H12 C 7 1.5 2 6 0 16 Z");
      expect(document.querySelectorAll("clipPath")).toHaveLength(0);
    });
  });

  it("removes a failed attachment cleanly", async () => {
    apiMocks.uploadCardAttachment.mockRejectedValueOnce(
      new ClientApiError({ code: "card_attachment_upload_failed", message: "Upload failed. Try again." }, 500),
    );
    await render();

    await act(async () => {
      chooseFiles([new File(["%PDF-1.7"], "draft.pdf", { type: "application/pdf" })]);
    });
    await waitFor(() => {
      expect(document.querySelector('[aria-label="Remove draft.pdf"]')).not.toBeNull();
    });

    await act(async () => {
      (document.querySelector('[aria-label="Remove draft.pdf"]') as HTMLButtonElement).click();
    });

    expect(document.querySelector('[aria-label="Remove draft.pdf"]')).toBeNull();
    expect(document.querySelector('[aria-label="Retry draft.pdf"]')).toBeNull();
    expect(dialogText()).not.toContain("draft.pdf");
  });
});

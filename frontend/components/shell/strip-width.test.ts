import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

// The strip/sheet layout must use the single --shell-strip variable (56px, 52px
// below 340px). Fail if the old 72px width is hardcoded again.
const ROOT = resolve(__dirname, "../../..");
const FILES = [
  "frontend/app/globals.css",
  "frontend/components/shell/mobileShell.ts",
  "frontend/components/shell/MobileShell.tsx",
  "frontend/components/shell/CommunityStrip.tsx",
];

describe("strip width is not hardcoded to 72", () => {
  it("no standalone 72 in strip/sheet layout files", () => {
    const offenders: string[] = [];
    for (const f of FILES) {
      const text = readFileSync(join(ROOT, f), "utf8");
      text.split("\n").forEach((line, i) => {
        if (/\b72\b/.test(line)) offenders.push(`${f}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
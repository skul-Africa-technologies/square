import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

// Scoring internals (weights, caps, source names, ledger columns) must never
// appear in the frontend bundle, shared package, or user-facing docs.
const FORBIDDEN = [
  "dailyCap",
  "perEventXp",
  "RANKS_XP_",
  "RANKS_DAILY_CAP",
  "xp_awarded",
  "min_xp",
  "xp_daily",
  "sourceCap",
  "activeDay",
];

const ROOT = resolve(__dirname, "../../..");
const SCAN_DIRS = [join(ROOT, "frontend"), join(ROOT, "shared")];
const SCAN_FILES = [join(ROOT, "docs/frontend-api-needs.md")];
const EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".json", ".md", ".css", ".html"]);

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === ".next-dev" || name === "dist" || name.startsWith(".")) continue;
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (EXT.has(name.slice(name.lastIndexOf(".")))) out.push(p);
  }
}

describe("scoring internals are not exposed to the client", () => {
  it("frontend/ and shared/ contain no scoring keys", () => {
    const files: string[] = [];
    for (const d of SCAN_DIRS) walk(d, files);
    for (const f of SCAN_FILES) files.push(f);
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const token of FORBIDDEN) {
        if (text.includes(token)) offenders.push(`${f.replace(ROOT + "/", "")}: ${token}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
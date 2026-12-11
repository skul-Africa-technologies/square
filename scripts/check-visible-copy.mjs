#!/usr/bin/env node
/**
 * Fails when the visible word "community" or "communities" remains in UI copy.
 *
 * It reads source files and looks at two things only:
 *  - JSX text between tags
 *  - quoted strings that contain a space (so they read like a sentence or label)
 *
 * Code identifiers (query keys, routes, types, function names) are not
 * sentences, so they do not match. A small allow-list covers values that must
 * keep the old word: the asset category enum, seeded demo content, and image
 * paths.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const roots = [
  "frontend/app",
  "frontend/features",
  "frontend/components",
  "frontend/lib",
  "backend/gateway/src",
];
const skipFile = [
  /\.test\.[cm]?[jt]sx?$/,
  /\.spec\.[cm]?[jt]sx?$/,
  /\.d\.ts$/,
  /generated/,
  /api\/seed\.ts$/,
];
const skipLine = [
  /\b(SELECT|UPDATE|DELETE|INSERT)\b/,
  /\$\{/,
  /^\s*\/\//,
  /^\s*\*/,
  /^\s*\{?\/\*/,
  /^\s*import\b/,
  /^\s*from\b/,
  /^\s*type\b/,
  /^\s*\/\//,
];
const allow = [
  // Asset category value that is also a stored enum member.
  /^(Community|Communities)$/,
  /^Add asset to Community$/,
  /^Community assets$/,
  /Community list response/,
  /Community discovery/,
  /community-image\.webp/,
  /\/mock\/community-image/,
  // Log lines, not UI copy.
  /community-media upload/,
  /Reconciled community and DM/,
  /Expired community cleanup/,
  /Cloudinary is not configured/,
  /RedisRateLimiter is required/,
  /community operations/,
  /community-notification/,
  /community-create/,
  /community-media/,
];

// JSX text needs a closing tag on the same line, so code never matches.
const JSX_TEXT = />([^<>{}]*\bcommunit(?:y|ies)\b[^<>{}]*)</i;
const QUOTED = /(["'`])([^"'`\n]*)\1/g;
const WORD = /\bcommunit(?:y|ies)\b/i;
const CAPITAL_WORD = /^Communit(y|ies)$/;

function walk(dir, out) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist" || entry === ".next") continue;
    const path = join(dir, entry);
    const info = statSync(path);
    if (info.isDirectory()) walk(path, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(entry)) out.push(path);
  }
  return out;
}

const failures = [];
for (const base of roots) {
  let files;
  try {
    files = walk(join(root, base), []);
  } catch {
    continue;
  }
  for (const file of files) {
    if (skipFile.some((pattern) => pattern.test(file))) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      if (skipLine.some((pattern) => pattern.test(line))) return;
      const jsx = line.match(JSX_TEXT);
      const quoted = [...line.matchAll(QUOTED)]
        .map((match) => match[2])
        .filter((text) => WORD.test(text) && (text.includes(" ") || CAPITAL_WORD.test(text)));
      const candidates = [...quoted, ...(jsx ? [jsx[1].trim()] : [])];
      if (!candidates.length) return;
      if (candidates.every((text) => allow.some((pattern) => pattern.test(text)))) return;
      failures.push(`${relative(root, file)}:${index + 1}: ${candidates.join(" | ")}`);
    });
  }
}

if (failures.length) {
  console.error(`Visible copy still says "community" in ${failures.length} place(s):`);
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}
console.log("Visible copy check passed: no community wording in UI strings.");

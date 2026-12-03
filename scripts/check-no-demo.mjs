import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { relative, resolve, sep } from "node:path";

const root = resolve(import.meta.dirname, "..");
const frontend = resolve(root, "frontend");
const forbidden = [
  "#amaka-eze",
  "#max",
  "#victory-gray",
  "#tunde-ade",
  "#kemi-obi",
  "#zainab-b",
  "#chioma-n",
  "#sam-okoro",
  "you@example.com",
  "123456",
];
const sourceRoots = ["app", "components", "features", "lib"].map((path) => resolve(frontend, path));
const violations = [];

function isExcludedSource(path) {
  const relativePath = relative(frontend, path).split(sep).join("/");
  return relativePath.startsWith("app/dev/")
    || relativePath === "lib/api/mock.ts"
    || relativePath === "lib/api/seed.ts"
    || relativePath.endsWith(".test.ts")
    || relativePath.endsWith(".test.tsx")
    || relativePath.endsWith(".spec.ts")
    || relativePath.endsWith(".spec.tsx")
    || relativePath.includes("/generated/");
}

async function walk(directory, onFile) {
  if (!existsSync(directory)) return;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await walk(path, onFile);
    else await onFile(path);
  }
}

async function scanFile(path, label) {
  const contents = await readFile(path, "utf8");
  for (const value of forbidden) {
    const found = value === "123456"
      ? /(?:^|[^0-9])123456(?:$|[^0-9])/.test(contents)
      : contents.includes(value);
    if (found) violations.push(`${label}: ${relative(root, path)} contains "${value}"`);
  }
  if (label === "production bundle" && contents.includes("mockApi:()=>")) {
    violations.push(`${label}: ${relative(root, path)} includes the mock API module`);
  }
}

for (const sourceRoot of sourceRoots) {
  await walk(sourceRoot, async (path) => {
    if (!/\.(?:[cm]?[jt]sx?)$/.test(path) || isExcludedSource(path)) return;
    await scanFile(path, "source");
  });
}

const buildRoot = resolve(frontend, ".next");
if (!existsSync(buildRoot)) {
  violations.push("production bundle: frontend/.next is missing; run `pnpm --filter @square/frontend build:prod` first");
} else {
  for (const directory of ["static", "server"]) {
    await walk(resolve(buildRoot, directory), async (path) => {
      if (!/\.(?:css|html|js|json|map|mjs|txt)$/.test(path)) return;
      await scanFile(path, "production bundle");
    });
  }
}

const networkAuditPath = resolve(frontend, "test-results/no-demo-network.json");
if (existsSync(networkAuditPath)) {
  const audit = JSON.parse(await readFile(networkAuditPath, "utf8"));
  if (audit.containsDemo !== false || !Number.isInteger(audit.checkedResponses)) {
    violations.push("e2e network: response audit is missing, invalid, or found a demo string");
  }
} else {
  violations.push("e2e network: no captured real-flow audit found; run the gateway Playwright flow to verify responses");
}

if (violations.length) {
  process.stderr.write(`${violations.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write("No listed demo strings found in production source or bundle.\n");
}

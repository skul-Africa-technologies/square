import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const report = JSON.parse(readFileSync(resolve(root, "scripts/parity/diff-report.json"), "utf8"));
const categories = [
  "missingBackend",
  "missingFrontend",
  "pathMethodMismatch",
  "shapeMismatch",
  "authMismatch",
  "paginationMismatch",
  "errorShapeMismatch",
];
const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${key}:${stable(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
};
const baseline = Object.fromEntries(categories.map((category) => {
  const issues = report[category].map((item) => category === "missingFrontend"
    ? { endpoint: item.endpoint, handler: item.handler }
    : item);
  return [category, [...new Set(issues.map(stable))].sort()];
}));
const output = resolve(root, "scripts/parity/baseline.json");
for (const [source, snapshot] of [
  ["frontend-contract.json", "frontend-contract.before.json"],
  ["backend-contract.json", "backend-contract.before.json"],
  ["diff-report.json", "diff-report.before.json"],
]) {
  const snapshotPath = resolve(root, `scripts/parity/${snapshot}`);
  if (!existsSync(snapshotPath)) {
    writeFileSync(snapshotPath, readFileSync(resolve(root, `scripts/parity/${source}`)));
  }
}
writeFileSync(output, `${JSON.stringify({
  generatedFrom: "Reviewed scripts/parity/diff-report.json; update only after reviewing docs/parity-report.md",
  accepted: baseline,
}, null, 2)}\n`);
console.log(`Wrote scripts/parity/baseline.json from ${categories.reduce((total, category) => total + baseline[category].length, 0)} reviewed mismatch records.`);

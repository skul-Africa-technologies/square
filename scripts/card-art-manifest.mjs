import { readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "frontend", "public", "card-art");
const out = join(dir, "manifest.json");
const keys = new Set(["welcome", "event", "update", "announcement", "code", "alert", "hero"]);
const manifest = {};
if (existsSync(dir)) {
  for (const f of readdirSync(dir)) {
    const m = f.match(/^([a-z]+)\.(webp|png)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (!keys.has(key)) continue;
    // prefer webp over png if both exist
    if (!manifest[key] || m[2].toLowerCase() === "webp") manifest[key] = f;
  }
}
writeFileSync(out, JSON.stringify(manifest, null, 2) + "\n");
console.log("card-art manifest:", manifest);
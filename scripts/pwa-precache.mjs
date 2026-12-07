import { access, readFile, readdir, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { resolveBuildCommit } from "./build-version.mjs";

const frontend = process.cwd();
const staticDirectory = resolve(frontend, process.env.NEXT_DIST_DIR || ".next", "static");
const packageJson = JSON.parse(await readFile(resolve(frontend, "package.json"), "utf8"));
const commit = resolveBuildCommit(resolve(frontend, ".."));
const appVersion = `${packageJson.version}+${commit}`;
const assets = [];
const avatarDirectory = resolve(frontend, "public/avatars");

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      await collect(path);
      continue;
    }
    if (!/\.(?:js|css|woff2?|ttf|otf)$/.test(entry.name)) continue;
    assets.push(`/_next/static/${relative(staticDirectory, path).split(sep).join("/")}`);
  }
}

await collect(staticDirectory);
async function collectAvatars(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      await collectAvatars(path);
      continue;
    }
    if (entry.name.endsWith(".webp")) {
      assets.push(`/avatars/${relative(avatarDirectory, path).split(sep).join("/")}`);
    }
  }
}
await collectAvatars(avatarDirectory);
for (const image of ["hero-desktop.webp", "hero-mobile.webp"]) {
  const imagePath = resolve(frontend, "public/seasonal/christmas", image);
  try {
    await access(imagePath);
    assets.push(`/seasonal/christmas/${image}`);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}
assets.sort();
await writeFile(resolve(frontend, "public/pwa-precache.json"), `${JSON.stringify(assets, null, 2)}\n`);
await writeFile(
  resolve(frontend, "public/pwa-version.js"),
  `self.SQUARE_PWA_VERSION = ${JSON.stringify(appVersion)};\n`,
);
process.stdout.write(`Prepared ${assets.length} static assets for the PWA shell cache.\n`);

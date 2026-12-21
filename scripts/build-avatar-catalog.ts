import { copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { basename, extname, join, resolve } from "node:path";

const ROOT = process.cwd();
const SOURCE_ROOT = resolve(ROOT, "new-avatars");
const PUBLIC_ROOT = resolve(ROOT, "frontend", "public", "avatars");
const GENERATED_FILE = resolve(ROOT, "shared", "src", "avatarCatalog.generated.ts");

const FOLDERS = ["new", "locked"] as const;
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"]);

interface ManifestEntry {
  file: string;
  name: string;
  spec: string;
  dominant_colors: string[];
  bg?: string;
  tier?: string;
  unlock_rank?: string | null;
}

function isImageFile(name: string): boolean {
  return IMAGE_EXTENSIONS.has(extname(name).toLowerCase());
}

async function readManifest(folder: string): Promise<ManifestEntry[]> {
  const manifestPath = join(SOURCE_ROOT, folder, "manifest.json");
  let raw: string;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch (error) {
    throw new Error(`Missing manifest: ${manifestPath}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in manifest: ${manifestPath}`);
  }
  if (!Array.isArray(parsed)) throw new Error(`Manifest must be an array: ${manifestPath}`);
  return parsed.map((entry, index) => {
    if (!entry || typeof entry !== "object") throw new Error(`Manifest entry ${index} in ${manifestPath} is not an object`);
    const record = entry as Record<string, unknown>;
    if (typeof record.file !== "string") throw new Error(`Manifest entry ${index} in ${manifestPath} is missing file`);
    if (typeof record.name !== "string") throw new Error(`Manifest entry ${index} in ${manifestPath} is missing name`);
    if (typeof record.spec !== "string") throw new Error(`Manifest entry ${index} in ${manifestPath} is missing spec`);
    if (!Array.isArray(record.dominant_colors) || record.dominant_colors.some((value) => typeof value !== "string")) {
      throw new Error(`Manifest entry ${index} in ${manifestPath} is missing dominant_colors`);
    }
    return {
      file: record.file,
      name: record.name,
      spec: record.spec,
      dominant_colors: record.dominant_colors as string[],
      tier: typeof record.tier === "string" ? record.tier : undefined,
      unlock_rank: record.unlock_rank === null || typeof record.unlock_rank === "string" ? (record.unlock_rank as string | null) : undefined,
    };
  });
}

function gatedByColor(colors: string[]): boolean {
  return colors.some((color) => /gold|golden|amber|solar|molten|orange/i.test(color));
}

async function computeBackdrop(sourcePath: string, colors: string[]): Promise<string> {
  const img = sharp(sourcePath);
  const meta = await img.metadata();
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  if (meta.hasAlpha) {
    // subject average color
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 10) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    }
    if (n === 0) return "#101410";
    const ar = r / n, ag = g / n, ab = b / n;
    // mix 14% into #101410
    const mix = (c: number, a: number) => Math.round(16 * (1 - 0.14) + a * 0.14); // #10 = 16
    // panel #101410 = rgb(16,20,16)
    const pr = Math.round(16 * 0.86 + ar * 0.14);
    const pg = Math.round(20 * 0.86 + ag * 0.14);
    const pb = Math.round(16 * 0.86 + ab * 0.14);
    return `#${pr.toString(16).padStart(2, "0")}${pg.toString(16).padStart(2, "0")}${pb.toString(16).padStart(2, "0")}`;
  }
  // opaque: sample corners
  function sample(x: number, y: number) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y; yy < y + 8 && yy < h; yy++)
      for (let xx = x; xx < x + 8 && xx < w; xx++) {
        const i = (yy * w + xx) * 4;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
    return { r: r / n, g: g / n, b: b / n };
  }
  const c = sample(0, 0);
  const hex = (v: number) => Math.round(v).toString(16).padStart(2, "0");
  return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
}

async function main(): Promise<void> {
  const allEntries: Array<{
    key: string;
    name: string;
    spec: string;
    dominantColors: string[];
    folder: string;
    file: string;
    unlockRank: string | null;
    bg?: string;
  }> = [];

  for (const folder of FOLDERS) {
    const folderPath = join(SOURCE_ROOT, folder);
    let files: string[];
    try {
      files = await readdir(folderPath);
    } catch {
      throw new Error(`Missing avatar folder: ${folderPath}`);
    }
    const manifestEntries = await readManifest(folder);
    // compute backdrop colours and persist them into the manifest
    let manifestChanged = false;
    for (const entry of manifestEntries) {
      if (!entry.bg) {
        entry.bg = await computeBackdrop(join(folderPath, entry.file), entry.dominant_colors);
        manifestChanged = true;
      }
    }
    if (manifestChanged) {
      await writeFile(join(folderPath, "manifest.json"), JSON.stringify(manifestEntries, null, 2), "utf8");
    }
    const manifestFiles = new Set(manifestEntries.map((entry) => entry.file));
    const imageFiles = files.filter((file) => file !== "manifest.json" && isImageFile(file));

    for (const imageFile of imageFiles) {
      if (!manifestFiles.has(imageFile)) {
        throw new Error(`Image has no manifest entry: ${folder}/${imageFile}`);
      }
    }
    for (const entry of manifestEntries) {
      const sourcePath = join(folderPath, entry.file);
      try {
        await stat(sourcePath);
      } catch {
        throw new Error(`File listed in manifest is missing: ${folder}/${entry.file}`);
      }
      if (!imageFiles.includes(entry.file)) {
        throw new Error(`Manifest entry is not an image file: ${folder}/${entry.file}`);
      }
      const unlockRank = gatedByColor(entry.dominant_colors) ? "validator" : null;
      const key = `${folder}/${entry.file.replace(/\.[^.]+$/, "")}`;
      allEntries.push({
        key,
        name: entry.name,
        spec: entry.spec,
        dominantColors: entry.dominant_colors,
        folder,
        file: entry.file,
        unlockRank,
        bg: entry.bg,
      });

      const destDir = join(PUBLIC_ROOT, folder);
      await mkdir(destDir, { recursive: true });
      await copyFile(sourcePath, join(destDir, entry.file));
    }
  }

  const lines = [
    "export interface GeneratedAvatarEntry {",
    "  readonly key: string;",
    "  readonly name: string;",
    "  readonly spec: string;",
    "  readonly dominantColors: readonly string[];",
    "  readonly folder: string;",
    "  readonly file: string;",
    "  readonly unlockRank: string | null;",
    "  readonly bg?: string;",
    "}",
    "",
    "export const GENERATED_AVATAR_ENTRIES: readonly GeneratedAvatarEntry[] = [",
    ...allEntries.map((entry) =>
      `  { key: ${JSON.stringify(entry.key)}, name: ${JSON.stringify(entry.name)}, spec: ${JSON.stringify(entry.spec)}, dominantColors: ${JSON.stringify(entry.dominantColors)}, folder: ${JSON.stringify(entry.folder)}, file: ${JSON.stringify(entry.file)}, unlockRank: ${entry.unlockRank === null ? "null" : JSON.stringify(entry.unlockRank)}, bg: ${entry.bg === undefined ? "undefined" : JSON.stringify(entry.bg)} },`
    ),
    "] as const;",
    "",
  ];
  await mkdir(resolve(ROOT, "shared", "src"), { recursive: true });
  await writeFile(GENERATED_FILE, lines.join("\n"), "utf8");
  console.log(`Generated ${allEntries.length} avatar catalog entries.`);
}

void main();

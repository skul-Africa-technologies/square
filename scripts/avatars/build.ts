import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import sharp from "sharp";
import { AVATARS, AVATAR_SOURCE_FILES } from "../../shared/src/avatars";

const ROOT = process.cwd();
const SOURCE_DIR = resolve(process.env.AVATAR_SOURCE_DIR ?? resolve(ROOT, "../../Downloads/avatars"));
const OUTPUT_DIR = resolve(ROOT, "frontend/public/avatars");
const STATE_PATH = resolve(OUTPUT_DIR, ".build-state.json");
const SIZES = [
  { name: "small", pixels: 64, budget: 4 * 1024 },
  { name: "thumb", pixels: 128, budget: 10 * 1024 },
  { name: "display", pixels: 512, budget: 80 * 1024 },
] as const;
const CANVAS_SIZE = 512;
const SAFE_AREA_SIZE = 472;

type BuildState = Record<string, string>;

async function loadState(): Promise<BuildState> {
  if (!existsSync(STATE_PATH)) return {};
  return JSON.parse(await readFile(STATE_PATH, "utf8")) as BuildState;
}

async function normalize(sourcePath: string): Promise<Buffer> {
  const trimmed = await sharp(sourcePath)
    .rotate()
    .ensureAlpha()
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 8 })
    .png()
    .toBuffer();

  return sharp(trimmed)
    .resize(SAFE_AREA_SIZE, SAFE_AREA_SIZE, {
      fit: "contain",
      position: "centre",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .extend({
      top: (CANVAS_SIZE - SAFE_AREA_SIZE) / 2,
      bottom: (CANVAS_SIZE - SAFE_AREA_SIZE) / 2,
      left: (CANVAS_SIZE - SAFE_AREA_SIZE) / 2,
      right: (CANVAS_SIZE - SAFE_AREA_SIZE) / 2,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
}

async function writeVariants(id: string, normalized: Buffer): Promise<void> {
  for (const size of SIZES) {
    const outputPath = resolve(OUTPUT_DIR, size.name, `${id}.webp`);
    await mkdir(dirname(outputPath), { recursive: true });
    await sharp(normalized)
      .resize(size.pixels, size.pixels, {
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .webp({ quality: 80, alphaQuality: 100, effort: 4 })
      .toFile(outputPath);
  }
}

async function main(): Promise<void> {
  const state = await loadState();
  const nextState: BuildState = { ...state };
  let rebuilt = 0;
  const offenders: string[] = [];

  const processAvatar = async (avatar: (typeof AVATARS)[number]): Promise<string[]> => {
    const offenders: string[] = [];
    const source = AVATAR_SOURCE_FILES[avatar.id];
    if (!source) throw new Error(`Missing source mapping for avatar "${avatar.id}"`);
    const sourcePath = resolve(SOURCE_DIR, source.file);
    if (!existsSync(sourcePath)) throw new Error(`Avatar source not found: ${sourcePath}`);
    const sourceHash = createHash("sha256").update(await readFile(sourcePath)).digest("hex");
    const outputs = SIZES.map((size) => resolve(OUTPUT_DIR, size.name, `${avatar.id}.webp`));
    const outputsExist = outputs.every(existsSync);

    if (state[avatar.id] !== sourceHash || !outputsExist) {
      await writeVariants(avatar.id, await normalize(sourcePath));
      nextState[avatar.id] = sourceHash;
      rebuilt++;
    }

    for (let index = 0; index < SIZES.length; index++) {
      const size = SIZES[index];
      const outputPath = outputs[index];
      const file = await stat(outputPath);
      const metadata = await sharp(outputPath).metadata();
      if (metadata.width !== size.pixels || metadata.height !== size.pixels || !metadata.hasAlpha) {
        throw new Error(`Invalid ${size.name} output for ${avatar.id}: ${metadata.width}x${metadata.height}`);
      }
      if (file.size >= size.budget) {
        offenders.push(`${size.name}/${avatar.id}.webp (${file.size} bytes; budget ${size.budget - 1})`);
      }
    }
    return offenders;
  };

  const offenderGroups = await Promise.all(AVATARS.map(processAvatar));
  for (const group of offenderGroups) offenders.push(...group);

  await writeFile(STATE_PATH, `${JSON.stringify(nextState, null, 2)}\n`);
  if (offenders.length) {
    throw new Error(`Avatar size budgets exceeded:\n${offenders.map((item) => `- ${item}`).join("\n")}`);
  }

  console.log(`Built ${AVATARS.length} avatars (${rebuilt} regenerated); all size budgets passed.`);
}

void main();

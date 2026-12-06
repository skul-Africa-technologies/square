import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { relative, resolve } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "../frontend");
const publicRoot = resolve(root, "public");
const sources = resolve(root, "assets-src/official-logos");
const assets = resolve(publicRoot, "brand");
const background = "#0B0D0B";
const fontDirectory = resolve(root, "assets-src/fonts");
const fontConfigPath = resolve(tmpdir(), "square-logo-fonts.conf");
const splashSizes = [
  [1170, 2532], [1179, 2556], [1206, 2622], [1290, 2796],
  [1284, 2778], [1242, 2688], [1125, 2436], [828, 1792],
  [750, 1334], [1080, 2340], [1320, 2868],
];
const encoders = {
  normal: "logo.png",
  christmas: "christmas-logo.png",
};

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

await mkdir(sources, { recursive: true });
await writeFile(
  fontConfigPath,
  `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${fontDirectory}</dir><cachedir>${resolve(tmpdir(), "square-logo-font-cache")}</cachedir><include ignore_missing="yes">/etc/fonts/fonts.conf</include></fontconfig>`,
);
process.env.FONTCONFIG_FILE = fontConfigPath;
for (const filename of Object.values(encoders)) {
  const original = resolve(sources, filename);
  const publicOriginal = resolve(publicRoot, "official-logos", filename);
  if (!(await exists(original)) && await exists(publicOriginal)) {
    await copyFile(publicOriginal, original);
  }
  if (!(await exists(original))) {
    throw new Error(`Missing official logo source: ${original}`);
  }
  if (await exists(publicOriginal)) await unlink(publicOriginal);
}

const legacyAssets = [
  "logo-mark.png",
  "logo-wordmark.png",
  "Lime Circuit Square Logo.png",
];
const legacyDirectory = resolve(root, "assets-src/legacy-brand");
await mkdir(legacyDirectory, { recursive: true });
for (const filename of legacyAssets) {
  const publicPath = resolve(publicRoot, filename);
  const archivedPath = resolve(legacyDirectory, filename);
  if (await exists(publicPath)) {
    if (!(await exists(archivedPath))) await rename(publicPath, archivedPath);
    else await unlink(publicPath);
  }
}

async function trimAndClean(path, output) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width;
  let top = info.height;
  let right = -1;
  let bottom = -1;
  for (let pixel = 0; pixel < data.length / 4; pixel += 1) {
    const alphaIndex = pixel * 4 + 3;
    if (data[alphaIndex] <= 8) continue;
    const x = pixel % info.width;
    const y = Math.floor(pixel / info.width);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < left || bottom < top) throw new Error(`Logo has no visible pixels: ${path}`);

  const width = right - left + 1;
  const height = bottom - top + 1;
  const cropped = await sharp(path)
    .extract({ left, top, width, height })
    .ensureAlpha()
    .raw()
    .toBuffer();
  let clearedPixels = 0;
  for (let pixel = 0; pixel < cropped.length / 4; pixel += 1) {
    const index = pixel * 4;
    if (cropped[index + 3] <= 8) {
      if (cropped[index] || cropped[index + 1] || cropped[index + 2] || cropped[index + 3]) {
        clearedPixels += 1;
      }
      cropped[index] = 0;
      cropped[index + 1] = 0;
      cropped[index + 2] = 0;
      cropped[index + 3] = 0;
    }
  }
  await sharp(cropped, { raw: { width, height, channels: 4 } }).png().toFile(output);
  return { left, top, width, height, clearedPixels, sourceWidth: info.width, sourceHeight: info.height };
}

function greenBounds(image) {
  const { data, info } = image;
  let left = info.width;
  let top = info.height;
  let right = -1;
  let bottom = -1;
  for (let pixel = 0; pixel < data.length / 4; pixel += 1) {
    const index = pixel * 4;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    if (data[index + 3] <= 8 || green <= red + 30 || green <= blue + 30 || green <= 80) continue;
    const x = pixel % info.width;
    const y = Math.floor(pixel / info.width);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < left || bottom < top) throw new Error("Could not locate the green S in the official logo.");
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

async function transparentLogo(input, output, height) {
  await sharp(input)
    .resize({ height, fit: "inside", withoutEnlargement: false })
    .webp({ quality: 92, effort: 6, alphaQuality: 100 })
    .toFile(output);
}

function pngIco(pngFrames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngFrames.length, 4);
  const entries = [];
  let offset = header.length + 16 * pngFrames.length;
  for (const { size, data } of pngFrames) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size === 256 ? 0 : size, 0);
    entry.writeUInt8(size === 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...pngFrames.map(({ data }) => data)]);
}

function svgLabel(text, width, height, x, y, fontSize) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><text x="${x}" y="${y}" fill="#f5f7f2" font-family="Space Grotesk" font-size="${fontSize}" font-weight="700">${text}</text></svg>`,
  );
}

async function renderIcon(logoPath, size, fill, targetRatio, filename) {
  let maxExtent = Math.round(size * targetRatio);
  let logo = await sharp(logoPath)
    .resize(maxExtent, maxExtent, { fit: "inside", withoutEnlargement: false })
    .png()
    .toBuffer();
  const layer = async (input) => sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input, gravity: "centre" }])
    .png()
    .toBuffer();
  const composite = async (input) => sharp({
    create: { width: size, height: size, channels: 4, background: fill },
  })
    .composite([{ input, gravity: "centre" }])
    .png()
    .toBuffer();
  let result = await composite(logo);
  if (filename.endsWith("icon-maskable-512.png")) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const { data } = await sharp(await layer(logo)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let maxRadius = 0;
      for (let pixel = 0; pixel < data.length / 4; pixel += 1) {
        if (data[pixel * 4 + 3] <= 8) continue;
        const x = pixel % size;
        const y = Math.floor(pixel / size);
        maxRadius = Math.max(maxRadius, Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2));
      }
      if (maxRadius <= size * 0.4) return writeFile(filename, result);
      const reduced = Math.floor(maxExtent * 0.97);
      if (reduced < size * 0.6) break;
      maxExtent = reduced;
      logo = await sharp(logoPath)
        .resize(reduced, reduced, { fit: "inside", withoutEnlargement: false })
        .png()
        .toBuffer();
      result = await composite(logo);
    }
    throw new Error(`${filename} logo exceeds the 40% safe-circle radius.`);
  }
  await writeFile(filename, result);
}

const generated = {
  normal: {},
  christmas: {},
};

for (const [season, filename] of Object.entries(encoders)) {
  const originalPath = resolve(sources, filename);
  const trimmedPath = resolve(sources, "trimmed", filename);
  await mkdir(resolve(sources, "trimmed"), { recursive: true });
  const bounds = await trimAndClean(originalPath, trimmedPath);
  const { data, info } = await sharp(trimmedPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const sBounds = greenBounds({ data, info });
  const sourceHash = createHash("sha256")
    .update(await readFile(originalPath))
    .update(await readFile(trimmedPath))
    .digest("hex")
    .slice(0, 16);
  const outputDirectory = resolve(assets, season, sourceHash);
  await mkdir(outputDirectory, { recursive: true });

  for (const height of [32, 48, 64, 96]) {
    for (const scale of [1, 2, 3]) {
      await transparentLogo(trimmedPath, resolve(outputDirectory, `logo-${height}-${scale}x.webp`), height * scale);
    }
  }
  await transparentLogo(trimmedPath, resolve(outputDirectory, "logo-512.webp"), 512);
  await sharp(trimmedPath).resize({ height: 512 }).png().toFile(resolve(outputDirectory, "logo-512.png"));

  for (const [size, name] of [[192, "icon-192.png"], [512, "icon-512.png"]]) {
    await renderIcon(trimmedPath, size, background, 0.74, resolve(outputDirectory, name));
  }
  await renderIcon(trimmedPath, 512, background, 0.64, resolve(outputDirectory, "icon-maskable-512.png"));

  const faviconFrames = [];
  for (const size of [16, 32, 48]) {
    const favicon = await sharp(trimmedPath)
      .resize(Math.round(size * 0.92), Math.round(size * 0.92), { fit: "inside" })
      .png()
      .toBuffer();
    const icon = await sharp({
      create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    }).composite([{ input: favicon, gravity: "centre" }]).png().toBuffer();
    faviconFrames.push({ size, data: icon });
    if (size === 32) await writeFile(resolve(outputDirectory, "icon-32.png"), icon);
  }
  await writeFile(resolve(outputDirectory, "favicon.ico"), pngIco(faviconFrames));
  await writeFile(resolve(outputDirectory, "favicon-32.png"), faviconFrames[1].data);
  await writeFile(resolve(outputDirectory, "favicon-48.png"), faviconFrames[2].data);

  const monochromeData = Buffer.alloc(info.width * info.height * 4);
  for (let pixel = 0; pixel < info.width * info.height; pixel += 1) {
    const index = pixel * 4;
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const isS = data[index + 3] > 8 && green > red + 30 && green > blue + 30 && green > 80;
    if (isS) {
      monochromeData[index] = 255;
      monochromeData[index + 1] = 255;
      monochromeData[index + 2] = 255;
      monochromeData[index + 3] = data[index + 3];
    }
  }
  const monochrome = await sharp(monochromeData, {
    raw: { width: info.width, height: info.height, channels: 4 },
  }).png().toBuffer();
  await sharp({
    create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{
      input: await sharp(monochrome).resize(Math.round(512 * 0.72), Math.round(512 * 0.72), { fit: "inside" }).png().toBuffer(),
      gravity: "centre",
    }])
    .png()
    .toFile(resolve(outputDirectory, "icon-monochrome-512.png"));

  await renderIcon(trimmedPath, 180, background, 0.70, resolve(outputDirectory, "apple-touch-icon.png"));

  const splashFiles = [];
  for (const [width, height] of splashSizes) {
    const targetHeight = Math.round(width * 0.28);
    const logo = await sharp(trimmedPath).resize({ height: targetHeight, fit: "inside" }).png().toBuffer();
    const path = resolve(outputDirectory, `splash-${width}x${height}.png`);
    await sharp({
      create: { width, height, channels: 4, background },
    }).composite([{ input: logo, gravity: "centre" }]).png().toFile(path);
    splashFiles.push(`splash-${width}x${height}.png`);
  }

  if (season === "normal") {
    await writeFile(resolve(publicRoot, "email/square-logo.png"), await sharp(trimmedPath).resize(108, 120, { fit: "contain" }).png().toBuffer());
  }

  const logo = await sharp(trimmedPath).resize(315, 315, { fit: "inside" }).png().toBuffer();
  const ogSvg = svgLabel("Square", 1200, 630, 640, 350, 104);
  await sharp({ create: { width: 1200, height: 630, channels: 4, background } })
    .composite([
      { input: logo, left: 152, top: 158 },
      { input: ogSvg, left: 0, top: 0 },
    ])
    .png()
    .toFile(resolve(outputDirectory, "og-image.png"));

  const outputHash = createHash("sha256");
  for (const assetName of (await readdir(outputDirectory)).sort()) {
    outputHash.update(assetName).update(await readFile(resolve(outputDirectory, assetName)));
  }
  const hash = outputHash.digest("hex").slice(0, 16);
  const versionedDirectory = resolve(assets, season, hash);
  if (versionedDirectory !== outputDirectory) {
    if (await exists(versionedDirectory)) await rm(outputDirectory, { recursive: true });
    else await rename(outputDirectory, versionedDirectory);
  }
  const directory = `/brand/${season}/${hash}`;
  const optimizedBytes = (await Promise.all(
    (await readdir(versionedDirectory)).map(async (name) => (await stat(resolve(versionedDirectory, name))).size),
  )).reduce((total, size) => total + size, 0);
  const originalBytes = (await stat(originalPath)).size;
  const trimmedBytes = (await stat(trimmedPath)).size;
  process.stdout.write(
    `${season}: ${bounds.sourceWidth}x${bounds.sourceHeight} ${originalBytes} bytes -> ` +
    `${bounds.width}x${bounds.height} ${trimmedBytes} bytes; cleared ${bounds.clearedPixels} near-transparent fringe pixels; ` +
    `generated ${optimizedBytes} bytes of versioned assets.\n`,
  );
  generated[season] = {
    hash,
    directory,
    logoSize: { width: bounds.width, height: bounds.height },
    sBounds,
    icons: {
      icon192: `${directory}/icon-192.png`,
      icon512: `${directory}/icon-512.png`,
      maskable512: `${directory}/icon-maskable-512.png`,
      monochrome512: `${directory}/icon-monochrome-512.png`,
      appleTouch: `${directory}/apple-touch-icon.png`,
      icon32: `${directory}/icon-32.png`,
      favicon: `${directory}/favicon.ico`,
    },
    ogImage: `${directory}/og-image.png`,
    splash: splashFiles.map((name) => `${directory}/${name}`),
  };
}

function findArtworkBounds(data, size) {
  let left = size;
  let top = size;
  let right = -1;
  let bottom = -1;
  for (let pixel = 0; pixel < data.length / 4; pixel += 1) {
    const index = pixel * 4;
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    if (Math.abs(r - 11) < 12 && Math.abs(g - 13) < 12 && Math.abs(b - 11) < 12) continue;
    const x = pixel % size;
    const y = Math.floor(pixel / size);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < left || bottom < top) throw new Error("Generated icon has no visible logo.");
  return { left, top, right, bottom };
}

for (const season of ["normal", "christmas"]) {
  const set = generated[season];
  const dir = resolve(publicRoot, set.directory.slice(1));
  for (const [file, size] of [
    ["icon-192.png", 192],
    ["icon-512.png", 512],
    ["icon-maskable-512.png", 512],
    ["icon-monochrome-512.png", 512],
    ["apple-touch-icon.png", 180],
    ["icon-32.png", 32],
  ]) {
    const path = resolve(dir, file);
    const metadata = await sharp(path).metadata();
    if (metadata.width !== size || metadata.height !== size) {
      throw new Error(`${path} must be ${size}x${size}, got ${metadata.width}x${metadata.height}.`);
    }
  }
  for (const file of ["icon-192.png", "icon-512.png"]) {
    const size = file === "icon-192.png" ? 192 : 512;
    const { data } = await sharp(resolve(dir, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const bounds = findArtworkBounds(data, size);
    const ratio = Math.max(bounds.right - bounds.left + 1, bounds.bottom - bounds.top + 1) / size;
    if (ratio < 0.6) throw new Error(`${file} logo fills only ${(ratio * 100).toFixed(1)}% of the canvas.`);
  }
  const { data: maskableData } = await sharp(resolve(dir, "icon-maskable-512.png"))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const maskBounds = findArtworkBounds(maskableData, 512);
  let maxRadius = 0;
  for (let y = maskBounds.top; y <= maskBounds.bottom; y += 1) {
    for (let x = maskBounds.left; x <= maskBounds.right; x += 1) {
      const index = (y * 512 + x) * 4;
      if (Math.abs(maskableData[index] - 11) < 12 &&
          Math.abs(maskableData[index + 1] - 13) < 12 &&
          Math.abs(maskableData[index + 2] - 11) < 12) continue;
      maxRadius = Math.max(maxRadius, Math.hypot(x + 0.5 - 256, y + 0.5 - 256));
    }
  }
  if (maxRadius > 512 * 0.4) {
    throw new Error(`icon-maskable-512.png extends beyond its safe circle (${maxRadius.toFixed(1)}px).`);
  }
}

const previewDirectory = resolve(import.meta.dirname, "../docs/design");
await mkdir(previewDirectory, { recursive: true });
const masks = [
  ["circle", (size) => `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" />`],
  ["squircle", (size) => `<rect x="0" y="0" width="${size}" height="${size}" rx="${size * 0.27}" />`],
  ["rounded square", (size) => `<rect x="0" y="0" width="${size}" height="${size}" rx="${size * 0.16}" />`],
  ["iOS rounded", (size) => `<rect x="0" y="0" width="${size}" height="${size}" rx="${size * 0.225}" />`],
];
const previewTypes = [
  ["any · 192", "icon-192.png"],
  ["any · 512", "icon-512.png"],
  ["maskable · 512", "icon-maskable-512.png"],
  ["monochrome · 512", "icon-monochrome-512.png"],
  ["Apple · 180", "apple-touch-icon.png"],
];
const tileWidth = 240;
const tileHeight = 210;
const previewWidth = tileWidth * masks.length;
const previewHeight = tileHeight * previewTypes.length * 4 + 56;
const previewLayers = [];
previewLayers.push({
  input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${previewWidth}" height="56"><rect width="100%" height="100%" fill="#0B0D0B"/><text x="20" y="36" fill="#F5F7F2" font-family="Space Grotesk" font-weight="700" font-size="24">Square icon launcher previews</text></svg>`),
  left: 0,
  top: 0,
});
let row = 0;
for (const season of ["normal", "christmas"]) {
  const set = generated[season];
  const dir = resolve(publicRoot, set.directory.slice(1));
  for (const launcher of [
    ["dark launcher", "#151A16"],
    ["light launcher", "#E6E9E6"],
  ]) {
    const [launcherName, launcherColor] = launcher;
    for (const [iconName, iconFile] of previewTypes) {
      const source = await readFile(resolve(dir, iconFile));
      for (let column = 0; column < masks.length; column += 1) {
        const [maskName, shape] = masks[column];
        const maskSvg = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160">${shape(160).replace(/<(\w+)/, "<$1 fill=\"white\"")}</svg>`,
        );
        const masked = await sharp(source)
          .resize(160, 160, { fit: "fill" })
          .composite([{ input: maskSvg, blend: "dest-in" }])
          .png()
          .toBuffer();
        const labelColor = launcherColor === "#151A16" ? "#F5F7F2" : "#0B0D0B";
        const tile = await sharp({
          create: {
            width: tileWidth,
            height: tileHeight,
            channels: 4,
            background: launcherColor,
          },
        })
          .composite([
            {
              input: Buffer.from(
                `<svg xmlns="http://www.w3.org/2000/svg" width="${tileWidth}" height="32"><text x="12" y="21" fill="${labelColor}" font-family="Arial,sans-serif" font-size="12">${season} · ${iconName} · ${launcherName} · ${maskName}</text></svg>`,
              ),
              left: 0,
              top: 0,
            },
            { input: masked, left: 40, top: 38 },
          ])
          .png()
          .toBuffer();
        previewLayers.push({ input: tile, left: column * tileWidth, top: 56 + row * tileHeight });
      }
      row += 1;
    }
  }
}
await sharp({
  create: {
    width: previewWidth,
    height: previewHeight,
    channels: 4,
    background: "#0B0D0B",
  },
})
  .composite(previewLayers)
  .png()
  .toFile(resolve(previewDirectory, "icon-preview.png"));

const generatedFile = resolve(root, "lib/brand-assets.generated.json");
await writeFile(generatedFile, `${JSON.stringify(generated, null, 2)}\n`);

for (const filename of [
  "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png",
  "favicon-32.png", "favicon-48.png", "splash-1080x2340.png", "splash-1125x2436.png",
  "splash-1170x2532.png", "splash-1179x2556.png", "splash-1206x2622.png",
  "splash-1242x2688.png", "splash-1284x2778.png", "splash-1290x2796.png",
  "splash-1320x2868.png", "splash-750x1334.png", "splash-828x1792.png",
]) {
  const legacy = resolve(publicRoot, "icons", filename);
  if (await exists(legacy)) await unlink(legacy);
}
const oldFavicon = resolve(publicRoot, "favicon.ico");
if (await exists(oldFavicon)) await unlink(oldFavicon);

process.stdout.write(
  `Built normal ${generated.normal.hash} and christmas ${generated.christmas.hash} brand assets.\n`,
);

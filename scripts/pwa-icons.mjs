import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "../frontend/public");
const icons = resolve(root, "icons");
const source = resolve(root, "logo-mark.png");
const background = "#0B0D0B";

await mkdir(icons, { recursive: true });

async function squareIcon(size, filename, padding = 0.12) {
  const innerSize = Math.round(size * (1 - padding * 2));
  const logo = await sharp(source)
    .resize(innerSize, innerSize, { fit: "contain" })
    .png()
    .toBuffer();
  await sharp({
    create: { width: size, height: size, channels: 4, background },
  })
    .composite([{ input: logo, gravity: "centre" }])
    .png()
    .toFile(resolve(icons, filename));
}

await squareIcon(192, "icon-192.png");
await squareIcon(512, "icon-512.png");
await squareIcon(512, "icon-maskable-512.png", 0.2);
await squareIcon(180, "apple-touch-icon.png", 0.14);
await squareIcon(48, "favicon-48.png", 0.1);
await squareIcon(32, "favicon-32.png", 0.1);

const splashSizes = [
  [1170, 2532], [1284, 2778], [1290, 2796], [1242, 2688],
  [1125, 2436], [828, 1792], [750, 1334], [1179, 2556],
  [1206, 2622], [1320, 2868], [1080, 2340],
];
for (const [width, height] of splashSizes) {
  const logoSize = Math.round(Math.min(width, height) * 0.2);
  const logo = await sharp(source)
    .resize(logoSize, logoSize, { fit: "contain" })
    .png()
    .toBuffer();
  await sharp({
    create: { width, height, channels: 4, background },
  })
    .composite([{ input: logo, gravity: "centre" }])
    .png()
    .toFile(resolve(icons, `splash-${width}x${height}.png`));
}

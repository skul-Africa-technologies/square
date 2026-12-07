import { mkdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = process.cwd();
const sourceDirectory = resolve(root, "christmas");
const outputDirectory = resolve(root, "frontend/public/seasonal/christmas");

const images = [
  {
    input: "christmas_mascot_desktop_3x1.jpg",
    output: "hero-desktop.webp",
    width: 1600,
    height: 530,
    maxBytes: 150 * 1024,
    quality: 76,
  },
  {
    input: "christmas_mascot_mobile_2x1.jpg",
    output: "hero-mobile.webp",
    width: 800,
    height: 400,
    maxBytes: 80 * 1024,
    quality: 72,
  },
];

await mkdir(outputDirectory, { recursive: true });

for (const image of images) {
  const input = resolve(sourceDirectory, image.input);
  const output = resolve(outputDirectory, image.output);
  await sharp(input)
    .resize(image.width, image.height, { fit: "cover", position: "centre" })
    .webp({ quality: image.quality, effort: 6, smartSubsample: true })
    .toFile(output);
  const result = await stat(output);
  if (result.size > image.maxBytes) {
    throw new Error(`${image.output} is ${result.size} bytes; expected at most ${image.maxBytes}`);
  }
  process.stdout.write(`${image.output}: ${image.width}x${image.height}, ${result.size} bytes\n`);
}

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { AVATARS } from "../../shared/src/avatars";

const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
const apiKey = process.env.CLOUDINARY_API_KEY;
const apiSecret = process.env.CLOUDINARY_API_SECRET;
const root = process.cwd();

async function main(): Promise<void> {
  if (!cloudName || !apiKey || !apiSecret) {
    console.log("Cloudinary is not configured; skipped avatar sync.");
    return;
  }

  const mappingPath = resolve(root, "backend/gateway/src/avatar-cloudinary-map.ts");
  const mapping: Record<string, string> = {};
  for (const avatar of AVATARS) {
    const filePath = resolve(root, "frontend/public/avatars/display", `${avatar.id}.webp`);
    if (!existsSync(filePath)) throw new Error(`Missing display avatar: ${avatar.id}`);
    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `square/avatars/${avatar.id}`;
    const signatureInput = `overwrite=false&public_id=${publicId}&timestamp=${timestamp}`;
    const signature = createHash("sha1").update(`${signatureInput}${apiSecret}`).digest("hex");
    const form = new FormData();
    form.set("file", new Blob([await readFile(filePath)], { type: "image/webp" }), `${avatar.id}.webp`);
    form.set("api_key", apiKey);
    form.set("timestamp", String(timestamp));
    form.set("signature", signature);
    form.set("public_id", publicId);
    form.set("overwrite", "false");
    form.set("folder", "square/avatars");

    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: "POST",
      body: form,
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Cloudinary sync failed for ${avatar.id}: ${detail.slice(0, 300)}`);
    }
    mapping[avatar.id] = publicId;
  }

  await writeFile(
    mappingPath,
    `export const AVATAR_CLOUDINARY_PUBLIC_IDS: Readonly<Record<string, string>> = ${JSON.stringify(mapping, null, 2)};\n`
  );
  console.log(`Synced ${AVATARS.length} display avatars to Cloudinary.`);
}

void main();

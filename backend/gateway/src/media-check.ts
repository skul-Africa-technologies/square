import "reflect-metadata";
import { config as loadDotEnv } from "dotenv";
import { resolve } from "node:path";
import {
  CLOUDINARY_SIGNATURE_ALGORITHM,
  checkCloudinaryHealth,
  describeCloudinaryError,
  destroyCloudinaryImage,
  resolveCloudinaryCredentials,
  uploadImageBuffer,
  type CloudinaryConfig,
} from "./cloudinary";

// 1x1 transparent PNG.
const TEST_IMAGE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64",
);
const FOLDER = "square/_healthcheck";
const PUBLIC_ID = "media-check";

async function main(): Promise<void> {
  loadDotEnv({ path: resolve(__dirname, "../../.env"), quiet: true });
  const config = {
    CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
  } as CloudinaryConfig;

  const { credentials, warnings } = resolveCloudinaryCredentials(config);
  for (const warning of warnings) console.warn(warning);
  if (!credentials) {
    console.error("media:check failed: cloudinary credentials are not configured");
    process.exitCode = 1;
    return;
  }
  console.log(
    `cloudinary: cloud=${credentials.cloudName} signature=${CLOUDINARY_SIGNATURE_ALGORITHM}`,
  );

  const health = await checkCloudinaryHealth(config);
  if (health.status !== "ready") {
    console.error(`media:check failed: cloudinary ${health.status} ${health.detail ?? ""}`.trim());
    process.exitCode = 1;
    return;
  }
  console.log("cloudinary: ok");

  const uploadedPublicId = `${FOLDER}/${PUBLIC_ID}`;
  try {
    const result = await uploadImageBuffer(config, TEST_IMAGE, {
      folder: FOLDER,
      public_id: PUBLIC_ID,
      overwrite: true,
      invalidate: true,
    });
    console.log(`media:check upload ok: ${result.secure_url}`);
    await destroyCloudinaryImage(config, uploadedPublicId);
    console.log("media:check delete ok");
    console.log("media:check passed");
  } catch (error) {
    const failure = describeCloudinaryError(error);
    console.error(`media:check failed: ${failure.code} ${failure.detail}`);
    process.exitCode = 1;
  }
}

void main();

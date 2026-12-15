import { v2 as cloudinary } from "cloudinary";
import type { UploadApiOptions, UploadApiResponse } from "cloudinary";
import type { BackendConfig } from "@square/kernel";

export type CloudinarySignatureAlgorithm = "sha1" | "sha256";

// ONE place for the signing algorithm. Cloudinary signs with SHA-1 unless the
// account is switched to SHA-256. Set CLOUDINARY_SIGNATURE_ALGORITHM=sha256 only
// when the Cloudinary account uses SHA-256.
export const CLOUDINARY_SIGNATURE_ALGORITHM: CloudinarySignatureAlgorithm =
  (process.env.CLOUDINARY_SIGNATURE_ALGORITHM ?? "").trim().toLowerCase() === "sha256"
    ? "sha256"
    : "sha1";

export const MEDIA_STORAGE_UNAVAILABLE = "MEDIA_STORAGE_UNAVAILABLE";
export const MEDIA_STORAGE_MISCONFIGURED = "MEDIA_STORAGE_MISCONFIGURED";

type CloudinaryConfigKeys =
  | "CLOUDINARY_CLOUD_NAME"
  | "CLOUDINARY_API_KEY"
  | "CLOUDINARY_API_SECRET";

export type CloudinaryConfig = Pick<BackendConfig, CloudinaryConfigKeys>;

export type CloudinaryCredentials = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

export type CloudinaryFailure = {
  code: typeof MEDIA_STORAGE_UNAVAILABLE | typeof MEDIA_STORAGE_MISCONFIGURED;
  status: number;
  message: string;
  detail: string;
};

function cleanEnvValue(value: string | undefined | null): string | undefined {
  if (typeof value !== "string") return undefined;
  let next = value.trim();
  if (
    next.length >= 2 &&
    ((next.startsWith('"') && next.endsWith('"')) || (next.startsWith("'") && next.endsWith("'")))
  ) {
    next = next.slice(1, -1).trim();
  }
  return next.length > 0 ? next : undefined;
}

function parseCloudinaryUrl(value: string | undefined): CloudinaryCredentials | null {
  const cleaned = cleanEnvValue(value);
  if (!cleaned) return null;
  try {
    const url = new URL(cleaned);
    if (url.protocol !== "cloudinary:") return null;
    const cloudName = cleanEnvValue(decodeURIComponent(url.hostname));
    const apiKey = cleanEnvValue(decodeURIComponent(url.username));
    const apiSecret = cleanEnvValue(decodeURIComponent(url.password));
    if (!cloudName || !apiKey || !apiSecret) return null;
    return { cloudName, apiKey, apiSecret };
  } catch {
    return null;
  }
}

/** Trim whitespace and strip surrounding quotes from the Cloudinary settings. */
export function resolveCloudinaryCredentials(
  config: CloudinaryConfig,
  env: Record<string, string | undefined> = process.env,
): { credentials: CloudinaryCredentials | null; warnings: string[] } {
  const warnings: string[] = [];
  const cloudName = cleanEnvValue(config.CLOUDINARY_CLOUD_NAME);
  const apiKey = cleanEnvValue(config.CLOUDINARY_API_KEY);
  const apiSecret = cleanEnvValue(config.CLOUDINARY_API_SECRET);
  const fromUrl = parseCloudinaryUrl(env.CLOUDINARY_URL);

  if (cloudName && apiKey && apiSecret) {
    if (env.CLOUDINARY_URL) {
      warnings.push(
        "cloudinary: CLOUDINARY_URL and CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET are both set; using CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET",
      );
    }
    return { credentials: { cloudName, apiKey, apiSecret }, warnings };
  }
  if (cloudName || apiKey || apiSecret) {
    warnings.push(
      "cloudinary: cloud name, API key and API secret must be set together; uploads stay disabled",
    );
    return { credentials: null, warnings };
  }
  if (fromUrl) return { credentials: fromUrl, warnings };
  return { credentials: null, warnings };
}

export function hasCloudinaryCredentials(config: CloudinaryConfig): boolean {
  return resolveCloudinaryCredentials(config).credentials !== null;
}

function configureCloudinary(credentials: CloudinaryCredentials): typeof cloudinary {
  cloudinary.config({
    cloud_name: credentials.cloudName,
    api_key: credentials.apiKey,
    api_secret: credentials.apiSecret,
    secure: true,
    signature_algorithm: CLOUDINARY_SIGNATURE_ALGORITHM,
  });
  return cloudinary;
}

export class CloudinaryUploadError extends Error {
  constructor(readonly failure: CloudinaryFailure) {
    super(failure.message);
    this.name = "CloudinaryUploadError";
  }
}

function statusOf(error: unknown): number {
  if (error && typeof error === "object") {
    for (const key of ["http_code", "statusCode", "status"] as const) {
      const value = (error as Record<string, unknown>)[key];
      if (typeof value === "number") return value;
    }
  }
  return 0;
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") {
    return (error as { message: string }).message;
  }
  return "unknown error";
}

/** Remove secrets, credentials and URLs from an upstream message. */
function sanitizeCloudinaryDetail(status: number, message: string): string {
  const sanitized = message
    .replace(/cloudinary:\/\/[^\s"']+/gi, "[cloudinary-url]")
    .replace(/https?:\/\/[^\s"']+/gi, "[url]")
    .replace(/(api_secret|api_key|signature)=[^\s&"']+/gi, "$1=[redacted]")
    .slice(0, 300);
  return `status=${status || "unknown"} message=${sanitized}`;
}

export function describeCloudinaryError(error: unknown): CloudinaryFailure {
  if (error instanceof CloudinaryUploadError) return error.failure;
  const status = statusOf(error);
  const message = messageOf(error);
  const detail = sanitizeCloudinaryDetail(status, message);
  const looksMisconfigured =
    status === 401 ||
    status === 403 ||
    /invalid signature/i.test(message) ||
    /unknown api key/i.test(message) ||
    /invalid (credentials|api key)/i.test(message);
  if (looksMisconfigured) {
    return {
      code: MEDIA_STORAGE_MISCONFIGURED,
      status: 503,
      message: "Couldn't upload the photo. Please try again.",
      detail,
    };
  }
  return {
    code: MEDIA_STORAGE_UNAVAILABLE,
    status: 502,
    message: "Couldn't upload the photo. Please try again.",
    detail,
  };
}

/** Upload a buffer with the official Cloudinary SDK; the SDK signs the request. */
export async function uploadImageBuffer(
  config: CloudinaryConfig,
  buffer: Buffer,
  options: UploadApiOptions,
): Promise<UploadApiResponse> {
  const { credentials } = resolveCloudinaryCredentials(config);
  if (!credentials) {
    throw new CloudinaryUploadError({
      code: MEDIA_STORAGE_MISCONFIGURED,
      status: 503,
      message: "Couldn't upload the photo. Please try again.",
      detail: "status=unknown message=cloudinary credentials are not configured",
    });
  }
  const client = configureCloudinary(credentials);
  return new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = client.uploader.upload_stream(
      { ...options, resource_type: "image" },
      (error, result) => {
        if (error) {
          reject(new CloudinaryUploadError(describeCloudinaryError(error)));
          return;
        }
        if (!result) {
          reject(
            new CloudinaryUploadError({
              code: MEDIA_STORAGE_UNAVAILABLE,
              status: 502,
              message: "Couldn't upload the photo. Please try again.",
              detail: "status=unknown message=cloudinary returned no result",
            }),
          );
          return;
        }
        resolve(result);
      },
    );
    stream.end(buffer);
  });
}

/** Upload a non-image (raw) buffer for card file attachments. */
export async function uploadRawBuffer(
  config: CloudinaryConfig,
  buffer: Buffer,
  options: UploadApiOptions,
): Promise<UploadApiResponse> {
  const { credentials } = resolveCloudinaryCredentials(config);
  if (!credentials) {
    throw new CloudinaryUploadError({
      code: MEDIA_STORAGE_MISCONFIGURED,
      status: 503,
      message: "Couldn't upload the file. Please try again.",
      detail: "status=unknown message=cloudinary credentials are not configured",
    });
  }
  const client = configureCloudinary(credentials);
  return new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = client.uploader.upload_stream(
      { ...options, resource_type: "raw" },
      (error, result) => {
        if (error) {
          reject(new CloudinaryUploadError(describeCloudinaryError(error)));
          return;
        }
        if (!result) {
          reject(new CloudinaryUploadError({
            code: MEDIA_STORAGE_UNAVAILABLE,
            status: 502,
            message: "Couldn't upload the file. Please try again.",
            detail: "status=unknown message=cloudinary returned no result",
          }));
          return;
        }
        resolve(result);
      },
    );
    stream.end(buffer);
  });
}

export async function destroyCloudinaryResource(
  config: CloudinaryConfig,
  publicId: string,
  resourceType: "image" | "raw",
): Promise<void> {
  const { credentials } = resolveCloudinaryCredentials(config);
  if (!credentials) throw new Error("cloudinary credentials are not configured");
  const client = configureCloudinary(credentials);
  await client.uploader.destroy(publicId, { resource_type: resourceType });
}

export async function destroyCloudinaryImage(
  config: CloudinaryConfig,
  publicId: string,
): Promise<void> {
  const { credentials } = resolveCloudinaryCredentials(config);
  if (!credentials) throw new Error("cloudinary credentials are not configured");
  const client = configureCloudinary(credentials);
  await client.uploader.destroy(publicId, { resource_type: "image" });
}

export type CloudinaryHealthStatus =
  | "ready"
  | "misconfigured"
  | "unavailable"
  | "not_configured";

export type CloudinaryHealth = {
  status: CloudinaryHealthStatus;
  detail?: string;
};

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("cloudinary ping timed out")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Non-fatal reachability check: cloudinary.api.ping(). */
export async function checkCloudinaryHealth(
  config: CloudinaryConfig,
  timeoutMs = 5_000,
): Promise<CloudinaryHealth> {
  const { credentials } = resolveCloudinaryCredentials(config);
  if (!credentials) return { status: "not_configured" };
  try {
    const client = configureCloudinary(credentials);
    await withTimeout(client.api.ping(), timeoutMs);
    return { status: "ready" };
  } catch (error) {
    const failure = describeCloudinaryError(error);
    return {
      status: failure.code === MEDIA_STORAGE_MISCONFIGURED ? "misconfigured" : "unavailable",
      detail: failure.detail,
    };
  }
}

/** Boot-time self-check. Never prints the secret or the full URL. */
export async function logCloudinaryBootCheck(config: CloudinaryConfig): Promise<void> {
  const { credentials, warnings } = resolveCloudinaryCredentials(config);
  for (const warning of warnings) console.warn(warning);
  if (!credentials) {
    console.warn("cloudinary: not configured");
    return;
  }
  const health = await checkCloudinaryHealth(config);
  if (health.status === "ready") {
    console.info(
      `cloudinary: ok (cloud=${credentials.cloudName} signature=${CLOUDINARY_SIGNATURE_ALGORITHM})`,
    );
    return;
  }
  console.warn(
    `cloudinary: ${health.status} (cloud=${credentials.cloudName} signature=${CLOUDINARY_SIGNATURE_ALGORITHM} ${health.detail ?? ""})`.trim(),
  );
}

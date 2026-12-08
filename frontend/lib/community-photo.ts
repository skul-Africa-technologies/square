import { UPLOAD_LIMITS } from "./upload";

const MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const SIGNATURES: Record<string, (bytes: Uint8Array) => boolean> = {
  "image/png": (bytes) =>
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a,
  "image/jpeg": (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  "image/webp": (bytes) =>
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50,
};

export type CommunityPhotoChecks = {
  width: number;
  height: number;
  isSquare: boolean;
  isLargeEnough: boolean;
  isWithinDimensions: boolean;
  isSupportedType: boolean;
  isWithinFileSize: boolean;
  isReadable: boolean;
};

export function detectCommunityPhotoType(bytes: Uint8Array): string | null {
  return Object.entries(SIGNATURES).find(([, matches]) => matches(bytes))?.[0] ?? null;
}

export function evaluateCommunityPhoto(
  file: File,
  dimensions: { width: number; height: number; isReadable?: boolean },
  detectedType: string | null,
): CommunityPhotoChecks {
  const { width, height } = dimensions;
  const maximumDimension = Math.max(width, height);
  return {
    width,
    height,
    isSquare:
      width > 0 &&
      height > 0 &&
      Math.abs(width - height) / maximumDimension <= 0.01,
    isLargeEnough: width >= 256 && height >= 256,
    isWithinDimensions: width <= 2048 && height <= 2048,
    isSupportedType:
      MIME_TYPES.has(file.type) &&
      detectedType === file.type,
    isWithinFileSize: file.size <= UPLOAD_LIMITS.icon,
    isReadable: dimensions.isReadable !== false,
  };
}

export async function inspectCommunityPhoto(
  file: File,
  objectUrl?: string,
): Promise<CommunityPhotoChecks> {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const detectedType = detectCommunityPhotoType(bytes);
  const ownsObjectUrl = objectUrl === undefined;
  const imageUrl = objectUrl ?? URL.createObjectURL(file);
  let width = 0;
  let height = 0;
  let isReadable = false;
  try {
    const image = new Image();
    image.src = imageUrl;
    await image.decode();
    width = image.naturalWidth;
    height = image.naturalHeight;
    isReadable = width > 0 && height > 0;
  } catch {
    isReadable = false;
  } finally {
    if (ownsObjectUrl) URL.revokeObjectURL(imageUrl);
  }
  return evaluateCommunityPhoto(file, { width, height, isReadable }, detectedType);
}

export function communityPhotoPassed(checks: CommunityPhotoChecks): boolean {
  return (
    checks.isSquare &&
    checks.isLargeEnough &&
    checks.isWithinDimensions &&
    checks.isSupportedType &&
    checks.isWithinFileSize &&
    checks.isReadable
  );
}

export function formatFileSize(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function communityPhotoError(checks: CommunityPhotoChecks, fileSize: number): string | null {
  if (!checks.isSupportedType) return "Choose a PNG, JPG, or WebP image.";
  if (!checks.isReadable) return "This file is not a readable image.";
  if (!checks.isSquare) return `Image is ${checks.width} x ${checks.height}. It must be square.`;
  if (!checks.isLargeEnough) return `Image is ${checks.width} x ${checks.height}. It must be at least 256 x 256.`;
  if (!checks.isWithinDimensions) return `Image is ${checks.width} x ${checks.height}. It must not exceed 2048 x 2048.`;
  if (!checks.isWithinFileSize) return `${formatFileSize(fileSize)} exceeds the 2 MB limit.`;
  return null;
}

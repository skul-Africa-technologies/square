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
  isLargeEnough: boolean;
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
  return {
    width,
    height,
    isLargeEnough: Math.min(width, height) >= 256,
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
    checks.isLargeEnough &&
    checks.isSupportedType &&
    checks.isWithinFileSize &&
    checks.isReadable
  );
}

export async function createCommunityPhotoCrop(sourceUrl: string): Promise<Blob> {
  const image = new Image();
  image.src = sourceUrl;
  await image.decode();

  const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
  const resizedWidth = Math.max(1, Math.round(image.naturalWidth * scale));
  const resizedHeight = Math.max(1, Math.round(image.naturalHeight * scale));
  const resizedCanvas = document.createElement("canvas");
  resizedCanvas.width = resizedWidth;
  resizedCanvas.height = resizedHeight;
  const resizedContext = resizedCanvas.getContext("2d");
  if (!resizedContext) throw new Error("Could not prepare the community photo preview.");
  resizedContext.drawImage(image, 0, 0, resizedWidth, resizedHeight);

  const side = Math.min(resizedWidth, resizedHeight);
  const left = Math.floor((resizedWidth - side) / 2);
  const top = Math.floor((resizedHeight - side) / 2);
  const cropCanvas = document.createElement("canvas");
  cropCanvas.width = side;
  cropCanvas.height = side;
  const cropContext = cropCanvas.getContext("2d");
  if (!cropContext) throw new Error("Could not prepare the community photo preview.");
  cropContext.drawImage(resizedCanvas, left, top, side, side, 0, 0, side, side);

  return new Promise((resolve, reject) => {
    cropCanvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("Could not prepare the community photo preview.")),
      "image/webp",
      0.9,
    );
  });
}

export function formatFileSize(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function communityPhotoError(checks: CommunityPhotoChecks, fileSize: number): string | null {
  if (!checks.isSupportedType || !checks.isReadable) return "This file isn't a supported image.";
  if (!checks.isLargeEnough) {
    return `${checks.width} x ${checks.height}. The shortest side must be at least 256px.`;
  }
  if (!checks.isWithinFileSize) {
    return `This file is too large (${formatFileSize(fileSize)}). The maximum is 5 MB.`;
  }
  return null;
}


export const UPLOAD_LIMITS = {
  icon: 5 * 1024 * 1024,
  banner: 4 * 1024 * 1024,
  postMedia: 20 * 1024 * 1024,
} as const;

export function validateUpload(kind: "icon" | "banner" | "post-media", file: File): string | null {
  if (kind === "icon" || kind === "banner") {
    const label = kind === "icon" ? "Icon" : "Banner";
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      return `${label} must be a PNG, JPG, or WebP image.`;
    }
    if (file.size > UPLOAD_LIMITS[kind]) {
      return `${label} must be ${UPLOAD_LIMITS[kind] / 1024 / 1024} MB or less.`;
    }
  } else {
    if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) return "Upload must be an image or short video.";
    if (file.size > UPLOAD_LIMITS.postMedia) return "Media must be 20 MB or less.";
  }
  return null;
}


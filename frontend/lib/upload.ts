import { z } from "zod";
import { api } from "./api";

export const UPLOAD_LIMITS = {
  avatar: 2 * 1024 * 1024,
  banner: 5 * 1024 * 1024,
  postMedia: 20 * 1024 * 1024,
} as const;

export function validateUpload(kind: "avatar" | "banner" | "post-media", file: File): string | null {
  if (kind === "avatar") {
    if (!file.type.startsWith("image/")) return "Avatar must be an image.";
    if (file.size > UPLOAD_LIMITS.avatar) return "Avatar must be 2 MB or less.";
  } else if (kind === "banner") {
    if (!file.type.startsWith("image/")) return "Banner must be an image.";
    if (file.size > UPLOAD_LIMITS.banner) return "Banner must be 5 MB or less.";
  } else {
    if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) return "Upload must be an image or short video.";
    if (file.size > UPLOAD_LIMITS.postMedia) return "Media must be 20 MB or less.";
  }
  return null;
}

const cloudinaryUploadResponseSchema = z.object({
  secure_url: z.string().url(),
}).passthrough();

export async function uploadAvatar(file: File): Promise<string> {
  const validationError = validateUpload("avatar", file);
  if (validationError) throw new Error(validationError);
  if (!["image/png", "image/jpeg"].includes(file.type)) {
    throw new Error("Avatar must be a PNG or JPG image.");
  }

  const signing = await api.signUpload({ kind: "avatar" });
  const body = new FormData();
  body.set("file", file);
  body.set("api_key", signing.apiKey);
  body.set("timestamp", String(signing.timestamp));
  body.set("signature", signing.signature);
  body.set("folder", signing.folder);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signing.cloudName)}/image/upload`, {
    method: "POST",
    body,
  });
  if (!response.ok) {
    throw new Error(`Avatar upload failed (${response.status})`);
  }
  const result: unknown = await response.json();
  return cloudinaryUploadResponseSchema.parse(result).secure_url;
}

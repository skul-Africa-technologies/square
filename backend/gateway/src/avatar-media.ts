import { getAvatar, type AvatarReference } from "@square/shared";
import { AVATAR_CLOUDINARY_PUBLIC_IDS } from "./avatar-cloudinary-map";

export function avatarReferenceForId(value: unknown): AvatarReference | undefined {
  if (typeof value !== "string" || !getAvatar(value)) return undefined;
  const publicId = AVATAR_CLOUDINARY_PUBLIC_IDS[value];
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  if (!publicId || !cloudName) return { id: value };
  return {
    id: value,
    url: `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/f_auto,q_auto,c_fit,w_512,h_512/${publicId}.webp`,
  };
}

import { ApiException } from "@square/kernel";

const COMMUNITY_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export function assertRequestContentType(input: {
  method: string;
  path: string;
  contentType: string | undefined;
}): void {
  const contentType = input.contentType?.split(";")[0]?.trim().toLowerCase() ?? "";
  const isCommunityImageUpload =
    input.method === "POST" &&
    /^\/v1\/communities\/[^/]+\/media\/(icon|banner)$/.test(input.path) &&
    COMMUNITY_IMAGE_TYPES.has(contentType);
  if (isCommunityImageUpload) return;

  if (input.method === "POST" && input.path === "/v1/cards/attachments") {
    if (contentType.startsWith("video/")) {
      throw new ApiException(415, "unsupported_media_type", "Videos are not allowed in cards");
    }
    return;
  }

  if (contentType !== "application/json") {
    throw new ApiException(415, "unsupported_media_type", "Requests must use application/json");
  }
}

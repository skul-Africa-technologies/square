export const STRIP_WIDTH_FULL = 56;
export const STRIP_WIDTH_NARROW = 52;
export const STRIP_EXPAND_GESTURE = true;
export const STRIP_ANIMATION_MS = 220;

/** Strip width for a viewport width: 52px below 340px, else 56px. */
export function stripWidthForViewport(viewportWidth: number): number {
  return viewportWidth < 340 ? STRIP_WIDTH_NARROW : STRIP_WIDTH_FULL;
}

/**
 * Room screens hide the community strip (content uses full width) and open it
 * on demand. Hub/list screens keep the strip visible. Decided from the route so
 * no page has to opt in.
 */
export function isRoomRoute(pathname: string): boolean {
  // DM thread: /dm/[conversationId] (but not the /dm list)
  if (/^\/dm\/[^/]+/.test(pathname)) return true;
  // Search screen: full width, back arrow is the primary control
  if (/^\/search/.test(pathname)) return true;
  // Settings sub-pages: full width with their own back arrow (the hub keeps the strip)
  if (/^\/settings\/.+/.test(pathname)) return true;
  // Asset page and its item/detail pages: /c/[community]/[asset](/[itemId])
  if (/^\/c\/[^/]+\/[^/]+/.test(pathname)) return true;
  // Preview asset pages
  if (/^\/explore\/[^/]+\/[^/]+/.test(pathname)) return true;
  return false;
}
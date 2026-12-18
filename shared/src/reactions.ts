import emojiRegex from "emoji-regex";
import { RGI_BASE_EMOJI } from "./emojiAllowlist";
import type { ReactionScope, ReactionSummary } from "./types";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🔥", "🎉", "👀", "🙏", "✅"] as const;
export const REACTION_CATEGORIES = ["Smileys", "People", "Nature", "Food", "Activity", "Travel", "Objects", "Symbols"] as const;
export const MAX_DISTINCT_REACTIONS_PER_MESSAGE = 20;
/** A user may hold exactly one reaction per message. */
export const MAX_REACTIONS_PER_USER_PER_MESSAGE = 1;

/**
 * Normalize an emoji key so visually identical emoji always group together:
 * Unicode NFC, variation selector FE0F removed, skin-tone modifiers and ZWJ
 * sequences preserved.
 */
export function normalizeReactionEmoji(value: string): string {
  return value.normalize("NFC").replace(/\uFE0F/g, "");
}

export function isAllowedReactionEmoji(value: string): boolean {
  const normalized = normalizeReactionEmoji(value);
  if (!normalized || new TextEncoder().encode(normalized).byteLength > 32) return false;
  // Compare against the normalized allowlist so emoji that differ only by a
  // text-presentation selector (FE0F) group consistently with normalization.
  const normalizedAllowlist = new Set(
    [...RGI_BASE_EMOJI].map((emoji) => normalizeReactionEmoji(emoji)),
  );
  if (normalizedAllowlist.has(normalized)) return true;
  if (!/\p{Emoji_Modifier}/u.test(normalized)) return false;
  const expression = emojiRegex();
  const match = expression.exec(normalized);
  return match?.index === 0 && match[0] === normalized && expression.exec(normalized) === null;
}

function increment(
  reactions: ReactionSummary[],
  emoji: string,
  currentUserId: string,
): ReactionSummary[] {
  const target = normalizeReactionEmoji(emoji);
  const existing = reactions.find((reaction) => normalizeReactionEmoji(reaction.emoji) === target);
  if (existing) {
    return reactions.map((reaction) =>
      normalizeReactionEmoji(reaction.emoji) === target
        ? { ...reaction, count: reaction.count + 1, me: true }
        : reaction,
    );
  }
  return [...reactions, { emoji: target, count: 1, me: true }];
}

function decrement(
  reactions: ReactionSummary[],
  emoji: string,
): ReactionSummary[] {
  const target = normalizeReactionEmoji(emoji);
  return reactions.flatMap((reaction) => {
    if (normalizeReactionEmoji(reaction.emoji) !== target || !reaction.me) return [reaction];
    return reaction.count <= 1 ? [] : [{ ...reaction, count: reaction.count - 1, me: false }];
  });
}

/**
 * Apply the current user's single-reaction intent for a message.
 * - `emoji === null` removes the user's reaction.
 * - same emoji is a no-op (idempotent).
 * - a different emoji moves the reaction (old -1, new +1) atomically.
 * - no existing reaction adds the emoji.
 * Stable order is preserved (first-use order); a brand-new emoji is appended.
 */
export function setMyReactionSummary(
  reactions: ReactionSummary[],
  emoji: string | null,
  currentUserId: string,
): ReactionSummary[] {
  const mine = reactions.find((reaction) => reaction.me);
  if (emoji === null) {
    return mine ? decrement(reactions, mine.emoji) : reactions;
  }
  const normalized = normalizeReactionEmoji(emoji);
  if (mine && normalizeReactionEmoji(mine.emoji) === normalized) return reactions;
  const withoutMine = mine ? decrement(reactions, mine.emoji) : reactions;
  if (!withoutMine.some((reaction) => normalizeReactionEmoji(reaction.emoji) === normalized)
    && withoutMine.length >= MAX_DISTINCT_REACTIONS_PER_MESSAGE) {
    throw new Error("Reaction limit reached");
  }
  return increment(withoutMine, normalized, currentUserId);
}

export function addReactionSummary(
  reactions: ReactionSummary[],
  emoji: string,
  userId: string,
  currentUserId: string,
): ReactionSummary[] {
  return setMyReactionSummary(reactions, emoji, currentUserId || userId);
}

export function removeReactionSummary(reactions: ReactionSummary[], emoji: string): ReactionSummary[] {
  const mine = reactions.find((reaction) => reaction.me && reaction.emoji === normalizeReactionEmoji(emoji));
  return mine ? decrement(reactions, mine.emoji) : reactions;
}

export function applyReactionCount(reactions: ReactionSummary[], emoji: string, count: number): ReactionSummary[] {
  const index = reactions.findIndex((reaction) => reaction.emoji === emoji);
  if (count <= 0) return reactions.filter((reaction) => reaction.emoji !== emoji);
  if (index < 0) return [...reactions, { emoji, count, me: false }];
  return reactions.map((reaction) => reaction.emoji === emoji ? { ...reaction, count } : reaction);
}

export interface ReactionRequest {
  scope: ReactionScope;
  roomId: string;
  messageId: string;
  emoji: string;
  add: boolean;
  clientId: string;
}
"use client";
import React, { forwardRef, lazy, Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getInitials, type Paginated, type ReactionSummary, type ReactionUser, type ReplyPreview } from "@square/shared";
import clsx from "clsx";
import { SmilePlus, CornerUpLeft } from "lucide-react";
import { isSelf } from "@/lib/nameColor";
import { Avatar } from "@/components/ui/redesign";
import { Username } from "@/components/ui/Username";
import { openReactionPicker, closeReactionPicker, useReactionPicker } from "./reactionPickerStore";
import { friendlyErrorMessage, showErrorToast } from "@/lib/errors";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { NotificationCardView, CardIcon } from "./NotificationCard";
import { useReactionAnimation } from "./useReactionAnimation";
import type { NotificationCard as NotificationCardData } from "@square/shared";

const LazyReactionPicker = lazy(() => import("./ReactionPicker").then(module => ({ default: module.ReactionPicker })));

export type MessageItem = {
  id: string;
  authorId: string;
  authorUsername?: string;
  rank?: string;
  authorAvatar?: { id: string; url?: string };
  content?: string | null;
  createdAt?: string;
  status?: "sending" | "sent" | "failed" | "seen";
  deleted?: boolean;
  moderatorHidden?: boolean;
  pinned?: boolean;
  replyToId?: string;
  replyPreview?: ReplyPreview;
  mine?: boolean;
  reactions?: ReactionSummary[];
  mentionedUserIds?: string[];
  kind?: "message" | "card";
  clientMsgId?: string;
  error?: string;
  card?: NotificationCardData;
  mentionsAll?: boolean;
  attachments?: NotificationCardData["attachments"];
  assetName?: string;
  communityName?: string;
  /** DM rows render @name as plain text (no tagging in DMs). */
  plainMentions?: boolean;
};

function renderContent(text: string | null | undefined, currentUsername: string, opts?: { plainMentions?: boolean; mentionsAll?: boolean }) {
  const usernamePattern = String.raw`[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+(?:-[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+)*`;
  const content = typeof text === "string" ? text : "";
  const codeParts = content.split(/(`+[^`]*`+)/g);
  return codeParts.flatMap((chunk, chunkIndex) => {
    if (/^`+[^`]*`+$/.test(chunk)) {
      return <code key={`code-${chunkIndex}`} className="rounded bg-surface px-1 text-[0.95em]">{chunk.replace(/^`+|`+$/g, "")}</code>;
    }
    if (opts?.plainMentions) {
      // DMs: everything is plain text (links still linkified, @name is not).
      const parts = chunk.split(new RegExp(`(https?:\\/\\/[^\\s]+)`, "gu"));
      return parts.map((part, index) =>
        /^https?:\/\/[^\s]+$/.test(part)
          ? <a key={`${chunkIndex}-${index}`} href={part} target="_blank" rel="noopener noreferrer" className="text-blue underline underline-offset-2 break-all">{part}</a>
          : <React.Fragment key={`${chunkIndex}-${index}`}>{part}</React.Fragment>,
      );
    }
    const parts = chunk.split(new RegExp(`(https?:\\/\\/[^\\s]+|(?<![\\p{L}\\p{N}._%+-])@${usernamePattern})`, "gu"));
    return parts.map((part, index) => {
      const key = `${chunkIndex}-${index}`;
      if (/^https?:\/\/[^\s]+$/.test(part)) {
        return <a key={key} href={part} target="_blank" rel="noopener noreferrer" className="text-blue underline underline-offset-2 break-all">{part}</a>;
      }
      if (/^@all$/i.test(part)) {
        return opts?.mentionsAll
          ? <span key={key} data-testid="mention-all-pill" className="rounded bg-blue-soft px-1 font-semibold text-blue-strong">@all</span>
          : <React.Fragment key={key}>{part}</React.Fragment>;
      }
      if (new RegExp(`^@${usernamePattern}$`, "u").test(part)) {
        return <MentionPill key={key} username={part.slice(1)} currentUsername={currentUsername} />;
      }
      return <React.Fragment key={key}>{part}</React.Fragment>;
    });
  });
}

function MentionPill({ username, currentUsername }: { username: string; currentUsername: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <Link
        href={`/u/${encodeURIComponent(username)}`}
        data-testid="mention-pill"
        className={clsx("rounded bg-blue-soft px-1 text-blue hover:underline", username.toLowerCase() === currentUsername.toLowerCase() && "font-semibold text-blue-strong")}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        @{username}
      </Link>
      {open && <span role="tooltip" className="absolute bottom-full left-0 z-tooltip mb-1 whitespace-nowrap rounded-lg border border-blue-border bg-bg-2 px-2 py-1 text-xs text-text shadow-lg">#{username} · View profile</span>}
    </span>
  );
}

export function dayLabel(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (day === today) return "Today";
  if (day === today - 86400000) return "Yesterday";
  return d.toLocaleDateString();
}

export function canGroup(a: MessageItem, b: MessageItem) {
  if (a.authorId !== b.authorId) return false;
  if (!a.createdAt || !b.createdAt) return false;
  const ta = new Date(a.createdAt).getTime();
  const tb = new Date(b.createdAt).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return false;
  return Math.abs(tb - ta) <= 5 * 60 * 1000;
}

export const MessageRow = forwardRef<HTMLDivElement, {
  item: MessageItem;
  currentUserId?: string;
  grouped?: boolean;
  showSeen?: boolean;
  flash?: boolean;
  onReply?: (item: MessageItem) => void;
  onDelete?: (item: MessageItem) => void;
  onReport?: (item: MessageItem) => void;
  onRetry?: (item: MessageItem) => void;
  retryDisabled?: boolean;
  retryLabel?: string;
  retryExhausted?: boolean;
  onJumpToReply?: (id: string) => void;
  showReactions?: boolean;
  canReact?: boolean;
  reactionDisabledReason?: string;
  currentUsername?: string;
  onFloatingUiChange?: (open: boolean) => void;
  onReaction?: (emoji: string, clientId: string) => Promise<void>;
  onReactionUsers?: (emoji: string, cursor?: string) => Promise<Paginated<ReactionUser>>;
}>(function MessageRow({ item, currentUserId, grouped, showSeen, flash, onReply, onDelete, onReport, onRetry,
retryDisabled = false,
retryLabel = "Retry",
retryExhausted = false, onJumpToReply, showReactions, canReact = true, reactionDisabledReason, currentUsername = "amaka-eze", onFloatingUiChange, onReaction, onReactionUsers }, ref) {
  const self = isSelf(item.authorId, currentUserId);
  const reactions = item.reactions || [];
  const reactionAnim = useReactionAnimation(reactions);
  const { messageId: openMessageId } = useReactionPicker();
  const pickerOpen = openMessageId === item.id;
  const [usersEmoji, setUsersEmoji] = useState<string | null>(null);
  const [reactionUsers, setReactionUsers] = useState<ReactionUser[]>([]);
  const [usersCursor, setUsersCursor] = useState<string | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(false);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const pending = useRef<string | undefined>(undefined);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (longPress.current) clearTimeout(longPress.current); }, []);
  useEffect(() => onFloatingUiChange?.(pickerOpen || !!usersEmoji), [onFloatingUiChange, pickerOpen, usersEmoji]);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setMobileViewport(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  async function toggleReaction(emoji: string) {
    if (!canReact || !onReaction || item.deleted) return;
    if (busy.current) {
      pending.current = emoji;
      return;
    }
    const clientId = `react:${item.id}:${currentUserId}`;
    busy.current = true;
    try {
      await onReaction(emoji, clientId);
    } catch (error) {
      if (process.env.NODE_ENV !== "production") console.error("[square] Could not update reaction", error);
      showErrorToast(friendlyErrorMessage(error, "Couldn't update your reaction. Try again."));
    } finally {
      busy.current = false;
      const queued = pending.current;
      pending.current = undefined;
      if (queued !== undefined) void toggleReaction(queued);
    }
  }

  async function showReactors(emoji: string, cursor?: string) {
    if (!onReactionUsers) return;
    setUsersEmoji(emoji);
    setLoadingUsers(true);
    try {
      const page = await onReactionUsers(emoji, cursor);
      setReactionUsers(current => cursor ? [...current, ...page.items] : page.items);
      setUsersCursor(page.nextCursor || null);
    } catch {
      showErrorToast("Couldn't load reactions. Try again.");
    } finally {
      setLoadingUsers(false);
    }
  }

  function openReactors(emoji: string) {
    void showReactors(emoji);
  }

  function closePicker() {
    closeReactionPicker();
    requestAnimationFrame(() => addButtonRef.current?.focus());
  }

  const reactorsContent = usersEmoji && (
    <>
      <div className="mb-3 flex items-center justify-between">
        <strong className="text-sm">{usersEmoji} reactions</strong>
        <button type="button" aria-label="Close reactions" onClick={() => setUsersEmoji(null)} className="rounded px-2 py-1 text-muted hover:bg-surface">Close</button>
      </div>
      <div className="mb-2 flex gap-1">{reactions.map(reaction => <button key={reaction.emoji} type="button" onClick={() => openReactors(reaction.emoji)} className="rounded px-2 py-1 text-xs hover:bg-surface">{reaction.emoji} {reaction.count}</button>)}</div>
      <ul className="space-y-2">
        {reactionUsers.map(user => (
          <li key={user.id} className="flex items-center gap-2 text-sm">
            {user.avatar ? <Avatar avatar={user.avatar} size={28} imageSize="small" alt={`${user.username} avatar`} shape="circle" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-[10px]">{getInitials(user.username)}</span>}
            <Username username={user.username} rank={user.rank} size={14} />
            {user.me && <span className="text-muted">(you)</span>}
          </li>
        ))}
      </ul>
      {loadingUsers && <p className="py-2 text-xs text-muted">Loading…</p>}
      {usersCursor && <button type="button" disabled={loadingUsers} onClick={() => void showReactors(usersEmoji, usersCursor)} className="mt-2 text-xs text-blue hover:underline">Load more</button>}
    </>
  );

  return (
    <div ref={ref} id={`msg-${item.id}`} data-testid="message-row" className={clsx("group relative rounded-lg px-2 py-1 transition-colors motion-reduce:transition-none [overflow-anchor:auto]", flash && "bg-blue-soft outline outline-1 outline-blue-border")}>
      <div className={clsx("flex", item.kind !== "card" && "gap-3")}>
        {item.kind !== "card" && <div className="w-9 shrink-0">
          {!grouped && (
            <Avatar
              avatar={item.authorAvatar}
              size={36}
              alt={`${item.authorUsername || item.authorId || "User"} avatar`}
            />
          )}
        </div>}
        <div className="min-w-0 flex-1">
          {!grouped && item.kind !== "card" && (
            <div className="flex items-baseline gap-2 mb-0.5">
              <span className="min-w-0 max-w-full truncate"><Username username={item.authorUsername || item.authorId || "user"} rank={item.rank ?? "nobis"} size={14} />{self && <span className="sr-only"> (you)</span>}</span>
              <span className="text-[11px] text-muted">{item.createdAt ? new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span>
              {item.pinned && <span className="text-[11px] text-lime">Pinned</span>}
            </div>
          )}
          {item.replyPreview && (
            <button type="button" onClick={() => item.replyPreview && onJumpToReply?.(item.replyPreview.id)} className="mb-1 flex items-center gap-2 text-xs text-muted hover:text-text w-full min-w-0">
              <CornerUpLeft className="h-3 w-3 shrink-0" aria-hidden />
              {item.replyPreview.kind === "card" ? (
                <>
                  {item.replyPreview.icon && <CardIcon value={item.replyPreview.icon} size={12} color="var(--muted)" />}
                  <span className="shrink-0">Replying to card:</span>
                  <span className="truncate min-w-0">{item.replyPreview.deleted ? "Original message was deleted" : item.replyPreview.snippet || "Card"}</span>
                </>
              ) : (
                <>
                  <span className="shrink-0">
                    <Username username={item.replyPreview.authorUsername || "unknown"} rank={item.replyPreview.rank ?? "nobis"} size={12} />
                  </span>
                  <span className="truncate min-w-0">{item.replyPreview.deleted ? "Original message was deleted" : item.replyPreview.snippet || "Message"}</span>
                </>
              )}
            </button>
          )}
                    {item.deleted ? (
            <p className="text-sm text-muted italic">{item.moderatorHidden ? "Message removed by a moderator" : "Message deleted"}</p>
          ) : item.kind === "card" && item.card ? (
            <>
              <div className="ml-auto flex max-w-[560px] items-start gap-2">
                {!grouped && (
                  <Avatar avatar={item.authorAvatar} size={mobileViewport ? 24 : 32} alt={`${item.authorUsername || item.authorId || "User"} avatar`} />
                )}
                {grouped && <div className="w-8 shrink-0" />}
                <div className="min-w-0 flex-1">
                  {!grouped && (
                    <div className="mb-0.5 flex items-baseline gap-2">
                      <span className="min-w-0 max-w-full truncate"><Username username={item.authorUsername || item.authorId || "user"} rank={item.rank ?? "nobis"} size={14} /></span>
                      <span className="text-[11px] text-muted">{item.createdAt ? new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span>
                    </div>
                  )}
                  <NotificationCardView
                card={item.card}
                assetName={item.assetName}
                communityName={item.communityName}
                authorUsername={item.authorUsername}
                authorAvatar={item.authorAvatar}
                rank={item.rank}
                createdAt={item.createdAt}
                reactions={reactions}
                canReact={showReactions && canReact}
                sending={item.status === "sending"}
                currentUsername={currentUsername}
                mentionsAll={item.mentionsAll}
                onReact={(emoji) => void toggleReaction(emoji)}
                onOpenPicker={() => openReactionPicker(item.id)}
                onOpenReactors={openReactors}
                pickerOpen={pickerOpen}
                addButtonRef={addButtonRef}
              />
              {pickerOpen && (
                <Suspense fallback={null}>
                  <LazyReactionPicker
                    anchorRef={addButtonRef}
                    existing={reactions.map(reaction => reaction.emoji)}
                    mine={reactions.filter(reaction => reaction.me).map(reaction => reaction.emoji)}
                    disableNewDistinct={reactions.length >= 20}
                    onSelect={emoji => { void toggleReaction(emoji); }}
                    onLimitReached={() => showErrorToast("This message has too many different reactions.")}
                    onClose={closePicker}
                  />
                </Suspense>
              )}
                </div>
              </div>
            </>
          ) : (
            <div>
              <p className="w-full min-w-0 whitespace-pre-wrap text-sm text-text/95 [overflow-wrap:anywhere]">{renderContent(item.content, currentUsername, { plainMentions: item.plainMentions, mentionsAll: item.mentionsAll })}</p>
              {item.attachments && item.attachments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.attachments.map((att) => att.kind === "image" ? (
                    <a key={att.id} href={att.displayUrl ?? att.url} target="_blank" rel="noopener noreferrer" aria-label={`View ${att.name}`} className="block h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[16px] border border-border sm:h-[84px] sm:w-[84px]">
                      <img src={att.thumbUrl ?? att.url} alt={att.name} className="h-full w-full object-cover" loading="lazy" />
                    </a>
                  ) : (
                    <a key={att.id} href={att.url} download={att.name} className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-surface px-3 py-2 text-[13px] font-medium text-text hover:bg-surface-hi">
                      <span className="min-w-0 truncate">{att.name}</span>
                      <span className="shrink-0 text-xs text-muted">{att.sizeBytes >= 1024*1024 ? `${(att.sizeBytes/(1024*1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(att.sizeBytes/1024))} KB`}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
          {showReactions && item.kind !== "card" && !item.deleted && (
            <div className="relative mt-1 flex min-h-7 flex-wrap items-center gap-1.5" data-testid="reaction-row">
              {reactions.map(reaction => (
                <button
                  key={reaction.emoji}
                  type="button"
                  aria-pressed={reaction.me}
                  aria-label={`${reaction.emoji} ${reaction.count} ${reaction.count === 1 ? "reaction" : "reactions"}${reaction.me ? ", you reacted" : ""}`}
                  title={`${reaction.me ? "You, " : ""}${Math.max(0, reaction.count - Number(reaction.me))} others reacted with ${reaction.emoji}`}
                  onClick={event => event.altKey ? openReactors(reaction.emoji) : void toggleReaction(reaction.emoji)}
                  onContextMenu={event => { event.preventDefault(); openReactors(reaction.emoji); }}
                  onPointerDown={() => {
                    if (longPress.current) clearTimeout(longPress.current);
                    longPress.current = setTimeout(() => openReactors(reaction.emoji), 500);
                  }}
                  onPointerUp={() => { if (longPress.current) clearTimeout(longPress.current); }}
                  onPointerLeave={() => { if (longPress.current) clearTimeout(longPress.current); }}
                  className={clsx("relative flex h-7 items-center gap-1 rounded-lg border px-2 text-xs transition-colors hover:border-[#3a463f]", reaction.me ? "border-[#38c0ff] bg-[rgba(56,192,255,0.14)] text-[#38c0ff]" : "border-[#222c27] bg-transparent text-[#F5F7F2]", reactionAnim.popEmoji === reaction.emoji && "reaction-anim-pop", reactionAnim.reverseEmoji === reaction.emoji && "reaction-anim-reverse", reactionAnim.lightCount === reaction.emoji && "reaction-anim-count")}
                >
                  {reactionAnim.pulseEmoji === reaction.emoji && !reactionAnim.reducedMotion && (
                    <span className="pointer-events-none absolute inset-0 rounded-lg border border-[#38c0ff] reaction-anim-pulse" aria-hidden="true" />
                  )}
                  {reactionAnim.burst?.emoji === reaction.emoji && !reactionAnim.reducedMotion && (
                    <span className="pointer-events-none absolute left-1/2 top-1/2" aria-hidden="true">
                      {Array.from({ length: 9 }, (_, i) => {
                        const angle = (i / 9) * Math.PI * 2;
                        const distance = 24 + (i % 3) * 6;
                        return (
                          <span
                            key={i}
                            className="absolute left-0 top-0 text-sm"
                            style={{
                              ["--bx" as string]: `${Math.cos(angle) * distance}px`,
                              ["--by" as string]: `${Math.sin(angle) * distance}px`,
                              animation: `reaction-burst-bit 700ms ease-out ${i * 18}ms both`,
                            }}
                          >
                            {reaction.emoji}
                          </span>
                        );
                      })}
                    </span>
                  )}
                  <span className="text-base leading-none">{reaction.emoji}</span>
                  <span>{reaction.count > 999 ? "999+" : reaction.count}</span>
                </button>
              ))}
              <button
                ref={addButtonRef}
                type="button"
                aria-label={canReact ? "Add reaction" : reactionDisabledReason || "You can't react here"}
                title={!canReact ? reactionDisabledReason || "You can't react here" : "Add reaction"}
                disabled={!canReact}
                aria-haspopup="dialog"
                aria-expanded={pickerOpen}
                onClick={() => openReactionPicker(item.id)}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#222c27] bg-transparent text-[#38c0ff] opacity-60 transition-opacity hover:border-[#3a463f] hover:text-[#5ccbff] focus-visible:opacity-100 disabled:cursor-not-allowed disabled:opacity-40 md:group-hover:opacity-100"
              >
                <SmilePlus className="h-4 w-4" aria-hidden="true" />
              </button>
              {pickerOpen && (
                <Suspense fallback={<OverlayPortal><div role="status" className="h-[55vh] w-full animate-pulse rounded-t-[var(--sheet-radius)] bg-bg-2" /></OverlayPortal>}>
                  <LazyReactionPicker
                    anchorRef={addButtonRef}
                    existing={reactions.map(reaction => reaction.emoji)}
                    mine={reactions.filter(reaction => reaction.me).map(reaction => reaction.emoji)}
                    disableNewDistinct={reactions.length >= 20}
                    onSelect={emoji => { void toggleReaction(emoji); }}
                    onLimitReached={() => showErrorToast("This message has too many different reactions.")}
                    onClose={closePicker}
                  />
                </Suspense>
              )}
              {usersEmoji && mobileViewport && (
                <OverlayPortal>
                  <div className="flex min-h-0 flex-1 items-end">
                    <div role="dialog" aria-modal="true" aria-label={`Who reacted with ${usersEmoji}`} className="max-h-[50%] w-full overflow-y-auto rounded-t-[var(--sheet-radius)] border border-[#222c27] bg-[#121a16] p-4 shadow-2xl">
                      {reactorsContent}
                    </div>
                  </div>
                </OverlayPortal>
              )}
              {usersEmoji && !mobileViewport && (
                <div role="dialog" aria-label={`Who reacted with ${usersEmoji}`} className="absolute bottom-8 left-0 z-panels max-h-[50vh] w-72 overflow-y-auto rounded-xl border border-[#222c27] bg-[#121a16] p-4 shadow-2xl">
                  {reactorsContent}
                </div>
              )}
            </div>
          )}
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
            {item.mine && item.status === "sending" && <span>Sending…</span>}
            {item.mine && item.status === "failed" && <><span className="text-red-400">{retryExhausted ? "Couldn't send. Try again later." : (item.error || "Failed")}</span>{onRetry && !retryExhausted && <button type="button" className="text-lime hover:underline disabled:cursor-not-allowed disabled:opacity-50" disabled={retryDisabled} onClick={() => onRetry(item)}>{retryLabel}</button>}{onDelete && <button type="button" className="text-muted hover:underline disabled:cursor-not-allowed disabled:opacity-50" disabled={retryDisabled} onClick={() => onDelete(item)}>Delete</button>}</>}
            {showSeen && item.mine && item.status === "seen" && <span>Seen</span>}
          </div>
        </div>
        {!item.deleted && (
          <div className={clsx("opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-start gap-1 shrink-0 absolute z-10", item.kind === "card" ? "right-1 top-1" : "right-2 top-1")}>
            {onReply && <button className="text-xs text-muted hover:text-text px-2 py-1 rounded border bg-bg" onClick={() => onReply(item)}>Reply</button>}
            {item.mine && onDelete && <button className="text-xs text-muted hover:text-text px-2 py-1 rounded border bg-bg" onClick={() => onDelete(item)}>Delete</button>}
            {!item.mine && onReport && (
              <button type="button" aria-label={`Report message by ${item.authorUsername ?? "member"}`} className="relative text-xs text-muted hover:text-text px-2 py-1 rounded border bg-bg before:absolute before:-inset-1 before:content-['']" onClick={() => onReport(item)}>Report</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

export function DaySeparator({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 my-3 px-2">
      <div className="h-px flex-1 bg-border" />
      <span className="text-[11px] text-muted">{label}</span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

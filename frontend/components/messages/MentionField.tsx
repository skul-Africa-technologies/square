"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { getInitials, type MentionScope, type MentionableMember } from "@square/shared";
import { api } from "@/lib/api";
import clsx from "clsx";
import { Username } from "@/components/ui/Username";
import { Avatar } from "@/components/ui/redesign";
import { Menu } from "@/components/ui/dropdown";

const USERNAME_CHARS = String.raw`[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+(?:-[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+)*`;
const QUERY_CHARS = String.raw`[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F-]*`;

// Text that can hold the caret (single-line input or multi-line box).
type MentionTextControl = HTMLInputElement | HTMLTextAreaElement;

function activeMention(value: string, cursor: number) {
  const before = value.slice(0, cursor);
  const match = new RegExp(`(^|[^\\p{L}\\p{N}._%+-])@(${QUERY_CHARS})$`, "u").exec(before);
  if (!match) return null;
  return { start: cursor - match[2].length - 1, query: match[2].replace(/^#/, "") };
}

function insertedMentionCount(value: string) {
  const safeText = value.replace(/`+[^`]*`+/g, " ");
  const regex = new RegExp(`(^|[^\\p{L}\\p{N}._%+-])@(${USERNAME_CHARS})`, "gu");
  return new Set([...safeText.matchAll(regex)].map(match => match[2].toLowerCase()).filter(name => name !== "all")).size;
}

/**
 * The one shared tagging box. `MentionInput` (one line) and
 * `MentionTextarea` (many lines) are thin wrappers around this, so the
 * picker, the @all entry, the 5-tag limit and keyboard choice work the
 * same in every place. Only two things differ by wrapper: Enter submits
 * a one-line box (it just makes a new line in a multi-line box), and the
 * one-line box drops a whole "@name " token on Backspace.
 */
export function MentionField({
  controlRef,
  multiline = false,
  rows = 4,
  value,
  onChange,
  scope,
  roomId,
  onSubmit,
  submitOnEnter = false,
  deleteMentionOnBackspace = false,
  placeholder,
  disabled,
  className,
  autoFocus,
  canAll,
  ariaLabel = "Message",
  wrapperClassName,
}: {
  controlRef?: React.RefObject<MentionTextControl | null> | ((node: MentionTextControl | null) => void) | React.Ref<MentionTextControl>;
  multiline?: boolean;
  rows?: number;
  value: string;
  onChange: (value: string) => void;
  scope: MentionScope;
  roomId: string;
  onSubmit?: () => void;
  submitOnEnter?: boolean;
  deleteMentionOnBackspace?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  autoFocus?: boolean;
  canAll?: boolean;
  ariaLabel?: string;
  wrapperClassName?: string;
}) {
  const inputRef = useRef<MentionTextControl>(null);
  const setRefs = useCallback((node: MentionTextControl | null) => {
    inputRef.current = node;
    if (typeof controlRef === "function") controlRef(node);
    else if (controlRef && typeof controlRef === "object") (controlRef as React.MutableRefObject<MentionTextControl | null>).current = node;
  }, [controlRef]);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = `mention-options-${useId().replaceAll(":", "")}`;
  const [caret, setCaret] = useState(0);
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<MentionableMember[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const count = useMemo(() => insertedMentionCount(value), [value]);
  const active = open ? activeMention(value, caret) : null;
  const isActive = active !== null;
  const query = active?.query || "";
  const limitReached = count >= 5;

  const loadPage = useCallback(async (nextCursor?: string | null, replace = false) => {
    setLoading(true);
    setLoadError(false);
    try {
      const page = await api.mentionableMembers(scope, roomId, { q: query, cursor: nextCursor || undefined, limit: 8 });
      setMembers(current => replace ? page.items : [...current, ...page.items.filter(member => !current.some(existing => existing.id === member.id))]);
      setCursor(page.nextCursor || null);
      setSelected(0);
      if (replace) {
        setScrollTop(0);
        listRef.current?.scrollTo(0, 0);
      }
    } catch (error) {
      console.error("Could not load mentionable members", error);
      setLoadError(true);
      setMembers([]);
      setCursor(null);
    } finally {
      setLoading(false);
    }
  }, [query, roomId, scope]);
  const visibleStart = Math.max(0, Math.floor(scrollTop / 44) - 2);
  const visibleEnd = Math.min(members.length, Math.ceil((scrollTop + 280) / 44) + 2);

  useEffect(() => {
    const list = listRef.current;
    if (!isActive || !list) return;
    const top = selected * 44;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + 44 > list.scrollTop + list.clientHeight) list.scrollTop = top + 44 - list.clientHeight;
  }, [isActive, selected]);

  useEffect(() => {
    if (!isActive) {
      setMembers([]);
      setCursor(null);
      return;
    }
    void loadPage(null, true);
  }, [isActive, loadPage]);

  function insert(member: MentionableMember) {
    if (member.username.toLowerCase() === "all") { insertAll(); return; }
    if (limitReached) return;
    const position = inputRef.current?.selectionStart ?? caret;
    const current = activeMention(value, position);
    if (!current) return;
    const insertion = `@${member.username.replace(/^#/, "")} `;
    const next = `${value.slice(0, current.start)}${insertion}${value.slice(position)}`;
    const nextCaret = current.start + insertion.length;
    onChange(next);
    setCaret(nextCaret);
    setOpen(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  }

  function insertAll() {
    const position = inputRef.current?.selectionStart ?? caret;
    const current = activeMention(value, position);
    if (!current) return;
    const insertion = "@all ";
    const next = `${value.slice(0, current.start)}${insertion}${value.slice(position)}`;
    const nextCaret = current.start + insertion.length;
    onChange(next);
    setCaret(nextCaret);
    setOpen(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  }
  const showAllEntry = !!canAll && scope === "asset" && "all".startsWith(query.toLowerCase());
  const totalOptions = (showAllEntry ? 1 : 0) + members.length;

  function onKeyDown(event: React.KeyboardEvent<MentionTextControl>) {
    if (event.nativeEvent.isComposing) return;
    if (active && limitReached && (event.key === "Enter" || event.key === "Tab")) {
      event.preventDefault();
      return;
    }
    if (active && showAllEntry && (event.key === "Enter" || event.key === "Tab") && selected === 0) {
      event.preventDefault();
      insertAll();
      return;
    }
    if (active && !limitReached && totalOptions) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelected(index => Math.min(totalOptions - 1, index + 1));
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelected(index => Math.max(0, index - 1));
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        const memberIndex = selected - (showAllEntry ? 1 : 0);
        if (memberIndex >= 0 && members[memberIndex]) insert(members[memberIndex]);
        else if (showAllEntry) insertAll();
        return;
      }
    }
    if (event.key === "Escape" && active) {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (deleteMentionOnBackspace && event.key === "Backspace" && event.currentTarget.selectionStart === event.currentTarget.selectionEnd) {
      const position = event.currentTarget.selectionStart || 0;
      const before = value.slice(0, position);
      const match = new RegExp(`(^|[^\\p{L}\\p{N}])@(${USERNAME_CHARS}) $`, "u").exec(before);
      if (match) {
        event.preventDefault();
        const start = position - match[0].length + match[1].length;
        const next = `${value.slice(0, start)}${value.slice(position)}`;
        onChange(next);
        setCaret(start);
        requestAnimationFrame(() => inputRef.current?.setSelectionRange(start, start));
        return;
      }
    }
    if (submitOnEnter && event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSubmit?.();
    }
  }

  const controlProps = {
    value,
    onChange: (event: React.FormEvent<MentionTextControl>) => {
      const target = event.currentTarget;
      onChange(target.value);
      const position = target.selectionStart ?? target.value.length;
      setCaret(position);
      setOpen(!!activeMention(target.value, position));
    },
    onClick: (event: React.MouseEvent<MentionTextControl>) => {
      const position = event.currentTarget.selectionStart ?? 0;
      setCaret(position);
      setOpen(!!activeMention(value, position));
    },
    onKeyUp: (event: React.KeyboardEvent<MentionTextControl>) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        const position = event.currentTarget.selectionStart ?? 0;
        setCaret(position);
        setOpen(!!activeMention(value, position));
      }
    },
    onKeyDown,
    role: "combobox" as const,
    "aria-expanded": isActive,
    "aria-controls": isActive ? listId : undefined,
    placeholder,
    disabled,
    className,
    "aria-label": ariaLabel,
    "aria-autocomplete": "list" as const,
  };

  return (
    <div className={wrapperClassName ?? "relative min-w-0"}>
      <Menu
        ariaLabel="Mention members"
        surfaceRole="listbox"
        surfaceId={listId}
        open={isActive}
        onOpenChange={(next) => { if (!next) setOpen(false); }}
        trigger={() => null}
        anchorRef={inputRef}
        placement="top"
        focusOnOpen={false}
        surfaceClassName="mb-2 p-1"
      >
        <div
          ref={listRef}
          onScroll={event => {
            const element = event.currentTarget;
            setScrollTop(element.scrollTop);
            if (cursor && !loading && element.scrollTop + element.clientHeight >= element.scrollHeight - 24) void loadPage(cursor);
          }}
          className="max-h-[280px] w-full overflow-y-auto"
        >
          {showAllEntry && (
            <button
              type="button"
              role="option"
              aria-selected={selected === 0}
              onMouseDown={event => event.preventDefault()}
              onPointerDown={event => event.preventDefault()}
              onClick={() => insertAll()}
              className={clsx("flex h-11 w-full items-center gap-2 rounded-lg px-2 text-left", selected === 0 ? "bg-surface-hi" : "hover:bg-surface")}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-soft text-[10px] font-bold text-blue">@</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-blue">@all</span>
                <span className="block truncate text-xs text-muted">Notify everyone in this cluster</span>
              </span>
            </button>
          )}
          <div className="relative" style={{ height: members.length * 44 }}>
            {members.slice(visibleStart, visibleEnd).map((member, offset) => {
              const index = visibleStart + offset;
              return (
                <button
                  key={member.id}
                  type="button"
                  role="option"
                  aria-selected={selected === index + (showAllEntry ? 1 : 0)}
                  onMouseDown={event => event.preventDefault()}
                  onPointerDown={event => event.preventDefault()}
                  onClick={() => insert(member)}
                  className={clsx("absolute left-0 top-0 flex h-11 w-full items-center gap-2 rounded-lg px-2 text-left", selected === index + (showAllEntry ? 1 : 0) ? "bg-surface-hi" : "hover:bg-surface")}
                  style={{ transform: `translateY(${index * 44}px)` }}
                >
                  <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-hi text-[10px] font-semibold text-lime">
                    {member.avatar ? (
                      <Avatar avatar={member.avatar} size={28} imageSize="small" alt={`${member.username} avatar`} shape="circle" className="h-7 w-7" />
                    ) : (
                      getInitials(member.username)
                    )}
                    {member.presence === "online" && <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg-2 bg-lime" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm"><Username username={member.username} rank={member.rank} size={14} /></span>
                  <span className="max-w-[120px] shrink-0 truncate rounded-full bg-surface px-2 py-0.5 text-[10px] text-muted">
                    {member.role === "owner" ? "Owner" : member.role === "admin" ? "Admin" : member.schoolName || "Member"}
                  </span>
                </button>
              );
            })}
          </div>
          {limitReached && <div className="px-3 py-2 text-xs text-muted">You can tag up to 5 people</div>}
          {loading && Array.from({ length: 3 }, (_, index) => <div key={`skeleton-${index}`} className="m-1 h-11 animate-pulse rounded-lg bg-surface" />)}
          {loadError && <div className="px-3 py-3 text-center text-sm text-muted">Could not load members. Try again.</div>}
          {!loading && !loadError && members.length === 0 && <div className="px-3 py-4 text-center text-sm text-muted">No members found</div>}
        </div>
      </Menu>
      {multiline ? (
        <textarea ref={setRefs} rows={rows} {...controlProps} />
      ) : (
        <input ref={setRefs} autoFocus={autoFocus} {...controlProps} />
      )}
    </div>
  );
}

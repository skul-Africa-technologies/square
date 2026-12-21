"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { appConfig } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DaySeparator, MessageRow, canGroup, dayLabel, type MessageItem } from "@/components/messages/MessageRow";
import { SendButton } from "@/components/messages/SendButton";
import { applyReactionCount, config, DM_FIRST_PAGE, DM_MAX_PAGE, DM_OLDER_PAGE, normalizeReactionEmoji, setMyReactionSummary, type DirectMessage, type DmMessagesPage, type ReactionStreamEvent, type ReplyPreview } from "@square/shared";
import { RobotAvatar } from "@/components/ui/redesign";
import { QueryError } from "@/components/ui/query-error";
import { BackButton } from "@/components/ui/back-button";
import { RoomHeader } from "@/components/shell/RoomHeader";
import { LocalErrorBoundary } from "@/components/ui/error-boundary";
import { ClientApiError } from "@/lib/api/errors";
import { Username } from "@/components/ui/Username";
import { usePresence } from "@/lib/usePresence";

const emptyMessagePage = (): DmMessagesPage => ({ items: [], nextCursor: null, hasMore: false });
const sendWait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function ThreadView({ conversationId }: { conversationId: string }) {
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const { data: currentUser } = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const { data: conv } = useQuery({ queryKey: ["conversation", conversationId], queryFn: () => api.getConversation(conversationId) }); // PROPOSED
  const presence = usePresence([conv?.participant.id]);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () => api.listMessages(conversationId, { limit: DM_FIRST_PAGE }),
    });
  const draftKey = `square:dm-draft:${conversationId}`;
  const [text, setText] = useState(() => {
    try {
      return window.sessionStorage.getItem(draftKey) ?? "";
    } catch {
      return "";
    }
  });
  const textRef = useRef(text);
  const [sendToken, setSendToken] = useState(0);
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [floatingUiOpen, setFloatingUiOpen] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const [retryClock, setRetryClock] = useState(Date.now());
  const [streamStatus, setStreamStatus] = useState<"connected" | "reconnecting" | "fallback">("connected");
  const listRef = useRef<HTMLDivElement | null>(null);
  const scrollAnchorRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
  const nearBottomRef = useRef(true);
  const initialScrollRef = useRef(false);
  const previousLastIdRef = useRef<string | null>(null);
  const olderRequestRef = useRef(false);
  const manualRetriesRef = useRef(new Map<string, number>());
  const lastRetryAtRef = useRef(new Map<string, number>());
  const retryDeadlinesRef = useRef(new Map<string, number>());
  const exhaustedRetriesRef = useRef(new Set<string>());
  const sendTimesRef = useRef<number[]>([]);
  const participantPresence = presence.data
    ? presence.data[conv?.participant.id ?? ""]
    : conv?.presence;

  useEffect(() => {
    const prefill = searchParams.get("prefill");
    if (prefill) setText(prefill);
  }, [conversationId, searchParams]);

  // Keep an unsent draft when the user moves to another page.
  useEffect(() => {
    try {
      if (text) window.sessionStorage.setItem(draftKey, text);
      else window.sessionStorage.removeItem(draftKey);
    } catch {
      /* Storage can be blocked. */
    }
  }, [draftKey, text]);

  useEffect(() => { void api.markRead(conversationId).then(() => { qc.invalidateQueries({ queryKey: ["conversations"] }); qc.invalidateQueries({ queryKey: ["unread"] }); }).catch(() => {}); }, [conversationId, qc, data?.items?.length]); // PROPOSED

  useEffect(() => {
    const timer = window.setInterval(() => setRetryClock(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => api.subscribeReactionEvents("dm", conversationId, (event: ReactionStreamEvent) => {
    if (event.type === "reaction.resync") {
      const byMessage = new Map(event.messages.map(message => [message.messageId, message.reactions]));
      qc.setQueryData<DmMessagesPage>(["messages", conversationId], old => ({
        ...(old ?? emptyMessagePage()),
        items: (old?.items || []).map(message => ({
          ...message,
          reactions: byMessage.get(message.id) || [],
        })),
      }));
      return;
    }
    if (event.userId === (currentUser?.id || "u1")) return;
    qc.setQueryData<DmMessagesPage>(["messages", conversationId], old => ({
      ...(old ?? emptyMessagePage()),
      items: (old?.items || []).map(message => message.id === event.messageId
        ? { ...message, reactions: applyReactionCount(message.reactions || [], event.emoji, event.count) }
        : message),
    }));
  }), [conversationId, currentUser?.id, qc]);

  useEffect(() => {
    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let pollDelay = 5000;
    let streamFailures = 0;
    const maxStreamFailures = 3;
    const schedulePoll = (delay = pollDelay) => {
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(() => { void poll(); }, delay);
    };
    const poll = async () => {
      if (stopped) return;
      if (document.visibilityState === "hidden") {
        pollDelay = Math.min(pollDelay * 2, 30_000);
        schedulePoll();
        return;
      }
      const cur = qc.getQueryData<DmMessagesPage>(["messages", conversationId]);
      const last = cur?.items.slice().reverse().find(message => !message.id.startsWith("tmp_"));
      if (!last) {
        schedulePoll();
        return;
      }
      let after = last.id;
      try {
        let res = await api.listMessages(conversationId, { after, limit: DM_MAX_PAGE });
        while (res.items.length) {
          qc.setQueryData<DmMessagesPage>(["messages", conversationId], (old) => {
            const previous = old ?? emptyMessagePage();
            const seen = new Set(previous.items.map(message => message.id));
            const seenClient = new Set(previous.items.map(message => message.clientMsgId).filter(Boolean));
            const incoming = res.items.filter(message => !seen.has(message.id) && !(message.clientMsgId && seenClient.has(message.clientMsgId)));
            const items = [...previous.items, ...incoming];
            return { ...previous, items };
          });
          after = res.nextCursor ?? res.items[res.items.length - 1].id;
          if (!res.hasMore) break;
          res = await api.listMessages(conversationId, { after, limit: DM_MAX_PAGE });
        }
        if (after !== last.id) {
          qc.invalidateQueries({ queryKey: ["conversations"] });
          qc.invalidateQueries({ queryKey: ["unread"] });
        }
        pollDelay = 5000;
      } catch {
        pollDelay = Math.min(pollDelay * 2, 30_000);
      }
      schedulePoll();
    };
    const connect = () => {
      if (stopped || streamFailures >= maxStreamFailures) {
        setStreamStatus("fallback");
        return;
      }
      try {
        es = new EventSource("/api/me/stream", { withCredentials: true } as EventSourceInit);
        es.onopen = () => {
          const wasReconnecting = streamFailures > 0;
          streamFailures = 0;
          setStreamStatus("connected");
          if (wasReconnecting) {
            void qc.invalidateQueries({ queryKey: ["conversations"] });
            void qc.invalidateQueries({ queryKey: ["unread"] });
            void qc.invalidateQueries({ queryKey: ["messages", conversationId] });
          }
        };
        es.onmessage = () => { void poll(); };
        es.onerror = () => {
          es?.close();
          es = null;
          streamFailures += 1;
          if (streamFailures >= maxStreamFailures) {
            setStreamStatus("fallback");
            pollDelay = 30_000;
            schedulePoll(pollDelay);
            return;
          }
          setStreamStatus("reconnecting");
          reconnectTimer = setTimeout(connect, Math.min(1000 * 2 ** (streamFailures - 1), 30_000));
        };
      } catch {
        streamFailures += 1;
        if (streamFailures >= maxStreamFailures) {
          setStreamStatus("fallback");
          pollDelay = 30_000;
          schedulePoll(pollDelay);
        } else {
          setStreamStatus("reconnecting");
          reconnectTimer = setTimeout(connect, Math.min(1000 * 2 ** (streamFailures - 1), 30_000));
        }
      }
    };
    if (typeof EventSource !== "undefined" && !appConfig.useMock) {
      connect();
    }
    schedulePoll();
    const onVis = () => {
      if (document.visibilityState === "visible") {
        pollDelay = 5000;
        schedulePoll();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    const onOnline = () => {
      streamFailures = 0;
      if (!es) connect();
      schedulePoll();
    };
    window.addEventListener("online", onOnline);
    return () => {
      stopped = true;
      es?.close();
      if (pollTimer) clearTimeout(pollTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
    };
  }, [conversationId, qc]);

  const lastMessageId = data?.items.length ? data.items[data.items.length - 1].id : null;
  useLayoutEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const anchor = scrollAnchorRef.current;
    if (anchor) {
      element.scrollTop = anchor.scrollTop + element.scrollHeight - anchor.scrollHeight;
      scrollAnchorRef.current = null;
    } else if (!initialScrollRef.current && data) {
      element.scrollTop = element.scrollHeight;
      initialScrollRef.current = true;
    } else if (lastMessageId !== previousLastIdRef.current && nearBottomRef.current) {
      element.scrollTop = element.scrollHeight;
    }
    previousLastIdRef.current = lastMessageId;
  }, [data?.items.length, lastMessageId]);

  async function loadOlderMessages() {
    const cursor = data?.nextCursor;
    const element = listRef.current;
    if (!cursor || !element || olderRequestRef.current) return;
    const currentItems = data?.items ?? [];
    olderRequestRef.current = true;
    scrollAnchorRef.current = { scrollHeight: element.scrollHeight, scrollTop: element.scrollTop };
    setOlderLoading(true);
    setOlderError(false);
    try {
      const page = await api.listMessages(conversationId, { before: cursor, limit: DM_OLDER_PAGE });
      const currentIds = new Set(
        (qc.getQueryData<DmMessagesPage>(["messages", conversationId])?.items ?? currentItems)
          .map(message => message.id)
      );
      if (!page.items.some(message => !currentIds.has(message.id))) {
        scrollAnchorRef.current = null;
      }
      qc.setQueryData<DmMessagesPage>(["messages", conversationId], old => {
        const previous = old ?? emptyMessagePage();
        const seen = new Set(previous.items.map(message => message.id));
        return {
          ...previous,
          items: [...page.items.filter(message => !seen.has(message.id)), ...previous.items],
          nextCursor: page.nextCursor,
          hasMore: page.hasMore,
        };
      });
    } catch {
      scrollAnchorRef.current = null;
      setOlderError(true);
    } finally {
      olderRequestRef.current = false;
      setOlderLoading(false);
    }
  }

  const send = useMutation({
    mutationFn: async (payload: {
      value: string;
      clientMsgId: string;
      optimisticId: string;
      reply?: MessageItem | null;
    }) => {
      const request = () => {
        const now = Date.now();
        sendTimesRef.current = sendTimesRef.current.filter(timestamp => now - timestamp < 60_000);
        if (sendTimesRef.current.length >= 30) {
          const waitSeconds = Math.ceil((60_000 - (now - sendTimesRef.current[0])) / 1000);
          throw new ClientApiError({ code: "dm_rate_limited", message: "Too many messages. Try again later." }, 429, waitSeconds);
        }
        sendTimesRef.current.push(now);
        return api.sendMessage(conversationId, payload.value, {
          clientMsgId: payload.clientMsgId,
          replyToId: payload.reply?.id,
          replyPreview: payload.reply ? {
            id: payload.reply.id,
            authorUsername: payload.reply.authorUsername || payload.reply.authorId,
            rank: payload.reply.rank ?? "nobis",
            snippet: payload.reply.deleted ? "" : (payload.reply.content ?? "").slice(0, 80),
            deleted: payload.reply.deleted,
          } as ReplyPreview : undefined,
        });
      };
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await request();
        } catch (error) {
          const retryable = error instanceof ClientApiError
            ? error.status === undefined || error.status >= 500
            : true;
          if (!retryable || attempt >= 2) throw error;
          await sendWait(attempt === 0 ? 1000 : 3000);
        }
      }
    },
    onMutate: async (payload) => {
      await qc.cancelQueries({ queryKey: ["messages", conversationId] });
      const prev = qc.getQueryData<DmMessagesPage>(["messages", conversationId]);
      const existing = prev?.items.some(message => message.id === payload.optimisticId);
      const optimistic: DirectMessage = {
        id: payload.optimisticId,
        conversationId,
        senderId: currentUser?.id ?? "u1",
        authorUsername: currentUser?.username ?? "amaka-eze",
        rank: currentUser?.rank ?? "nobis",
        authorAvatar: currentUser?.avatar,
        sender: {
          id: currentUser?.id ?? "u1",
          username: currentUser?.username ?? "amaka-eze",
          rank: currentUser?.rank ?? "nobis",
          avatar: currentUser?.avatar,
        },
        clientMsgId: payload.clientMsgId,
        text: payload.value,
        createdAt: new Date().toISOString(),
        status: "sending",
        replyToId: payload.reply?.id,
        replyPreview: payload.reply ? {
          id: payload.reply.id,
          authorUsername: payload.reply.authorUsername || payload.reply.authorId,
          rank: payload.reply.rank ?? "nobis",
          snippet: payload.reply.deleted ? "" : (payload.reply.content ?? "").slice(0, 80),
          deleted: payload.reply.deleted,
        } : undefined,
      };
      qc.setQueryData<DmMessagesPage>(["messages", conversationId], {
        ...(prev ?? emptyMessagePage()),
        items: existing
          ? (prev?.items ?? []).map(message => message.id === payload.optimisticId ? { ...message, status: "sending" } : message)
          : [...(prev?.items || []), optimistic],
      });
      if (!existing) { setText(""); setReplyTo(null); }
      return { prev, optimisticId: payload.optimisticId };
    },
    onError: (error, payload, ctx) => {
      if (!ctx) return;
      qc.setQueryData<DmMessagesPage>(["messages", conversationId], (old) => ({
        ...(old ?? emptyMessagePage()),
        items: (old?.items || []).map(m => m.id === ctx.optimisticId
          ? { ...m, clientMsgId: payload.clientMsgId, status: "failed", error: error instanceof ClientApiError ? error.message : (error instanceof Error ? error.message : "Couldn't send message.") }
          : m),
      }));
      if (error instanceof ClientApiError && error.status === 429 && error.retryAfterSeconds) {
        retryDeadlinesRef.current.set(payload.optimisticId, Date.now() + error.retryAfterSeconds * 1000);
        setRetryClock(Date.now());
      }
    },
    onSuccess: (message, payload) => {
      qc.setQueryData<DmMessagesPage>(["messages", conversationId], old => {
        const previous = old ?? emptyMessagePage();
        const index = previous.items.findIndex(item =>
          item.id === payload.optimisticId || item.clientMsgId === payload.clientMsgId || item.id === message.id
        );
        const items = previous.items.filter(item =>
          item.id !== payload.optimisticId && item.clientMsgId !== payload.clientMsgId && item.id !== message.id
        );
        items.splice(index < 0 ? items.length : Math.min(index, items.length), 0, message);
        return { ...previous, items };
      });
      retryDeadlinesRef.current.delete(payload.optimisticId);
      exhaustedRetriesRef.current.delete(payload.optimisticId);
      qc.invalidateQueries({ queryKey: ["conversations"] });
      qc.invalidateQueries({ queryKey: ["mentions", "dm", conversationId] });
    },
  });

  function startNewMessage() {
    const value = textRef.current;
    if (!value.trim()) return;
    const reply = replyTo;
    const clientMsgId = crypto.randomUUID();
    const optimisticId = `tmp_${clientMsgId}`;
    textRef.current = "";
    setText("");
    setReplyTo(null);
    try { window.sessionStorage.removeItem(draftKey); } catch {}
    setSendToken((t) => t + 1);
    requestAnimationFrame(() => {
      const el = listRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    });
    requestAnimationFrame(() => {
      const input = document.querySelector('input[aria-label="Message"]') as HTMLElement | null;
      input?.focus();
    });
    send.mutate({ value: value.trim(), clientMsgId, optimisticId, reply });
  }

  function retryMessage(item: MessageItem) {
    if (item.status !== "failed" || !item.mine) return;
    const retries = manualRetriesRef.current.get(item.id) ?? 0;
    if (retries >= 5) {
      exhaustedRetriesRef.current.add(item.id);
      setRetryClock(Date.now());
      return;
    }
    const now = Date.now();
    const lastRetry = lastRetryAtRef.current.get(item.id) ?? 0;
    if (now - lastRetry < 2000) {
      retryDeadlinesRef.current.set(item.id, lastRetry + 2000);
      setRetryClock(now);
      return;
    }
    sendTimesRef.current = sendTimesRef.current.filter(timestamp => now - timestamp < 60_000);
    if (sendTimesRef.current.length >= 30) {
      retryDeadlinesRef.current.set(item.id, sendTimesRef.current[0] + 60_000);
      setRetryClock(now);
      return;
    }
    const clientMsgId = item.clientMsgId || item.id.replace(/^tmp_/, "");
    if (item.id.startsWith("tmp_") && !clientMsgId) return;
    manualRetriesRef.current.set(item.id, retries + 1);
    lastRetryAtRef.current.set(item.id, now);
    retryDeadlinesRef.current.set(item.id, now + 2000);
    setRetryClock(now);
    send.mutate({
      value: item.content ?? "",
      clientMsgId,
      optimisticId: item.id,
      reply: replyTo,
    });
  }

  const del = useMutation({
    mutationFn: (id: string) => api.deleteMessage(conversationId, id), // PROPOSED
    onSuccess: (_result, id) => qc.setQueryData<DmMessagesPage>(["messages", conversationId], old => ({
      ...(old ?? emptyMessagePage()),
      items: (old?.items || []).filter(message => message.id !== id),
    })),
  });

  async function react(messageId: string, selectedEmoji: string, clientId: string) {
    const key = ["messages", conversationId] as const;
    await qc.cancelQueries({ queryKey: key });
    const previous = qc.getQueryData<DmMessagesPage>(key);
    const message = previous?.items.find(item => item.id === messageId);
    const normalizedEmoji = normalizeReactionEmoji(selectedEmoji);
    if (!normalizedEmoji.trim()) throw new Error("Reaction emoji cannot be empty");
    const mine = message?.reactions?.find(reaction => reaction.me);
    const emoji = mine && normalizeReactionEmoji(mine.emoji) === normalizedEmoji ? null : normalizedEmoji;
    let nextReactions: NonNullable<DirectMessage["reactions"]>;
    try {
      nextReactions = setMyReactionSummary(message?.reactions || [], emoji, currentUser?.id || "u1");
    } catch {
      throw new ClientApiError({ code: "REACTION_LIMIT_REACHED", message: "Reaction limit reached" });
    }
    qc.setQueryData<DmMessagesPage>(key, old => ({
      ...(old ?? emptyMessagePage()),
      items: (old?.items || []).map(message => {
        if (message.id !== messageId) return message;
        return { ...message, reactions: nextReactions };
      }),
    }));
    try {
      const result = emoji === null
        ? await api.removeMyReaction("dm", conversationId, messageId, clientId)
        : await api.setMyReaction("dm", conversationId, messageId, emoji, clientId);
      qc.setQueryData<DmMessagesPage>(key, old => ({
        ...(old ?? emptyMessagePage()),
        items: (old?.items || []).map(message => message.id === messageId ? { ...message, reactions: result.reactions } : message),
      }));
    } catch (error) {
      if (previous) qc.setQueryData(key, previous);
      void qc.invalidateQueries({ queryKey: key });
      throw error;
    }
  }

  const blocked = conv?.blocked;
  const peer = conv?.participant.username || "user";
  const items = (data?.items || []).map((m): MessageItem => ({
    id: m.id,
    authorId: m.sender?.id ?? m.senderId,
    authorUsername: m.sender?.username ?? m.authorUsername ?? (m.senderId === currentUser?.id ? currentUser.username : peer),
    rank: m.sender?.rank ?? m.rank ?? (m.senderId === currentUser?.id ? currentUser.rank : conv?.participant.rank) ?? "nobis",
    authorAvatar: m.sender?.avatar ?? m.authorAvatar,
    content: m.text ?? "",
    createdAt: m.createdAt,
    status: m.status,
    deleted: m.deleted,
    replyToId: m.replyToId,
    replyPreview: m.replyPreview,
    reactions: m.reactions || [],
    plainMentions: true,
    mine: (m.sender?.id ?? m.senderId) === (currentUser?.id ?? "u1"),
    clientMsgId: m.clientMsgId,
  }));
  const lastMine = [...items].reverse().find(m => m.mine && !m.deleted);
  const grouped = config.GROUP_CONSECUTIVE_MESSAGES;

  function jumpTo(id: string) {
    const el = document.getElementById(`msg-${id}`);
    if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); setFlashId(id); setTimeout(() => setFlashId(x => x === id ? null : x), 1500); }
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="md:hidden">
        <RoomHeader
          avatar={conv?.participant ? <RobotAvatar id={conv.participant.id} avatar={conv.participant.avatar} size={32} online={participantPresence == null ? undefined : participantPresence === "online"} /> : null}
          title={<Username username={peer} rank={conv?.participant.rank} size={14} />}
          subtitle={<Link href={`/u/${peer}`} prefetch={false} className="hover:text-text">Online · View profile</Link>}
        />
      </div>
      <header className="hidden border-b px-4 py-3 md:flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="hidden lg:block">
            <BackButton fallback="/messages" />
          </span>
          {conv?.participant && <RobotAvatar id={conv.participant.id} avatar={conv.participant.avatar} size={40} online={participantPresence == null ? undefined : participantPresence === "online"} />}
          <div className="min-w-0">
            <div className="font-heading font-semibold"><Username username={peer} rank={conv?.participant.rank} size={14} /></div>
            <Link href={`/u/${peer}`} prefetch={false} className="text-xs text-muted hover:text-text">Online · View profile</Link>
          </div>
        </div>
      </header>
      <div ref={listRef} onScroll={event => {
        const element = event.currentTarget;
        const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
        nearBottomRef.current = distanceFromBottom <= 120;
        setShowJumpLatest(distanceFromBottom > 160);
      }} data-testid="dm-message-list" className="relative min-h-0 flex-1 overflow-auto p-3 [overflow-anchor:none]">
        {streamStatus !== "connected" && (
          <p role="status" className="px-2 py-1 text-center text-xs text-muted">
            {streamStatus === "reconnecting" ? "Reconnecting…" : "Live updates unavailable. Checking periodically."}
          </p>
        )}
        {isLoading && <Skeleton className="h-24" />}
        {isError && !data && <QueryError message="Could not load messages." onRetry={() => refetch()} />}
        {!isLoading && !isError && items.length === 0 && <p className="text-sm text-muted px-2">No messages yet.</p>}
        {data?.nextCursor && (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={olderLoading}
              onClick={() => { void loadOlderMessages(); }}
              aria-label={olderError ? "Retry loading older messages" : "See older messages"}
              className={olderError ? "text-red-400" : ""}
            >
              {olderLoading && <span aria-hidden="true" className="mr-2 h-3 w-3 animate-spin rounded-full border border-current border-t-transparent" />}
              {olderError ? "Could not load older messages. Retry" : olderLoading ? "Loading older messages..." : "See older messages"}
            </Button>
          </div>
        )}
        {items.map((m, i) => {
          const prev = i > 0 ? items[i - 1] : null;
          const showDay = !prev || dayLabel(prev.createdAt) !== dayLabel(m.createdAt);
          const isGrouped = grouped && prev && !showDay && canGroup(prev, m);
          return (
            <div key={m.id}>
              {showDay && <DaySeparator label={dayLabel(m.createdAt)} />}
              <LocalErrorBoundary
                fallback={<p className="px-2 py-1 text-sm italic text-muted">Message deleted</p>}
              >
              <MessageRow
                item={m}
                currentUserId={currentUser?.id || "u1"}
                grouped={!!isGrouped}
                flash={flashId === m.id}
                showSeen={lastMine?.id === m.id}
                onReply={!blocked ? setReplyTo : undefined}
                onDelete={m.mine ? (it) => del.mutate(it.id) : undefined}
                onRetry={m.status === "failed" ? retryMessage : undefined}
                retryDisabled={send.isPending || (retryDeadlinesRef.current.get(m.id) ?? 0) > retryClock}
                retryLabel={(retryDeadlinesRef.current.get(m.id) ?? 0) > retryClock
                  ? `Retry in ${Math.ceil(((retryDeadlinesRef.current.get(m.id) ?? 0) - retryClock) / 1000)}s`
                  : "Retry"}
                retryExhausted={exhaustedRetriesRef.current.has(m.id) || (manualRetriesRef.current.get(m.id) ?? 0) >= 5}
                onJumpToReply={jumpTo}
                showReactions
                canReact={!blocked}
                reactionDisabledReason={blocked ? "You can't message this user" : undefined}
                onFloatingUiChange={setFloatingUiOpen}
                onReaction={(emoji, clientId) => react(m.id, emoji, clientId)}
                onReactionUsers={(emoji, cursor) => api.listReactionUsers("dm", conversationId, m.id, emoji, cursor)}
              />
              </LocalErrorBoundary>
            </div>
          );
        })}
        {!floatingUiOpen && showJumpLatest && (
          <button type="button" data-testid="jump-to-latest" onClick={() => { const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches; listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" }); setShowJumpLatest(false); }} className={`absolute right-3 z-panels flex items-center gap-2 rounded-full bg-blue-strong px-4 py-2 text-sm font-semibold text-bg shadow-lg hover:bg-blue-deep bottom-3`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M19 12l-7 7-7-7" /></svg>
            Jump to latest
          </button>
        )}
      </div>
      <div className="shrink-0 border-t bg-bg-2">
        {replyTo && !blocked && (
          <div className="px-3 pt-2 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="text-muted">Replying to </span>
              <span className="font-medium">{replyTo.authorUsername ? `#${replyTo.authorUsername}` : "message"}</span>
              <span className="text-muted"> — {replyTo.deleted ? "Original message deleted" : (replyTo.content ?? "").slice(0, 60)}</span>
            </div>
            <button className="text-muted hover:text-text" onClick={() => setReplyTo(null)}>Cancel</button>
          </div>
        )}
        <div className="p-3">
          {blocked ? (
            <div className="rounded-lg border bg-surface p-3 text-sm text-muted">You can&apos;t message this user</div>
          ) : (
            <div className="flex gap-2">
              <input value={text} onChange={event => { setText(event.target.value); textRef.current = event.target.value; }} placeholder="Message" aria-label="Message" autoFocus={searchParams.get("focus") === "1"} className="w-full rounded-lg border bg-bg px-3 py-2 text-sm outline-none focus:border-blue-strong" onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); startNewMessage(); } }} />
              <SendButton hasText={!!text.trim()} trigger={sendToken} onSend={() => startNewMessage()} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

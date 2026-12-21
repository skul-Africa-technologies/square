"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { copy } from "@/lib/copy";
import { toDisplayUsername, getInitials } from "@square/shared";
import { relativeTime, useNow } from "@/lib/time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PresenceDot } from "@/components/shell/PresenceDot";
import { MemberList } from "@/features/assets/MemberList";
import { DaySeparator, MessageRow, canGroup, dayLabel, type MessageItem } from "@/components/messages/MessageRow";
import { SendButton } from "@/components/messages/SendButton";
import { MentionInput } from "@/components/messages/MentionInput";
import { CreateCardScreen } from "@/components/messages/CreateCardScreen";
import { Plus, Sparkles, ImagePlus, FilePlus2, X } from "lucide-react";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { Menu } from "@/components/ui/dropdown";
import { useMentionJump } from "@/components/messages/useMentionJump";
import { applyReactionCount, config, normalizeReactionEmoji, setMyReactionSummary, type Asset, type AssetItem, type AssetKind, type CardAttachment, type Community, type Post, type Project, type Campaign, type ReactionStreamEvent, type ReplyPreview } from "@square/shared";
import { setCommunityMembership } from "@/lib/community-membership";
import { useCommunityMembership } from "@/lib/useCommunityMembership";
import { useClusterAccess } from "@/lib/cluster-access";
import { Skeleton } from "@/components/ui/skeleton";
import { ClusterIcon } from "@/components/ui/redesign";
import { AssetKindIcon } from "@/features/assets/AssetKindIcon";
import { RoomHeader } from "@/components/shell/RoomHeader";
import { CommunitySettingsModal } from "@/components/communities/CommunitySettingsModal";
import { ReportDialog, RestrictedComposerBar, RulesList } from "@/features/moderation/ClusterModeration";
import { QueryError } from "@/components/ui/query-error";
import { Empty } from "@/components/ui/empty";
import clsx from "clsx";
import { ClientApiError } from "@/lib/api/errors";
import { friendlyErrorMessage, showErrorToast } from "@/lib/errors";
import { Wrench } from "lucide-react";

const KIND_ICON: Record<AssetKind, string> = {
  chat: "💬",
  feed: "📣",
  rules: "📜",
  events: "📅",
  board: "🗂",
  list: "📋",
  campaigns: "🎯",
};

export function CommunityAssetView({ community, asset }: { community: string; asset: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const now = useNow();
  const [membersOpen, setMembersOpen] = useState(false);
  const [communitySettingsOpen, setCommunitySettingsOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ kind: "message" | "user"; targetId: string; label: string } | null>(null);
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  useEffect(() => {
    if (!replyTo) return;
    const handler = (event: KeyboardEvent) => { if (event.key === "Escape") setReplyTo(null); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [replyTo]);
  function buildReplyPreview() {
    if (!replyTo) return undefined;
    let snippet = "";
    if (!replyTo.deleted) {
      if (replyTo.kind === "card") {
        snippet = (replyTo.card?.title ?? "").slice(0, 80);
      } else {
        const content = (replyTo.content ?? "").trim();
        if (content) snippet = content.slice(0, 80);
        else if (replyTo.attachments?.some((a) => a.kind === "image")) snippet = "Photo";
        else if (replyTo.attachments?.length) snippet = "File";
        else snippet = "Message";
      }
    }
    return {
      id: replyTo.id,
      kind: replyTo.kind,
      authorUsername: replyTo.authorUsername || "unknown",
      rank: replyTo.rank ?? "nobis",
      authorAvatar: replyTo.authorAvatar,
      icon: replyTo.card?.icon ?? null,
      snippet,
      deleted: replyTo.deleted,
    };
  }
  const [flashId, setFlashId] = useState<string | null>(null);
  const [messageText, setMessageText] = useState("");
  const messageTextRef = useRef("");
  const [sendToken, setSendToken] = useState(0);
  const [cardOpen, setCardOpen] = useState(false);
  const [allNotice, setAllNotice] = useState<string | null>(null);
  const [confirmAllText, setConfirmAllText] = useState<string | null>(null);
  const [pickKind, setPickKind] = useState<"image" | "file" | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);
  const plusButtonRef = useRef<HTMLButtonElement>(null);
  const [optimisticCards, setOptimisticCards] = useState<MessageItem[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<MessageItem[]>([]);
  const [composerAttachments, setComposerAttachments] = useState<CardAttachment[]>([]);
  const [composerUploading, setComposerUploading] = useState(false);
  const [showUnreadBanner, setShowUnreadBanner] = useState(false);
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [floatingUiOpen, setFloatingUiOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const { data: currentUser } = useQuery({ queryKey: ["me"], queryFn: () => api.me() });
  const {
    data: communityDetail,
    isLoading: commLoading,
    isFetching: commFetching,
    isError: commError,
    error: communityError,
    refetch: refetchCommunity,
  } = useQuery({
    queryKey: ["community", community],
    queryFn: () => api.getCommunity(community),
    });
  const membership = useCommunityMembership({
    slug: community,
    id: communityDetail?.community?.id,
    detail: communityDetail,
    detailRefreshing: commFetching && !!communityDetail,
  });
  const currentAsset = communityDetail?.assets?.find(a => a.slug === asset);
  const restrictionQuery = useQuery({
    queryKey: ["cluster-restriction", community],
    queryFn: () => api.getMyClusterRestriction(community),
    enabled: !commLoading && !!communityDetail?.community?.role,
    staleTime: 30_000,
  });
  const activeRestriction = restrictionQuery.data?.restriction ?? null;
  const clusterAccess = useClusterAccess();
  const isPreview = clusterAccess === "preview";
  const myRole = communityDetail?.community?.role ?? (membership.status === "member" ? membership.role : null);
  const canManageCommunity = myRole === "owner" || myRole === "admin";
  const requireAssetId = () => {
    if (!currentAsset) throw new Error("Asset is no longer available");
    return currentAsset.id;
  };
  const canPost = currentAsset ? currentAsset.permissions.canPost.includes(myRole || "member") : false;
  const canRead = currentAsset ? currentAsset.permissions.canRead.includes(myRole || "member") : false;
  const cardPermsQuery = useQuery({
    queryKey: ["card-permissions", community, asset],
    queryFn: () => api.cardPermissions(requireAssetId()),
    enabled: !commLoading && !!currentAsset && !!myRole && !activeRestriction,
  });
  const cardPermissions = cardPermsQuery.data;
  const canCreateCard = Boolean(cardPermissions?.canCreateCard && !activeRestriction);
  const canUseAll = Boolean(cardPermissions?.canUseAll);

  const {
    data: posts,
    isLoading: postsLoading,
    isError: postsError,
    refetch: refetchPosts,
  } = useQuery({
    queryKey: ["posts", community, asset],
    queryFn: () => api.listPosts(requireAssetId()),
    enabled: !commLoading && !!currentAsset,
  });
  const mentionJump = useMentionJump("asset", currentAsset?.id || "", listRef, posts?.items?.length || 0, !!currentAsset);
  const { data: eventsData, isLoading: eventsLoading, isError: eventsError, refetch: refetchEvents } = useQuery({
    queryKey: ["events", community, asset],
    queryFn: () => api.listEvents(requireAssetId()),
    enabled: !commLoading && !!currentAsset && currentAsset?.kind === "events",
  });

  const {
    data: items,
    isLoading: itemsLoading,
    isError: itemsError,
    refetch: refetchItems,
  } = useQuery({
    queryKey: ["items", community, asset],
    queryFn: () => api.listItems(requireAssetId()),
    enabled: !commLoading && !!currentAsset,
  });

  const {
    data: projectsData,
    isLoading: projectsLoading,
    isError: projectsError,
    refetch: refetchProjects,
  } = useQuery({
    queryKey: ["projects", community, asset],
    queryFn: () => api.listProjects(requireAssetId()),
    enabled: !commLoading && !!currentAsset,
  });

  const { data: campaignsData } = useQuery({
    queryKey: ["campaigns", community, asset],
    queryFn: () => api.listCampaigns(requireAssetId()),
    enabled: !commLoading && !!currentAsset,
  });

  useEffect(() => {
    if (currentAsset?.unreadCount && currentAsset.unreadCount > 0) {
      setShowUnreadBanner(true);
    }
    if (currentAsset?.unreadCount && currentAsset.unreadCount > 0) {
      markRead.mutate();
    }
  }, [currentAsset]);

  useEffect(() => {
    if (currentAsset?.kind !== "chat") return;
    return api.subscribeReactionEvents("asset", currentAsset.id, (event: ReactionStreamEvent) => {
      if (event.type === "reaction.resync") {
        const byMessage = new Map(event.messages.map(message => [message.messageId, message.reactions]));
        qc.setQueryData<{ items: Post[]; nextCursor?: string | null }>(["posts", community, asset], old => ({
          ...old,
          items: (old?.items || []).map(post => ({
            ...post,
            reactions: byMessage.get(post.id) || [],
          })),
        }));
        return;
      }
      if (event.userId === (currentUser?.id || "u1")) return;
      qc.setQueryData<{ items: Post[]; nextCursor?: string | null }>(["posts", community, asset], old => ({
        ...old,
        items: (old?.items || []).map(post => post.id === event.messageId
          ? { ...post, reactions: applyReactionCount(post.reactions || [], event.emoji, event.count) }
          : post),
      }));
    });
  }, [asset, community, currentAsset, currentUser?.id, qc]);

  useEffect(() => {
    if (currentAsset) {
      try {
        const stored = localStorage.getItem("square:lastAsset");
        const map = stored ? JSON.parse(stored) : {};
        map[community] = asset;
        localStorage.setItem("square:lastAsset", JSON.stringify(map));
      } catch {}
    }
  }, [community, asset]);

  const sendPost = useMutation({
    mutationFn: (vars: { content: string; mediaIds?: string[]; clientMsgId?: string; optimisticId?: string; attachments?: CardAttachment[]; replyToId?: string; replyPreview?: ReplyPreview }) => api.createPost(requireAssetId(), { content: vars.content, mediaIds: vars.mediaIds, replyToId: vars.replyToId, replyPreview: vars.replyPreview, clientMsgId: vars.clientMsgId }),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: ["posts", community, asset] });
      const clientMsgId = vars.clientMsgId || `client-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const optimisticId = vars.optimisticId || `tmp_${clientMsgId}`;
      setOptimisticMessages((current) => current.map((message) => message.id === optimisticId ? { ...message, status: "sending", error: undefined } : message));
      return { optimisticId, clientMsgId };
    },
    onSuccess: (data, vars, context) => {
      setAllNotice(null);
      const optimisticId = context?.optimisticId || vars.optimisticId;
      const clientMsgId = context?.clientMsgId || vars.clientMsgId;
      if (optimisticId || clientMsgId) {
        setOptimisticMessages((current) => current.map((message) => (message.id === optimisticId || (clientMsgId && message.clientMsgId === clientMsgId)) ? { ...message, id: data?.id || message.id, createdAt: data?.createdAt || message.createdAt, status: "sent", error: undefined } : message));
      }
      qc.invalidateQueries({ queryKey: ["posts", community, asset] });
      qc.invalidateQueries({ queryKey: ["home-feed"] });
    },
    onError: (error, vars, context) => {
      const optimisticId = context?.optimisticId || vars.optimisticId;
      const clientMsgId = context?.clientMsgId || vars.clientMsgId;
      if (optimisticId || clientMsgId) {
        setOptimisticMessages((current) => current.map((message) => (message.id === optimisticId || (clientMsgId && message.clientMsgId === clientMsgId)) ? { ...message, status: "failed", error: error instanceof ClientApiError ? error.message : friendlyErrorMessage(error, "Couldn't send message.") } : message));
      }
      if (error instanceof ClientApiError && error.code === "all_rate_limited") setAllNotice(error.message);
      else if (error instanceof ClientApiError) showErrorToast(error.message);
    },
  });

  const markRead = useMutation({
    mutationFn: () => api.markAssetRead(requireAssetId()),
    onSuccess: () => {
      setShowUnreadBanner(false);
      qc.invalidateQueries({ queryKey: ["community", community] });
      qc.invalidateQueries({ queryKey: ["my-communities"] });
      qc.invalidateQueries({ queryKey: ["unread-summary"] });
    },
  });

  const joinCommunity = useMutation({
    mutationFn: (comm: Community) => api.joinCommunity(comm.id),
    onMutate: async (comm) => {
      await qc.cancelQueries({ queryKey: ["community", comm.slug] });
      return {
        rollback: setCommunityMembership(qc, { slug: comm.slug, id: comm.id, community: comm }, { status: "member", role: "member" }),
      };
    },
    onError: (_error, _comm, context) => {
      context?.rollback?.();
    },
    onSuccess: (data, comm, context) => {
      const membership = data?.membership;
      const isActive = membership === undefined ? data?.ok === true : membership !== null && !!membership?.role;
      if (!isActive) context?.rollback?.();
      void qc.invalidateQueries({ queryKey: ["community", comm.slug] });
      void qc.invalidateQueries({ queryKey: ["my-communities"] });
      void qc.invalidateQueries({ queryKey: ["communities"] });
      void qc.invalidateQueries({ queryKey: ["explore-communities"] });
    },
  });

  const addItem = useMutation({
    mutationFn: (data: Partial<AssetItem>) => api.createItem(requireAssetId(), data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["items", community, asset] }),
  });

  const createProject = useMutation({
    mutationFn: (data: { title: string; description: string; status: "idea" | "building" | "launched" }) => api.createProject(requireAssetId(), data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects", community, asset] }),
  });

  const itemsList = items || [];
  const postsList = (posts?.items || []).map(p => ({
    id: p.id,
    authorId: p.authorId,
    authorUsername: p.authorUsername,
    authorAvatar: p.authorAvatar,
    rank: p.rank ?? "nobis",
    content: p.content,
    createdAt: p.createdAt,
    pinned: p.pinned,
    replyToId: p.replyToId,
    replyPreview: p.replyPreview,
    deleted: p.deleted || ((p as { moderator_hidden?: boolean }).moderator_hidden === true && !canManageCommunity),
    moderatorHidden: (p as { moderator_hidden?: boolean }).moderator_hidden === true,
    reactions: p.reactions || [],
    mentionedUserIds: p.mentionedUserIds,
    mine: p.authorId === (currentUser?.id || "u1"),
    clientMsgId: (p as { clientMsgId?: string }).clientMsgId,
    kind: p.kind,
    card: p.card,
    mentionsAll: p.mentionsAll,
    attachments: p.attachments,
    assetName: p.assetName,
    communityName: p.communityName,
  }));
  const displayPosts: MessageItem[] = [...postsList, ...optimisticMessages.filter(message => !postsList.some(p => p.id === message.id || (message.clientMsgId && p.clientMsgId === message.clientMsgId))), ...optimisticCards.filter(card => !postsList.some(p => p.id === card.id))].sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id));

  const peer = currentAsset?.name || asset;
  const assetIcon = currentAsset ? (
    <span data-testid="asset-header-icon" className="inline-flex shrink-0 items-center justify-center text-blue" style={{ color: "var(--blue)", opacity: 0.6 }} aria-hidden="true">
      <AssetKindIcon asset={currentAsset} size={16} />
    </span>
  ) : null;
  const assetTitle = (<span className="inline-flex min-w-0 items-center gap-1.5">{assetIcon}{peer}</span>);
  const assetDesc = currentAsset?.description || "";
  const isChat = currentAsset?.kind === "chat";
  const isFeed = currentAsset?.kind === "feed";
  const isBoard = currentAsset?.kind === "board";
  const isList = currentAsset?.kind === "list";
  const isRules = currentAsset?.kind === "rules";
  const isEvents = currentAsset?.kind === "events";

  async function react(messageId: string, selectedEmoji: string, clientId: string) {
    if (!currentAsset) throw new Error("Asset is no longer available");
    const key = ["posts", community, asset] as const;
    await qc.cancelQueries({ queryKey: key });
    const previous = qc.getQueryData<{ items: Post[]; nextCursor?: string | null }>(key);
    const post = previous?.items.find(item => item.id === messageId);
    const normalizedEmoji = normalizeReactionEmoji(selectedEmoji);
    if (!normalizedEmoji.trim()) throw new Error("Reaction emoji cannot be empty");
    const mine = post?.reactions?.find(reaction => reaction.me);
    const emoji = mine && normalizeReactionEmoji(mine.emoji) === normalizedEmoji ? null : normalizedEmoji;
    let nextReactions: NonNullable<Post["reactions"]>;
    try {
      nextReactions = setMyReactionSummary(post?.reactions || [], emoji, currentUser?.id || "u1");
    } catch {
      throw new ClientApiError({ code: "REACTION_LIMIT_REACHED", message: "Reaction limit reached" });
    }
    qc.setQueryData<{ items: Post[]; nextCursor?: string | null }>(key, old => ({
      ...old,
      items: (old?.items || []).map(post => {
        if (post.id !== messageId) return post;
        return { ...post, reactions: nextReactions };
      }),
    }));
    try {
      const result = emoji === null
        ? await api.removeMyReaction("asset", currentAsset.id, messageId, clientId)
        : await api.setMyReaction("asset", currentAsset.id, messageId, emoji, clientId);
      qc.setQueryData<{ items: Post[]; nextCursor?: string | null }>(key, old => ({
        ...old,
        items: (old?.items || []).map(post => post.id === messageId ? { ...post, reactions: result.reactions } : post),
      }));
    } catch (error) {
      if (previous) qc.setQueryData(key, previous);
      void qc.invalidateQueries({ queryKey: key });
      throw error;
    }
  }

  if (commLoading) return <div className="flex h-full items-center justify-center"><Skeleton className="h-8 w-32" /></div>;
  if (commError && communityError instanceof ClientApiError && (communityError.status === 404 || communityError.code.toLowerCase() === "not_found")) {
    return <Empty title={copy.unit.notFound} hint={copy.unit.notFoundHint} />;
  }
  if (commError && !communityDetail) return <div className="p-4"><QueryError message={copy.unit.loadError} onRetry={() => { void refetchCommunity(); }} /></div>;
  if (!currentAsset) return <div className="flex h-full items-center justify-center p-8 text-center text-muted">Asset not found</div>;
  if (!canRead) return <div className="flex h-full items-center justify-center p-8 text-center text-muted">You don't have permission to view this asset.</div>;

  if (isPreview && isChat) {
    const comm = communityDetail?.community;
    return (
      <div className="flex h-full flex-col">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm text-muted">Join this cluster to see and take part in this chat</p>
          {comm && membership.status !== "member" && membership.status !== "unknown" && (
            <button
              type="button"
              onClick={() => joinCommunity.mutate(comm)}
              disabled={joinCommunity.isPending}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-[#38c0ff] px-4 text-sm font-semibold text-[#0B0D0B] disabled:opacity-50"
            >
              {joinCommunity.isPending ? "Joining…" : "Join cluster"}
            </button>
          )}
        </div>
        <div className="shrink-0 border-t bg-bg-2 p-3 text-center text-sm text-muted">Join this cluster to chat</div>
      </div>
    );
  }

  function submitMessage(force = false) {
    const text = messageTextRef.current.trim();
    if (composerUploading) return;
    if (!text && composerAttachments.length === 0) return;
    if (!text) { setAllNotice("Write a message to send with your attachments."); return; }
    const memberCount = cardPermissions?.memberCount ?? communityDetail?.community?.memberCount ?? 0;
    if (!force && /(?:^|[^A-Za-z0-9_])@all(?![A-Za-z0-9_-])/i.test(text) && memberCount > 20) { setConfirmAllText(text); return; }
    const attachments = composerAttachments;
    const replyToId = replyTo?.id;
    const replyPreview = buildReplyPreview();
    const clientMsgId = `client-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimisticId = `tmp_${clientMsgId}`;
    messageTextRef.current = "";
    setMessageText("");
    setComposerAttachments([]);
    setReplyTo(null);
    setPlusOpen(false);
    setSendToken((t) => t + 1);
    const optimistic: MessageItem = {
      id: optimisticId,
      clientMsgId,
      authorId: currentUser?.id || "u1",
      authorUsername: currentUser?.username || "you",
      rank: currentUser?.rank || "nobis",
      authorAvatar: currentUser?.avatar,
      content: text,
      createdAt: new Date().toISOString(),
      reactions: [],
      mine: true,
      kind: "message",
      status: "sending",
      attachments,
      replyToId,
      replyPreview,
    };
    setOptimisticMessages((current) => [...current, optimistic]);
    requestAnimationFrame(() => {
      const el = listRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    });
    requestAnimationFrame(() => {
      const input = document.querySelector('input[aria-label="Message"], textarea[aria-label="Message"]') as HTMLInputElement | HTMLTextAreaElement | null;
      if (input) {
        input.value = "";
        input.focus();
      }
    });
    sendPost.mutate({ content: text, mediaIds: attachments.map((a) => a.id), clientMsgId, optimisticId, attachments, replyToId, replyPreview });
  }

  function handleOptimisticCard(item: MessageItem) {
    setOptimisticCards((current) => [...current.filter((c) => c.id !== item.id), item]);
  }

  function handleClearOptimisticCard(id: string) {
    setOptimisticCards((current) => current.filter((c) => c.id !== id));
  }

  function handleCardPosted(clientMsgId: string) {
    qc.invalidateQueries({ queryKey: ["posts", community, asset] });
    qc.invalidateQueries({ queryKey: ["home-feed"] });
    setOptimisticCards((current) => current.filter((c) => c.id !== clientMsgId));
  }

  function jumpTo(id: string) {
    const el = document.getElementById(`msg-${id}`);
    if (el) { const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches; el.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" }); setFlashId(id); setTimeout(() => setFlashId(x => x === id ? null : x), 1500); }
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="md:hidden">
        <RoomHeader
          avatar={<ClusterIcon label={communityDetail?.community?.name || community} initials={communityDetail?.community?.avatar || getInitials(communityDetail?.community?.name || community)} imageSrc={communityDetail?.community?.iconThumbUrl || communityDetail?.community?.iconUrl} size={32} />}
          title={assetTitle}
          subtitle={assetDesc || "Online"}
          actions={
            <>
            <button type="button" aria-label="Pinned messages" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text" title="Pinned messages">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 17v5M9 12v8m6-8v8M4 12c0-4.4 3.6-8 8-8s8 3.6 8 8" /></svg>
            </button>
            <button type="button" onClick={() => setMembersOpen(!membersOpen)} aria-label="Members" aria-expanded={membersOpen} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text" title="Members">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
            </button>
            {canManageCommunity && (
              <button type="button" onClick={() => router.push(`/c/${community}/settings`)} aria-label={copy.unit.settings} title={copy.unit.settings} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <div className="relative ml-2 hidden sm:block">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input ref={searchRef} type="search" placeholder={`Search ${communityDetail?.community?.name || community}`} className="h-8 w-52 rounded-lg border bg-bg-2 pl-9 pr-3 text-sm outline-none focus:border-blue-strong placeholder:text-muted" aria-label={`Search ${communityDetail?.community?.name || community}`} />
            </div>
            </>
          }
        />
      </div>

      <header className="hidden h-11 shrink-0 items-center gap-3 border-b px-4 bg-bg-2 md:flex">
        <span className="font-semibold text-sm">{assetTitle}</span>
        {assetDesc && <span className="text-muted text-sm truncate max-w-[300px]">· {assetDesc}</span>}
        <div className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Pinned messages" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text" title="Pinned messages">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 17v5M9 12v8m6-8v8M4 12c0-4.4 3.6-8 8-8s8 3.6 8 8" /></svg>
          </button>
          <button type="button" onClick={() => setMembersOpen(!membersOpen)} aria-label="Members" aria-expanded={membersOpen} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text" title="Members">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          </button>
          <div className="relative ml-2 hidden sm:block">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input ref={searchRef} type="search" placeholder={`Search ${communityDetail?.community?.name || community}`} className="h-8 w-52 rounded-lg border bg-bg-2 pl-9 pr-3 text-sm outline-none focus:border-blue-strong placeholder:text-muted" aria-label={`Search ${communityDetail?.community?.name || community}`} />
          </div>
        </div>
      </header>

      {showUnreadBanner && currentAsset.unreadCount && (
        <div data-testid="unread-banner" className="flex items-center justify-between border-b border-blue-border bg-blue-soft px-4 py-2 text-sm text-blue">
          <span>{currentAsset.unreadCount} new messages since {postsList[postsList.length - currentAsset.unreadCount]?.createdAt ? new Date(postsList[postsList.length - currentAsset.unreadCount].createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "earlier"}</span>
          <Button size="sm" variant="ghost" className="text-blue hover:bg-blue-soft hover:text-blue" onClick={() => markRead.mutate()}>Mark as read</Button>
        </div>
      )}

      <div ref={listRef} onScroll={event => {
        const element = event.currentTarget;
        setShowJumpLatest(element.scrollHeight - element.scrollTop - element.clientHeight > 160);
      }} className="relative min-h-0 flex-1 overflow-auto [overflow-anchor:auto]">
        {isChat || isFeed ? (
          <div className="p-3">
            {postsError ? (
              <QueryError message="Could not load messages." onRetry={() => { void refetchPosts(); }} />
            ) : (
              <>
                {postsLoading && <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
                <ul className="divide-y divide-border/60">
                  {displayPosts.map((p, i) => {
                const prev = i > 0 ? displayPosts[i - 1] : null;
                const showDay = !prev || dayLabel(prev.createdAt) !== dayLabel(p.createdAt);
                const isGrouped = config.GROUP_CONSECUTIVE_MESSAGES && prev && !showDay && canGroup(prev, p);
                const firstUnreadIndex = Math.max(0, postsList.length - (currentAsset.unreadCount || 0));
                return (
                  <li key={p.id}>
                    {showDay && <DaySeparator label={dayLabel(p.createdAt)} />}
                    {showUnreadBanner && currentAsset.unreadCount && i === firstUnreadIndex && <NewMessagesDivider />}
                    <MessageRow
                      item={p}
                      currentUserId={currentUser?.id || "u1"}
                      grouped={!!isGrouped}
                      flash={flashId === p.id || mentionJump.flashId === p.id}
                      onReply={canPost ? setReplyTo : undefined}
                      onRetry={p.status === "failed" ? (it) => {
                        const clientMsgId = it.clientMsgId || it.id.replace(/^tmp_/, "");
                        setOptimisticMessages((current) => current.map((m) => m.id === it.id ? { ...m, status: "sending", error: undefined } : m));
                        sendPost.mutate({ content: it.content || "", mediaIds: it.attachments?.map((a) => a.id), clientMsgId, optimisticId: it.id, attachments: it.attachments, replyToId: it.replyToId, replyPreview: it.replyPreview });
                      } : undefined}
                      onDelete={p.mine ? (it) => {
                        if (String(it.id).startsWith("tmp_")) setOptimisticMessages((current) => current.filter((m) => m.id !== it.id));
                        else qc.invalidateQueries({ queryKey: ["posts", community, asset] });
                      } : undefined}
                      onReport={myRole ? () => setReportTarget({ kind: "message", targetId: p.id, label: (p.content ?? "").slice(0, 120) }) : undefined}
                      onJumpToReply={jumpTo}
                      showReactions={isChat}
                      canReact={canPost}
                      reactionDisabledReason={canPost ? undefined : myRole ? "You can't react here" : "Join to react"}
                      onFloatingUiChange={setFloatingUiOpen}
                      onReaction={(emoji, clientId) => react(p.id, emoji, clientId)}
                      onReactionUsers={(emoji, cursor) => api.listReactionUsers("asset", currentAsset.id, p.id, emoji, cursor)}
                    />
                  </li>
                );
              })}
                  {!postsLoading && displayPosts.length === 0 && (
                    <div className="py-8 text-center">
                      <p className="text-sm text-muted">No messages yet.</p>
                      {currentAsset.slug === "announcements" && (myRole === "owner" || myRole === "admin") && (
                        <p className="mt-2 text-sm text-muted">Welcome your members with a notification card. Open the + menu and choose Notification card.</p>
                      )}
                    </div>
                  )}
                </ul>
              </>
            )}
          </div>
        ) : isRules ? (
          <RulesList slug={community} guidelines={communityDetail?.community?.guidelines} description={communityDetail?.community?.description} canManage={canManageCommunity} onAddGuidelines={() => router.push(`/c/${community}/settings/guidelines`)} />
        ) : isEvents ? (
          <div className="p-4 pb-24 space-y-3">
            {eventsError ? <QueryError message="Could not load events." onRetry={() => { void refetchEvents(); }} /> : eventsLoading ? <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div> : (eventsData?.items?.length ? eventsData.items.map((event: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
            return (
              <div key={event.id} className="rounded-xl border bg-surface p-3">
                <Link href={`/c/${community}/${currentAsset.slug}/${event.id}`} className="font-medium text-blue-strong underline">{event.title}</Link>
                <div className="text-sm text-muted">{new Date(event.starts_at ?? event.startsAt).toLocaleString()}</div>
                {event.place && <div className="text-sm text-muted">{event.place}</div>}
                {event.online_url && <a className="text-sm text-blue-strong underline" href={event.online_url} target="_blank" rel="noopener noreferrer">Online</a>}
              </div>
            );
          }) : <p className="py-8 text-center text-sm text-muted">No upcoming events</p>)}
            {canManageCommunity && (
              <button
                type="button"
                aria-label="Create event"
                title="Create event"
                onClick={() => router.push(`/c/${community}/${currentAsset.slug}/new`)}
                className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] right-4 md:bottom-4 z-40 flex h-[52px] w-[52px] md:h-12 md:w-12 items-center justify-center rounded-full bg-[#38c0ff] text-[#0B0D0B] shadow-lg transition-transform duration-150 active:scale-[0.96] hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38c0ff]"
              >
                <Plus className="h-6 w-6" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : isList ? (
          <div className="p-3">
            {itemsError ? (
              <QueryError message="Could not load items." onRetry={() => { void refetchItems(); }} />
            ) : itemsLoading ? (
              <div className="space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
            ) : (
              <ul className="space-y-2">
                {itemsList.map(item => (
                  <li key={item.id} className="flex items-start gap-3 rounded-lg border bg-surface p-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-hi text-[11px] font-semibold">{getInitials(item.createdBy ?? "") || "?"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-medium">{item.title}</span>
                        <span className="text-[11px] text-muted">{relativeTime(item.createdAt, now)}</span>
                      </div>
                      {item.description && <p className="mt-0.5 text-sm text-text/90">{item.description}</p>}
                      {item.date && <p className="mt-0.5 text-xs text-muted">📅 {new Date(item.date).toLocaleDateString()}</p>}
                      {item.place && <p className="mt-0.5 text-xs text-muted">📍 {item.place}</p>}
                      {item.link && <a href={item.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-lime underline">Link</a>}
                    </div>
                  </li>
                ))}
                {itemsList.length === 0 && <p className="py-8 text-center text-sm text-muted">No items yet.</p>}
              </ul>
            )}
          </div>
        ) : isBoard ? (
          <div className="p-3">
            {projectsError ? (
              <QueryError message="Could not load projects." onRetry={() => { void refetchProjects(); }} />
            ) : projectsLoading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Skeleton className="h-[200px]" /><Skeleton className="h-[200px]" /></div>
            ) : projectsData?.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">No projects yet.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {["Idea", "Building", "Launched"].map(status => (
                <div key={status} className="rounded-xl border bg-surface p-3 min-h-[200px]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted">{status}</span>
                    <span className="text-[11px] text-muted">{(projectsData || []).filter(p => p.status === status.toLowerCase()).length}</span>
                  </div>
                  <ul className="space-y-2">
                    {(projectsData || []).filter(p => p.status === status.toLowerCase()).map(p => (
                      <li key={p.id} className="rounded-lg border bg-bg-2 p-3">
                        <div className="font-medium">{p.title}</div>
                        <p className="mt-1 text-sm text-muted">{p.description}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {p.rolesNeeded.map(r => <span key={r} className="rounded border px-1.5 py-0.5 text-[10px] text-muted">{r}</span>)}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              </div>
            )}
          </div>
        ) : (
          <div className="p-8 text-center text-muted">This asset is not available.</div>
        )}
        <div className="sr-only" aria-live="polite">{mentionJump.announcement}</div>
        {!floatingUiOpen && mentionJump.button && <div className="absolute bottom-3 right-3 z-strip">{mentionJump.button}</div>}
      </div>

      <div className={clsx("relative shrink-0 border-t bg-bg-2", isPreview && "hidden")}>
        {!floatingUiOpen && showJumpLatest && (
          <button type="button" data-testid="jump-to-latest" onClick={() => { const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches; listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" }); setShowJumpLatest(false); }} className="absolute bottom-full right-3 mb-2 z-panels flex items-center gap-2 rounded-full bg-blue-strong px-4 py-2 text-sm font-semibold text-bg shadow-lg hover:bg-blue-deep">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M19 12l-7 7-7-7" /></svg>
            Jump to latest{mentionJump.pendingCount ? ` (${mentionJump.pendingCount})` : ""}
          </button>
        )}
        {replyTo && canPost && (
          <div className="px-3 pt-2 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="text-muted">Replying to </span>
              <span className="font-medium">{replyTo.authorUsername ? `@${replyTo.authorUsername}` : "message"}</span>
              <span className="text-muted"> — {replyTo.deleted ? "Original message was deleted" : (replyTo.kind === "card" ? (replyTo.card?.title ?? replyTo.content ?? "") : (replyTo.content ?? "")).slice(0, 60)}</span>
            </div>
            <button aria-label="Cancel reply" className="text-muted hover:text-text" onClick={() => setReplyTo(null)}><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        )}
        {activeRestriction ? (
          <RestrictedComposerBar restriction={activeRestriction} />
        ) : !canPost && canRead && currentAsset ? (
          membership.status === "unknown" ? (
            <div className="flex justify-center p-3" aria-hidden="true">
              <div className="h-8 w-48 animate-pulse rounded bg-surface-hi" />
            </div>
          ) : membership.status === "member" ? (
            <div className="p-3 text-center text-sm text-muted">You do not have permission to send messages in this asset.</div>
          ) : (
            <div className="p-3 text-center text-sm text-muted">
              {`Join ${communityDetail?.community?.name || `this ${copy.unit.name}`} to chat`}
              <Button size="sm" className="ml-2" onClick={() => communityDetail && joinCommunity.mutate(communityDetail.community)}>Join</Button>
            </div>
          )
        ) : (
          <div className="p-3">
            {(isChat || isFeed) && canPost && (
              <div>
                {allNotice && <p role="alert" className="mb-2 rounded-lg border border-lime/40 bg-lime/10 px-3 py-2 text-sm text-lime">{allNotice}</p>}
                {composerAttachments.length > 0 && (
                  <ul className="mb-2 flex flex-wrap gap-2" aria-label="Attachments to send">
                    {composerAttachments.map((att) => (
                      <li key={att.id} className="flex items-center gap-2 rounded-full border border-border bg-surface py-1 pl-3 pr-1 text-sm">
                        {att.kind === "image" ? <img src={att.thumbUrl ?? att.url} alt="" className="h-6 w-6 rounded object-cover" /> : null}
                        <span className="max-w-[180px] truncate">{att.name}</span>
                        <button type="button" aria-label={`Remove ${att.name}`} onClick={() => setComposerAttachments((c) => c.filter((a) => a.id !== att.id))} className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-surface-hi hover:text-text"><X className="h-4 w-4" aria-hidden="true" /></button>
                      </li>
                    ))}
                  </ul>
                )}
                {composerUploading && <p className="mb-2 text-sm text-muted">Uploading attachment…</p>}
                <div className="flex gap-2">
                  {canCreateCard && (
                    <Menu
                      ariaLabel="Add to message"
                      open={plusOpen}
                      onOpenChange={(next) => {
                        setPlusOpen(next);
                        if (!next) requestAnimationFrame(() => plusButtonRef.current?.focus());
                      }}
                      placement="top"
                      align="start"
                      minWidth={280}
                      anchorRef={plusButtonRef}
                      surfaceTestId="plus-menu"
                      surfaceStyle={{ backgroundColor: "var(--panel)", borderColor: "var(--line)" }}
                      surfaceClassName="w-[280px] rounded-xl border p-2 shadow-xl"
                      trigger={(triggerProps) => (
                        <button
                          type="button"
                          ref={(node) => { plusButtonRef.current = node; triggerProps.ref(node); }}
                          onClick={triggerProps.onClick}
                          onKeyDown={triggerProps.onKeyDown}
                          aria-haspopup={triggerProps.hasPopup}
                          aria-expanded={triggerProps.open}
                          aria-controls={triggerProps.open ? triggerProps.controls : undefined}
                          aria-label="More options"
                          className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[15px] border border-[#38c0ff]/60 bg-surface text-[#38c0ff] transition-transform duration-150 hover:bg-surface-hi hover:text-[#5ccbff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#38c0ff]"
                        >
                          <Plus className="h-5 w-5" aria-hidden="true" />
                        </button>
                      )}
                    >
                      {(close) => (
                        <div className="p-1">
                          <button type="button" className="flex w-full items-start gap-3 rounded-lg bg-lime/10 px-3 py-2.5 text-left hover:bg-lime/20" onClick={() => { close(); setCardOpen(true); requestAnimationFrame(() => plusButtonRef.current?.focus()); }}>
                            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-lime" aria-hidden="true" />
                            <span className="min-w-0"><span className="block text-sm font-medium text-text">Notification card</span><span className="mt-0.5 block text-xs text-muted">Fancy announcement with files and reactions</span></span>
                          </button>
                          <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-surface" onClick={() => { close(); setPickKind("image"); requestAnimationFrame(() => { plusButtonRef.current?.focus(); pickRef.current?.click(); }); }}>
                            <ImagePlus className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" /><span className="text-sm text-text">Upload a picture</span>
                          </button>
                          <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-surface" onClick={() => { close(); setPickKind("file"); requestAnimationFrame(() => { plusButtonRef.current?.focus(); pickRef.current?.click(); }); }}>
                            <FilePlus2 className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" /><span className="text-sm text-text">Upload a file</span>
                          </button>
                        </div>
                      )}
                    </Menu>
                  )}
                  <input ref={pickRef} type="file" className="sr-only" aria-hidden="true" tabIndex={-1} accept={pickKind === "image" ? "image/png,image/jpeg,image/webp" : ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"} onChange={async (event) => { const file = event.target.files?.[0]; event.target.value = ""; if (!file) return; if (composerAttachments.length >= 5) { setAllNotice("A message can have at most 5 attachments."); return; } setComposerUploading(true); try { const att = await api.uploadCardAttachment(file); setComposerAttachments((current) => [...current, att]); setAllNotice("Attached. It will send with your next message."); } catch (err) { setAllNotice(err instanceof ClientApiError ? err.message : "Couldn't upload that file. Try again."); } finally { setComposerUploading(false); } }} />
                  <MentionInput value={messageText} onChange={(v) => { setMessageText(v); messageTextRef.current = v; setAllNotice(null); }} scope="asset" roomId={currentAsset.id} canAll={canUseAll} onSubmit={() => submitMessage()} placeholder="Message" className="w-full rounded-lg border bg-bg px-3 py-2 text-sm outline-none focus:border-blue-strong" />
                  <SendButton hasText={!!messageText.trim()} disabled={composerUploading} trigger={sendToken} onSend={() => submitMessage()} />
                </div>
              </div>
            )}
            {isList && canPost && (
              <div className="flex gap-2">
                <Input placeholder="Title" className="flex-1" maxLength={100} onKeyDown={e => { if (e.key === "Enter" && e.currentTarget.value.trim()) { addItem.mutate({ title: e.currentTarget.value.trim() }); e.currentTarget.value = ""; } }} />
                <Button onClick={() => { const input = document.querySelector('input[placeholder="Title"]') as HTMLInputElement; if (input?.value.trim()) { addItem.mutate({ title: input.value.trim() }); input.value = ""; } }} disabled={addItem.isPending}>Add</Button>
              </div>
            )}
            {isBoard && canPost && (
              <div className="flex gap-2">
                <Input placeholder="Project title" className="flex-1" maxLength={100} onKeyDown={e => { if (e.key === "Enter" && e.currentTarget.value.trim()) { createProject.mutate({ title: e.currentTarget.value.trim(), description: "", status: "idea" }); e.currentTarget.value = ""; } }} />
                <Button onClick={() => { const input = document.querySelector('input[placeholder="Project title"]') as HTMLInputElement; if (input?.value.trim()) { createProject.mutate({ title: input.value.trim(), description: "", status: "idea" }); input.value = ""; } }} disabled={createProject.isPending}>Create</Button>
              </div>
            )}
          </div>
        )}
      </div>

      {membersOpen && (
        <MemberList communityId={communityDetail?.community?.id || community} communitySlug={community} onClose={() => setMembersOpen(false)} />
      )}
      {communitySettingsOpen && canManageCommunity && communityDetail?.community && (
        <CommunitySettingsModal
          community={communityDetail.community}
          onClose={() => setCommunitySettingsOpen(false)}
        />
      )}
      {reportTarget && (
        <ReportDialog slug={community} target={reportTarget} onClose={() => setReportTarget(null)} />
      )}
      {cardOpen && currentAsset && (
        <CreateCardScreen assetId={currentAsset.id} assetName={currentAsset.name} communityName={communityDetail?.community?.name || ""} currentUsername={currentUser?.username} currentAvatar={currentUser?.avatar} currentRank={currentUser?.rank} memberCount={cardPermissions?.memberCount ?? communityDetail?.community?.memberCount ?? 0} canUseAll={canUseAll} onClose={() => setCardOpen(false)} onPosted={handleCardPosted} onOptimistic={handleOptimisticCard} onClearOptimistic={handleClearOptimisticCard} />
      )}
      {confirmAllText && (
        <OverlayPortal>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="notify-all-title">
            <section className="w-full max-w-[440px] rounded-2xl border border-[rgba(255,255,255,0.08)] glass-surface p-5">
              <h2 id="notify-all-title" className="font-heading text-base font-semibold">Notify {cardPermissions?.memberCount ?? communityDetail?.community?.memberCount ?? 0} members?</h2>
              <p className="mt-2 text-sm text-muted">This message mentions everyone in this {copy.unit.name}. They will get a mention notification.</p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmAllText(null)} className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface">Cancel</button>
                <button type="button" onClick={() => { const text = confirmAllText; setConfirmAllText(null); messageTextRef.current = text; setMessageText(text); submitMessage(true); }} className="rounded-lg bg-lime px-3 py-2 text-sm font-semibold text-bg hover:bg-lime-hover">Notify everyone</button>
              </div>
            </section>
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}

function NewMessagesDivider() {
  return (
    <div data-testid="new-messages-divider" className="my-3 flex items-center gap-2 text-[10px] font-bold tracking-wide text-blue-strong">
      <span className="h-px flex-1 bg-blue-strong" />
      <span>NEW</span>
    </div>
  );
}
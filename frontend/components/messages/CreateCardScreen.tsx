"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, X, Paperclip, FileText, FileSpreadsheet, FileArchive, File, Trash2, RotateCcw } from "lucide-react";
import clsx from "clsx";
import type { AvatarReference, CardAttachment, CardTone, CardArt } from "@square/shared";
import { api } from "@/lib/api";
import { ClientApiError } from "@/lib/api/errors";
import { friendlyErrorMessage } from "@/lib/errors";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { NotificationCardView, CARD_TONES } from "./NotificationCard";
import { MentionInput } from "./MentionInput";
import { MentionTextarea } from "./MentionTextarea";
import type { MessageItem } from "./MessageRow";

const MENTION_ALL_RE = /(?:^|[^A-Za-z0-9_])@all(?![A-Za-z0-9_-])/i;

const TONE_ORDER: CardTone[] = ["red", "green", "orange", "blue", "purple"];
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "zip"]);
const VIDEO_EXTS = new Set(["mp4", "m4v", "mov", "webm", "avi", "mkv", "mpeg", "mpg", "ogv", "3gp", "wmv", "flv"]);

type StagedItem = {
  localId: string;
  file: File;
  status: "uploading" | "done" | "error";
  progress: number;
  error?: string;
  attachment?: CardAttachment;
};

type Draft = { tone: CardTone; title: string; body: string; art?: string | null; ctaLabel?: string | null; ctaUrl?: string | null };

function draftKey(assetId: string) {
  return `square:card-draft:${assetId}`;
}

function loadDraft(assetId: string): Draft {
  try {
    const raw = window.sessionStorage.getItem(draftKey(assetId));
    if (!raw) return { tone: "blue", title: "", body: "" };
    const parsed = JSON.parse(raw) as Draft;
    return {
      tone: TONE_ORDER.includes(parsed.tone) ? parsed.tone : "blue",
      title: typeof parsed.title === "string" ? parsed.title : "",
      body: typeof parsed.body === "string" ? parsed.body : "",
      art: typeof parsed.art === "string" ? parsed.art : parsed.art === null ? null : undefined,
      ctaLabel: typeof parsed.ctaLabel === "string" ? parsed.ctaLabel : null,
      ctaUrl: typeof parsed.ctaUrl === "string" ? parsed.ctaUrl : null,
    };
  } catch {
    return { tone: "blue", title: "", body: "" };
  }
}

function fileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />;
  if (ext === "csv" || ext === "xls" || ext === "xlsx") return <FileSpreadsheet className="h-5 w-5 shrink-0" aria-hidden="true" />;
  if (ext === "zip") return <FileArchive className="h-5 w-5 shrink-0" aria-hidden="true" />;
  return <File className="h-5 w-5 shrink-0" aria-hidden="true" />;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function CreateCardScreen({
  assetId,
  assetName,
  communityName,
  currentUsername,
  currentAvatar,
  currentRank,
  memberCount = 0,
  canUseAll = false,
  onClose,
  onPosted,
  onOptimistic,
  onClearOptimistic,
}: {
  assetId: string;
  assetName: string;
  communityName: string;
  currentUsername?: string;
  currentAvatar?: AvatarReference;
  currentRank?: string;
  memberCount?: number;
  canUseAll?: boolean;
  onClose: () => void;
  onPosted: (clientMsgId: string) => void;
  onOptimistic?: (item: MessageItem) => void;
  onClearOptimistic?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => loadDraft(assetId));
  const [art, setArt] = useState<CardArt>(() => (loadDraft(assetId).art as CardArt) ?? null);
  const [ctaOpen, setCtaOpen] = useState(() => !!(loadDraft(assetId).ctaLabel || loadDraft(assetId).ctaUrl));
  const [ctaLabel, setCtaLabel] = useState<string>(() => loadDraft(assetId).ctaLabel ?? "");
  const [ctaUrl, setCtaUrl] = useState<string>(() => loadDraft(assetId).ctaUrl ?? "");
  const [items, setItems] = useState<StagedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [failedClientMsgId, setFailedClientMsgId] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(draftKey(assetId), JSON.stringify({ ...draft, art, ctaLabel, ctaUrl }));
    } catch {}
  }, [assetId, draft, art, ctaLabel, ctaUrl]);

  const titleTrimmed = draft.title.trim();
  const bodyTrimmed = draft.body.trim();
  const valid =
    (titleTrimmed.length >= 1 || bodyTrimmed.length >= 1) &&
    titleTrimmed.length <= 60 &&
    bodyTrimmed.length <= 300 &&
    (bodyTrimmed.match(/\n/g)?.length ?? 0) <= 8;
  const uploadsBusy = items.some((i) => i.status === "uploading");
  const canPost = valid && !uploadsBusy && !posting;

  async function uploadStagedItem(localId: string, file: File) {
    setItems((current) => current.map((i) => (i.localId === localId ? { ...i, status: "uploading", progress: 0, error: undefined, attachment: undefined } : i)));
    try {
      const attachment = await api.uploadCardAttachment(file, (percent) => {
        setItems((current) => current.map((i) => (i.localId === localId ? { ...i, progress: percent } : i)));
      });
      setItems((current) => current.map((i) => (i.localId === localId ? { ...i, status: "done", progress: 100, error: undefined, attachment } : i)));
    } catch (uploadError) {
      const message = uploadError instanceof ClientApiError && uploadError.message
        ? uploadError.message
        : friendlyErrorMessage(uploadError, "Upload failed. Try again.");
      setItems((current) => current.map((i) => (i.localId === localId ? { ...i, status: "error", error: message } : i)));
    }
  }

  async function addFiles(list: FileList | File[]) {
    setError(null);
    const files = [...list];
    if (items.length + files.length > 4) {
      setError("A card can have at most 4 attachments.");
      return;
    }
    for (const file of files) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (VIDEO_EXTS.has(ext) || file.type.toLowerCase().startsWith("video/")) {
        setError(`"${file.name}" can't be added. Videos are not allowed in cards.`);
        continue;
      }
      if (!ALLOWED_EXTS.has(ext)) {
        setError(`"${file.name}" isn't supported. Pictures and files only.`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        setError(`"${file.name}" is over 10 MB.`);
        continue;
      }
      const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      setItems((current) => [...current, { localId, file, status: "uploading", progress: 0 }]);
      await uploadStagedItem(localId, file);
    }
  }

  function removeItem(localId: string) {
    setItems((current) => current.filter((i) => i.localId !== localId));
  }

  function requestPost() {
    if (!canPost) return;
    if (canUseAll && MENTION_ALL_RE.test(`${draft.title} ${draft.body}`) && memberCount > 20) {
      setConfirmAll(true);
      return;
    }
    void post();
  }

  async function post(retryId?: string) {
    if (!canPost && !retryId) return;
    setPosting(true);
    setError(null);
    const clientMsgId = retryId ?? crypto.randomUUID();
    const doneAttachments = items.filter((i) => i.status === "done" && i.attachment).map((i) => i.attachment!);
    onOptimistic?.({
      id: clientMsgId,
      authorId: "me",
      authorUsername: currentUsername,
      authorAvatar: currentAvatar,
      rank: currentRank ?? "nobis",
      content: `${draft.title.trim()}\n${draft.body.trim()}`,
      createdAt: new Date().toISOString(),
      status: "sending",
      mine: true,
      kind: "card",
      card: { tone: draft.tone, title: draft.title.trim(), body: draft.body.trim(), attachments: doneAttachments, art, ctaLabel: ctaLabel || null, ctaUrl: ctaUrl || null },
      mentionsAll: canUseAll && MENTION_ALL_RE.test(`${draft.title} ${draft.body}`),
      assetName,
      communityName,
      reactions: [],
    });
    try {
      await api.createCard(assetId, {
        tone: draft.tone,
        title: draft.title.trim(),
        body: draft.body.trim(),
        attachmentIds: items.filter((i) => i.status === "done" && i.attachment).map((i) => i.attachment!.id),
        clientMsgId,
        art,
        ctaLabel: ctaLabel || null,
        ctaUrl: ctaUrl || null,
      });
      try { window.sessionStorage.removeItem(draftKey(assetId)); } catch {}
      onPosted(clientMsgId);
      onClose();
    } catch (postError) {
      onClearOptimistic?.(clientMsgId);
      setFailedClientMsgId(clientMsgId);
      setError(postError instanceof ClientApiError ? postError.message : friendlyErrorMessage(postError, "Couldn't post the card."));
    } finally {
      setPosting(false);
    }
  }

  const previewAttachments: CardAttachment[] = items
    .filter((i) => i.status === "done" && i.attachment)
    .map((i) => i.attachment!);

  return (
    <OverlayPortal>
      <div className="flex min-h-0 flex-1 items-stretch justify-center" role="dialog" aria-modal="true" aria-label="New notification card">
        <div className="flex min-h-0 w-full flex-col bg-bg md:my-auto md:max-h-[92%] md:w-[min(640px,94vw)] md:overflow-hidden md:rounded-2xl md:border md:border-border md:bg-bg-2">
          <header className="flex shrink-0 items-center gap-2 border-b border-border bg-bg-2 px-3 py-2">
            <button type="button" onClick={onClose} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <h2 className="min-w-0 flex-1 truncate text-base font-semibold">New notification card</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
            <section aria-labelledby="card-templates-title">
              <h3 id="card-templates-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Templates</h3>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Card templates">
                <button type="button" onClick={() => { setDraft((d) => ({ ...d, tone: "blue", title: `Welcome to ${communityName || "this cluster"}`, body: "Say hello in #general and tell us what you are working on." })); setArt("welcome"); }} className="inline-flex h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-hi">Welcome</button>
                <button type="button" onClick={() => { setDraft((d) => ({ ...d, tone: "green", title: "New event", body: "" })); setArt("event"); }} className="inline-flex h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-hi">Event</button>
                <button type="button" onClick={() => { setDraft((d) => ({ ...d, tone: "orange", title: "Update", body: "" })); setArt("update"); }} className="inline-flex h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-hi">Update</button>
              </div>
              <p className="mt-1 text-xs text-muted">Templates only fill the fields. Check them, then post.</p>
            </section>

            <section aria-labelledby="card-preview-title" className="sticky top-0 z-10 bg-bg py-1 md:static md:z-auto md:bg-transparent md:py-0">
              <h3 id="card-preview-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Live preview</h3>
              <div className="space-y-2 rounded-[26px] bg-bg-2 p-3 md:hidden" data-testid="card-preview-compact">
                <NotificationCardView
                  card={{ tone: draft.tone, title: draft.title.trim() || "Card title", body: draft.body.trim() || "Card text will appear here.", attachments: previewAttachments, art, ctaLabel: ctaLabel || null, ctaUrl: ctaUrl || null }}
                  assetName={assetName}
                  communityName={communityName}
                  authorUsername={currentUsername}
                  authorAvatar={currentAvatar}
                  rank={currentRank}
                  createdAt={new Date().toISOString()}
                  reactions={[]}
                  canReact={false}
                  currentUsername={currentUsername}
                  mentionsAll={/(?:^|[^A-Za-z0-9_])@all(?![A-Za-z0-9_-])/i.test(draft.body)}
                />
              </div>
              <div className="hidden md:block">
                <NotificationCardView
                  card={{ tone: draft.tone, title: draft.title.trim() || "Card title", body: draft.body.trim() || "Card text will appear here.", attachments: previewAttachments, art, ctaLabel: ctaLabel || null, ctaUrl: ctaUrl || null }}
                  assetName={assetName}
                  communityName={communityName}
                  authorUsername={currentUsername}
                  authorAvatar={currentAvatar}
                  rank={currentRank}
                  createdAt={new Date().toISOString()}
                  reactions={[]}
                  canReact={false}
                  currentUsername={currentUsername}
                  mentionsAll={/(?:^|[^A-Za-z0-9_])@all(?![A-Za-z0-9_-])/i.test(draft.body)}
                />
              </div>
            </section>

            <section aria-labelledby="card-tone-title">
              <div className="mb-2 flex items-center justify-between">
                <h3 id="card-tone-title" className="text-xs font-semibold uppercase tracking-wide text-muted">Tone</h3>
                <span className="text-sm text-muted">{CARD_TONES[draft.tone].label}</span>
              </div>
              <div className="flex gap-2" role="radiogroup" aria-label="Card tone">
                {TONE_ORDER.map((tone) => {
                  const selected = draft.tone === tone;
                  return (
                    <button
                      key={tone}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={CARD_TONES[tone].label}
                      onClick={() => setDraft((d) => ({ ...d, tone }))}
                      className={clsx("flex h-[46px] w-[46px] items-center justify-center rounded-full transition-transform hover:scale-105", selected && "ring-2 ring-text ring-offset-2 ring-offset-bg")}
                      style={{ background: CARD_TONES[tone].accent }}
                    >
                      {selected && <span className="h-2 w-2 rounded-full bg-white" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="card-art-title">
              <h3 id="card-art-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Art</h3>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Card art">
                <button type="button" role="radio" aria-checked={art === null} aria-label="None" onClick={() => setArt(null)} className={clsx("flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-surface text-xs text-muted hover:bg-surface-hi", art === null && "ring-2 ring-text")}>None</button>
                {(["welcome","event","update","announcement","code","alert"] as const).map((key) => (
                  <button key={key} type="button" role="radio" aria-checked={art === key} aria-label={key} onClick={() => setArt(key)} className={clsx("flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-surface hover:bg-surface-hi", art === key && "ring-2 ring-text")}>
                    <span className="text-[10px] font-semibold uppercase text-lime">{key.slice(0,3)}</span>
                  </button>
                ))}
              </div>
            </section>

            <label className="block">
              <span className="flex items-center justify-between text-xs font-medium text-muted">
                <span>Title</span>
                <span>{draft.title.length} / 60</span>
              </span>
              <div className="mt-1 flex items-center gap-2">
                <MentionInput
                value={draft.title}
                onChange={(v) => setDraft((d) => ({ ...d, title: v.slice(0, 60) }))}
                scope="asset"
                roomId={assetId}
                canAll={canUseAll}
                onSubmit={() => {}}
                placeholder="What is this card about?"
                className="h-11 flex-1 rounded-lg border border-border bg-bg px-3 text-sm text-text outline-none focus:border-blue-strong focus:ring-2 focus:ring-blue-strong/20"
              />
                <button type="button" onClick={() => {
                  const v = draft.title.trim();
                  if (!v) return;
                  if (v.startsWith("*") && v.endsWith("*")) setDraft((d) => ({ ...d, title: v.slice(1, -1) }));
                  else setDraft((d) => ({ ...d, title: `*${v}*` }));
                }} className="h-11 rounded-lg border border-border bg-surface px-3 text-xs font-medium hover:bg-surface-hi">Highlight</button>
              </div>
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-xs font-medium text-muted">
                <span>Text</span>
                <span>{draft.body.length} / 300</span>
              </span>
              <MentionTextarea
                ref={bodyRef}
                value={draft.body}
                onChange={(v) => setDraft((d) => ({ ...d, body: v.slice(0, 300) }))}
                scope="asset"
                roomId={assetId}
                canAll={canUseAll}
                placeholder="Write the announcement…"
                rows={4}
                className="mt-1 w-full resize-none rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text outline-none focus:border-blue-strong focus:ring-2 focus:ring-blue-strong/20"
              />
              {canUseAll && (
                <button
                  type="button"
                  onClick={() => {
                    const el = bodyRef.current;
                    const start = el?.selectionStart ?? draft.body.length;
                    const end = el?.selectionEnd ?? start;
                    const before = draft.body.slice(0, start);
                    const prefix = before.length === 0 || /\s$/.test(before) ? "" : " ";
                    const insertion = `${prefix}@all `;
                    const next = `${draft.body.slice(0, start)}${insertion}${draft.body.slice(end)}`.slice(0, 300);
                    setDraft((d) => ({ ...d, body: next }));
                    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + insertion.length, start + insertion.length); });
                  }}
                  className="mt-1 inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-blue hover:bg-surface-hi"
                >
                  <span aria-hidden="true">@</span>all <span className="text-xs font-normal text-muted">Notify everyone</span>
                </button>
              )}
            </label>

            <section aria-labelledby="card-attachments-title">
              <h3 id="card-attachments-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Attachments</h3>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-border px-4 py-5 text-center hover:bg-surface"
              >
                <Paperclip className="h-5 w-5 text-muted" aria-hidden="true" />
                <span className="text-sm font-medium">Add pictures or files</span>
                <span className="text-xs text-muted">Pictures and files only. Videos are not supported yet. Up to 4 attachments, 10 MB each.</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                className="sr-only"
                aria-label="Choose attachments"
                onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }}
              />
              {items.length > 0 && (
                <ul className="mt-2 space-y-2">
                  {items.map((item) => (
                    <li key={item.localId} className="flex items-center gap-2 rounded-lg border border-border bg-bg px-3 py-2">
                      {item.status === "done" && item.attachment?.kind === "image" ? (
                        <img src={item.attachment.thumbUrl ?? item.attachment.url} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" />
                      ) : (
                        <span className="text-muted">{fileIcon(item.file.name)}</span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{item.file.name}</span>
                        <span className="block text-xs text-muted">
                          {item.status === "uploading" ? `Uploading… ${item.progress}%` : item.status === "error" ? item.error : formatSize(item.file.size)}
                        </span>
                        {item.status === "uploading" && (
                          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
                            <span className="block h-full rounded-full bg-lime transition-[width]" style={{ width: `${item.progress}%` }} />
                          </span>
                        )}
                      </span>
                      {item.status === "error" && (
                        <button
                          type="button"
                          aria-label={`Retry ${item.file.name}`}
                          onClick={() => void uploadStagedItem(item.localId, item.file)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-lime"
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => removeItem(item.localId)}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="card-cta-title">
              <button type="button" onClick={() => setCtaOpen((v) => !v)} className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted">
                <span id="card-cta-title">Add a button</span>
                <span>{ctaOpen ? "−" : "+"}</span>
              </button>
              {ctaOpen && (
                <div className="mt-2 space-y-2">
                  <label className="block">
                    <span className="text-xs font-medium text-muted">Label (max 24)</span>
                    <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value.slice(0, 24))} className="mt-1 h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text outline-none focus:border-blue-strong" placeholder="Join the Hackathon" />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">Link (https or internal path)</span>
                    <input value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} className="mt-1 h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text outline-none focus:border-blue-strong" placeholder="https://example.com or /c/..." />
                  </label>
                </div>
              )}
            </section>

            <p className="flex items-center gap-2 text-sm text-muted">
              <span className="text-lime">#</span>
              <span>Posting in # {assetName}</span>
            </p>

            {error && <p role="alert" className="rounded-lg border border-red-400/40 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-panel px-4 py-3">
            <button type="button" onClick={onClose} disabled={posting} className="rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface disabled:opacity-50">Cancel</button>
            {failedClientMsgId ? (
              <button type="button" onClick={() => void post(failedClientMsgId)} disabled={posting || uploadsBusy} className="rounded-lg bg-lime px-4 py-2 text-sm font-semibold text-bg hover:bg-lime-hover disabled:cursor-not-allowed disabled:opacity-50">
                {posting ? "Posting…" : "Retry posting"}
              </button>
            ) : (
              <button type="button" onClick={requestPost} disabled={!canPost} className="rounded-lg bg-lime px-4 py-2 text-sm font-semibold text-bg hover:bg-lime-hover disabled:cursor-not-allowed disabled:opacity-50">
                {posting ? "Posting…" : "Post card"}
              </button>
            )}
          </footer>
        </div>
      </div>
      {confirmAll && (
        <div className="flex min-h-0 flex-1 items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="card-notify-all-title">
          <section className="w-full max-w-[440px] rounded-2xl border border-border bg-panel p-5">
            <h2 id="card-notify-all-title" className="text-base font-semibold">Notify {memberCount} members?</h2>
            <p className="mt-2 text-sm text-muted">This card mentions everyone in this cluster. They will get a mention notification.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmAll(false)} className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface">Cancel</button>
              <button type="button" onClick={() => { setConfirmAll(false); void post(); }} className="rounded-lg bg-lime px-3 py-2 text-sm font-semibold text-bg hover:bg-lime-hover">Notify everyone</button>
            </div>
          </section>
        </div>
      )}
    </OverlayPortal>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, File, FileArchive, FileSpreadsheet, FileText, Highlighter, Paperclip, RotateCcw, Trash2, X } from "lucide-react";
import clsx from "clsx";
import type { AvatarReference, CardAttachment, CardTone } from "@square/shared";
import { api } from "@/lib/api";
import { ClientApiError } from "@/lib/api/errors";
import { friendlyErrorMessage } from "@/lib/errors";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { NotificationCardView, CARD_TONES } from "./NotificationCard";
import { MentionInput } from "./MentionInput";
import { MentionTextarea } from "./MentionTextarea";
import type { MessageItem } from "./MessageRow";
import { AssetIconPicker, ASSET_ICON_OPTIONS } from "@/features/assets/AssetKindIcon";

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

type Draft = { tone: CardTone; title: string; body: string; icon?: string | null; ctaLabel?: string | null; ctaUrl?: string | null };

function draftKey(assetId: string) {
  return `square:card-draft:${assetId}`;
}

function loadDraft(assetId: string): Draft {
  try {
    const raw = window.sessionStorage.getItem(draftKey(assetId));
    if (!raw) return { tone: "blue", title: "", body: "", icon: "megaphone" };
    const parsed = JSON.parse(raw) as Draft;
    return {
      tone: TONE_ORDER.includes(parsed.tone) ? parsed.tone : "blue",
      title: typeof parsed.title === "string" ? parsed.title : "",
      body: typeof parsed.body === "string" ? parsed.body : "",
      icon: typeof parsed.icon === "string" ? parsed.icon : "megaphone",
      ctaLabel: typeof parsed.ctaLabel === "string" ? parsed.ctaLabel : null,
      ctaUrl: typeof parsed.ctaUrl === "string" ? parsed.ctaUrl : null,
    };
  } catch {
    return { tone: "blue", title: "", body: "", icon: "megaphone" };
  }
}

function fileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (ext === "csv" || ext === "xls" || ext === "xlsx") return <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (ext === "zip") return <FileArchive className="h-4 w-4 shrink-0" aria-hidden="true" />;
  return <File className="h-4 w-4 shrink-0" aria-hidden="true" />;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function toCardIcon(key: string | null) {
  if (!key) return null;
  const option = ASSET_ICON_OPTIONS.find((item) => item.key === key);
  return option ? `lucide:${option.iconName}` : null;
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
  const initial = loadDraft(assetId);
  const [draft, setDraft] = useState<Draft>(() => initial);
  const [icon, setIcon] = useState<string>(() => initial.icon ?? "megaphone");
  const [ctaOpen, setCtaOpen] = useState(() => !!(initial.ctaLabel || initial.ctaUrl));
  const [ctaLabel, setCtaLabel] = useState<string>(() => initial.ctaLabel ?? "");
  const [ctaUrl, setCtaUrl] = useState<string>(() => initial.ctaUrl ?? "");
  const [items, setItems] = useState<StagedItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [failedClientMsgId, setFailedClientMsgId] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pointerHandledRef = useRef(false);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(draftKey(assetId), JSON.stringify({ ...draft, icon, ctaLabel, ctaUrl }));
    } catch {}
  }, [assetId, draft, icon, ctaLabel, ctaUrl]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setKeyboardInset(Math.max(0, window.innerHeight - (vv.offsetTop + vv.height)));
    vv.addEventListener("resize", update);
    update();
    return () => vv.removeEventListener("resize", update);
  }, []);

  const titleTrimmed = draft.title.trim();
  const bodyTrimmed = draft.body.trim();
  const valid =
    (titleTrimmed.length >= 1 || bodyTrimmed.length >= 1) &&
    titleTrimmed.length <= 60 &&
    bodyTrimmed.length <= 300 &&
    (bodyTrimmed.match(/\n/g)?.length ?? 0) <= 8;
  const uploadsBusy = items.some((i) => i.status === "uploading");
  const canPost = valid && !uploadsBusy && !posting;

  const previewAttachments = items
    .filter((i) => i.status === "done" && i.attachment)
    .map((i) => i.attachment!);

  const mentionsAll = MENTION_ALL_RE.test(draft.body);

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

  async function addFiles(files: FileList) {
    const next = [...items];
    for (const file of Array.from(files)) {
      if (next.length >= 4) break;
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
      const localId = `local-${Date.now()}-${Math.random()}`;
      next.push({ localId, file, status: "uploading", progress: 0 });
      void uploadStagedItem(localId, file);
    }
    setItems(next);
  }

  function removeItem(localId: string) {
    setItems((current) => current.filter((i) => i.localId !== localId));
  }

  async function post(clientMsgId?: string) {
    const id = clientMsgId ?? failedClientMsgId ?? undefined;
    setPosting(true);
    setError(null);
    const finalId = id ?? `cm-${Date.now()}`;
    try {
      const attachmentIds = items.filter((i) => i.status === "done" && i.attachment).map((i) => i.attachment!.id);
      const created = await api.createCard(assetId, {
        tone: draft.tone,
        title: titleTrimmed,
        body: bodyTrimmed,
        attachmentIds,
        clientMsgId: finalId,
        icon: toCardIcon(icon),
        ctaLabel: ctaLabel.trim() || null,
        ctaUrl: ctaUrl.trim() || null,
      });
      onPosted(finalId);
      onClose();
    } catch (postError) {
      setFailedClientMsgId(finalId);
      setError(postError instanceof ClientApiError ? postError.message : friendlyErrorMessage(postError, "Could not post card."));
    } finally {
      setPosting(false);
    }
  }

  function requestPost() {
    if (!valid) {
      setError("Add a title or message (up to 300 characters and 8 line breaks).");
      return;
    }
    if (mentionsAll && canUseAll) setConfirmAll(true);
    else void post();
  }

  function scrollFieldIntoView(target: HTMLElement | null) {
    if (!target) return;
    setTimeout(() => target.scrollIntoView({ block: "center", behavior: "smooth" }), 120);
  }

  const previewCard = (
    <NotificationCardView
      card={{
        tone: draft.tone,
        title: titleTrimmed || "Card title",
        body: bodyTrimmed || "Card text will appear here.",
        attachments: previewAttachments,
        icon: toCardIcon(icon),
        ctaLabel: ctaLabel.trim() || null,
        ctaUrl: ctaUrl.trim() || null,
      }}
      assetName={assetName}
      communityName={communityName}
      authorUsername={currentUsername}
      authorAvatar={currentAvatar}
      rank={currentRank}
      createdAt={new Date().toISOString()}
      reactions={[]}
      canReact={false}
      currentUsername={currentUsername}
      mentionsAll={mentionsAll}
    />
  );

  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-50 flex flex-col bg-bg" role="dialog" aria-modal="true" aria-label="New notification card">
        <header className="flex shrink-0 items-center gap-2 border-b border-[rgba(255,255,255,0.08)] bg-[#101410] px-3 py-2">
          <button type="button" onClick={onClose} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold">New notification card</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4"
            style={{ paddingBottom: `${96 + keyboardInset}px` }}
          >
            <section aria-labelledby="card-templates-title">
              <h3 id="card-templates-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Templates</h3>
              <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Card templates">
                <button type="button" onClick={() => { setDraft((d) => ({ ...d, tone: "blue", title: `Welcome to ${communityName || "this cluster"}`, body: "Say hello in #general and tell us what you are working on." })); setIcon("party"); }} className="inline-flex h-9 shrink-0 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-hi">Welcome</button>
                <button type="button" onClick={() => { setDraft((d) => ({ ...d, tone: "green", title: "New event", body: "" })); setIcon("calendar"); }} className="inline-flex h-9 shrink-0 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-hi">Event</button>
                <button type="button" onClick={() => { setDraft((d) => ({ ...d, tone: "orange", title: "Update", body: "" })); setIcon("refresh"); }} className="inline-flex h-9 shrink-0 items-center rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-hi">Update</button>
              </div>
              <p className="mt-1 text-xs text-muted">Templates only fill the fields. Check them, then post.</p>
            </section>

            <section aria-labelledby="card-title-title">
              <label className="block">
                <span className="flex items-center justify-between text-[13px] font-medium text-text">
                  <span>Title</span>
                  <span className="text-muted">{draft.title.length} / 60</span>
                </span>
                <div className="mt-1 flex items-center gap-2" onFocusCapture={(e) => scrollFieldIntoView(e.target as HTMLElement)}>
                  <MentionInput
                    value={draft.title}
                    onChange={(v) => setDraft((d) => ({ ...d, title: v.slice(0, 60) }))}
                    scope="asset"
                    roomId={assetId}
                    canAll={canUseAll}
                    onSubmit={() => {}}
                    placeholder="What is this card about?"
                    className="h-11 flex-1 rounded-[10px] border border-border bg-bg px-3 text-sm text-text outline-none focus:border-blue focus:ring-2 focus:ring-blue/20 md:h-10"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = draft.title.trim();
                      if (!v) return;
                      if (v.startsWith("*") && v.endsWith("*")) setDraft((d) => ({ ...d, title: v.slice(1, -1) }));
                      else setDraft((d) => ({ ...d, title: `*${v}*` }));
                    }}
                    className="flex h-11 items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3 text-xs font-medium text-text hover:bg-surface-hi md:h-10"
                    aria-label="Highlight"
                  >
                    <Highlighter className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </label>
            </section>

            <section aria-labelledby="card-text-title">
              <label className="block" onFocusCapture={(e) => scrollFieldIntoView(e.target as HTMLElement)}>
                <span className="flex items-center justify-between text-[13px] font-medium text-text">
                  <span>Text</span>
                  <span className="text-muted">{draft.body.length} / 300</span>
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
                  className="mt-1 w-full resize-none rounded-[10px] border border-border bg-bg px-3 py-2 text-sm text-text outline-none focus:border-blue focus:ring-2 focus:ring-blue/20"
                />
              </label>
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
                  className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-blue hover:bg-surface-hi"
                >
                  <span aria-hidden="true">@</span>all <span className="text-xs font-normal text-muted">Notify everyone</span>
                </button>
              )}
            </section>

            <section aria-labelledby="card-icon-colour-title">
              <h3 id="card-icon-colour-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Icon and colour</h3>
              <div className="flex flex-wrap items-center gap-3">
                <AssetIconPicker value={icon} onChange={(v) => setIcon(v ?? "megaphone")} />
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Card tone">
                  {TONE_ORDER.map((tone) => {
                    const selected = draft.tone === tone;
                    const accent = CARD_TONES[tone].accent;
                    return (
                      <button
                        key={tone}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={CARD_TONES[tone].label}
                        onClick={() => setDraft((d) => ({ ...d, tone }))}
                        className="inline-flex h-8 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors"
                        style={{
                          borderColor: selected ? accent : "#222c27",
                          background: selected ? `${accent}24` : "transparent",
                          color: "#F5F7F2",
                        }}
                      >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} aria-hidden="true" />
                        {CARD_TONES[tone].label === "Green" ? "Open" : CARD_TONES[tone].label === "Red" ? "Urgent" : CARD_TONES[tone].label === "Orange" ? "Heads up" : CARD_TONES[tone].label === "Blue" ? "Info" : "New"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <section aria-labelledby="card-attachments-title">
              <h3 id="card-attachments-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Attachments</h3>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center gap-1 rounded-[10px] border border-dashed border-border px-4 py-5 text-center hover:bg-surface"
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
                    <li key={item.localId} className="flex items-center gap-2 rounded-[10px] border border-border bg-bg px-3 py-2">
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
                            <span className="block h-full rounded-full bg-[#38C0FF] transition-[width]" style={{ width: `${item.progress}%` }} />
                          </span>
                        )}
                      </span>
                      {item.status === "error" && (
                        <button
                          type="button"
                          aria-label={`Retry ${item.file.name}`}
                          onClick={() => void uploadStagedItem(item.localId, item.file)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-[#38C0FF]"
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
                <div className="mt-2 space-y-2" onFocusCapture={(e) => scrollFieldIntoView(e.target as HTMLElement)}>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">Label (max 24)</span>
                    <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value.slice(0, 24))} onFocus={(e) => scrollFieldIntoView(e.currentTarget)} className="mt-1 h-11 w-full rounded-[10px] border border-border bg-bg px-3 text-sm text-text outline-none focus:border-blue focus:ring-2 focus:ring-blue/20 md:h-10" placeholder="Join the Hackathon" />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-muted">Link (https or internal path)</span>
                    <input value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} onFocus={(e) => scrollFieldIntoView(e.currentTarget)} className="mt-1 h-11 w-full rounded-[10px] border border-border bg-bg px-3 text-sm text-text outline-none focus:border-blue focus:ring-2 focus:ring-blue/20 md:h-10" placeholder="https://example.com or /c/..." />
                  </label>
                </div>
              )}
            </section>

            <p className="flex items-center gap-2 text-sm text-muted">
              <span className="text-[#B6FF3B]">#</span>
              <span>Posting in # {assetName}</span>
            </p>

            {error && <p role="alert" className="rounded-lg border border-red-400/40 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}

            <section aria-labelledby="card-preview-mobile-title" className="md:hidden">
              <h3 id="card-preview-mobile-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Preview</h3>
              <div className="rounded-[16px] bg-bg-2 p-3">{previewCard}</div>
            </section>
          </div>

          <aside className="hidden min-h-0 w-[420px] shrink-0 border-l border-border p-4 md:block">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Preview</h3>
            <div className="sticky top-4">{previewCard}</div>
          </aside>
        </div>

        <footer
          className="fixed bottom-0 left-0 right-0 z-60 flex items-center justify-end gap-2 border-t border-border bg-panel/80 px-4 py-3 backdrop-blur-md md:static md:z-auto"
          style={{ bottom: keyboardInset, pointerEvents: "auto" }}
        >
          <button type="button" onClick={onClose} disabled={posting} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-muted backdrop-blur-md transition hover:bg-white/10 disabled:opacity-50">Cancel</button>
          {failedClientMsgId ? (
            <button type="button" onPointerDown={(e) => { if (e.pointerType === "touch" || e.pointerType === "pen") { pointerHandledRef.current = true; void post(failedClientMsgId); } }} onClick={() => { if (pointerHandledRef.current) { pointerHandledRef.current = false; return; } void post(failedClientMsgId); }} disabled={posting || uploadsBusy} className="rounded-2xl border border-[#38C0FF]/40 bg-[#38C0FF]/20 px-4 py-2 text-sm font-semibold text-[#38C0FF] backdrop-blur-md transition hover:bg-[#38C0FF]/30 disabled:cursor-not-allowed disabled:opacity-50">
              {posting ? "Posting…" : "Retry posting"}
            </button>
          ) : (
            <button type="button" onPointerDown={(e) => { if (e.pointerType === "touch" || e.pointerType === "pen") { pointerHandledRef.current = true; requestPost(); } }} onClick={() => { if (pointerHandledRef.current) { pointerHandledRef.current = false; return; } requestPost(); }} disabled={posting || uploadsBusy} className="rounded-2xl border border-[#38C0FF]/40 bg-[#38C0FF]/20 px-4 py-2 text-sm font-semibold text-[#38C0FF] backdrop-blur-md transition hover:bg-[#38C0FF]/30 disabled:cursor-not-allowed disabled:opacity-50" style={{ touchAction: "manipulation" }}>
              {posting ? "Posting…" : "Post card"}
            </button>
          )}
        </footer>
      </div>
      {confirmAll && (
        <div className="flex min-h-0 flex-1 items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="card-notify-all-title">
          <section className="w-full max-w-[440px] rounded-2xl border border-border bg-panel p-5">
            <h2 id="card-notify-all-title" className="text-base font-semibold">Notify {memberCount} members?</h2>
            <p className="mt-2 text-sm text-muted">This card mentions everyone in this cluster. They will get a mention notification.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmAll(false)} className="rounded-lg border border-border px-3 py-2 text-sm text-muted hover:bg-surface">Cancel</button>
              <button type="button" onClick={() => { setConfirmAll(false); void post(); }} className="rounded-[10px] bg-[#38C0FF] px-3 py-2 text-sm font-semibold text-[#0B0D0B] hover:opacity-90">Notify everyone</button>
            </div>
          </section>
        </div>
      )}
    </OverlayPortal>
  );
}
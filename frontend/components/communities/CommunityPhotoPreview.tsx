"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { HexBadge } from "@/components/ui/redesign";
import {
  communityPhotoPassed,
  formatFileSize,
  inspectCommunityPhoto,
  type CommunityPhotoChecks,
} from "@/lib/community-photo";
import { UPLOAD_LIMITS } from "@/lib/upload";

const MAX_FILE_SIZE = UPLOAD_LIMITS.icon;

export function CommunityPhotoPreview({
  file,
  communityName,
  onCancel,
  onChooseAnother,
  onReplace,
  onUsePhoto,
  uploadOnConfirm = true,
}: {
  file: File;
  communityName: string;
  onCancel: () => void;
  onChooseAnother: () => void;
  onReplace: (file: File) => void;
  onUsePhoto: (file: File, onProgress: (percent: number) => void) => Promise<void>;
  uploadOnConfirm?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [objectUrl, setObjectUrl] = useState("");
  const [checks, setChecks] = useState<CommunityPhotoChecks | null>(null);
  const [checking, setChecking] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passed = checks ? communityPhotoPassed(checks) : false;
  const handlersRef = useRef({ onCancel, uploading });
  handlersRef.current = { onCancel, uploading };

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    setChecks(null);
    setChecking(true);
    setError(null);
    let active = true;
    void inspectCommunityPhoto(file, url).then((result) => {
      if (!active) return;
      setChecks(result);
      setChecking(false);
    });
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => dialogRef.current?.querySelector<HTMLElement>("button")?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!handlersRef.current.uploading) handlersRef.current.onCancel();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, []);

  async function confirmPhoto() {
    if (!passed || uploading || checking) return;
    if (!uploadOnConfirm) {
      await onUsePhoto(file, setProgress);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      await onUsePhoto(file, setProgress);
      setSuccess(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not upload this photo. Try again.");
    } finally {
      setUploading(false);
    }
  }

  function replaceFile(nextFile?: File) {
    if (!nextFile) return;
    setSuccess(false);
    onReplace(nextFile);
  }

  const rows = [
    {
      label: "Square",
      pass: checks?.isSquare,
      detail: checks ? `${checks.width} x ${checks.height}${checks.isSquare ? "" : " — must be square."}` : "Checking dimensions…",
    },
    {
      label: "At least 256 x 256",
      pass: checks?.isLargeEnough,
      detail: checks?.isLargeEnough ? "Meets minimum dimensions." : checks ? "Image must be at least 256 x 256." : "Checking dimensions…",
    },
    {
      label: "Image file type",
      pass: checks?.isSupportedType,
      detail: checks?.isSupportedType ? "PNG, JPG, or WebP." : "Use a PNG, JPG, or WebP image.",
    },
    {
      label: "File size",
      pass: checks?.isWithinFileSize,
      detail: `${formatFileSize(file.size)} of 2 MB`,
    },
    {
      label: "Maximum dimensions",
      pass: checks?.isWithinDimensions,
      detail: checks?.isWithinDimensions ? "Within 2048 x 2048 pixels." : "Image cannot exceed 2048 x 2048 pixels.",
    },
    {
      label: "Image can be opened",
      pass: checks?.isReadable,
      detail: checks?.isReadable ? "Image data is readable." : "This file is not a readable image.",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-0 md:items-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="community-photo-preview-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !uploading) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className="flex h-[100dvh] w-full flex-col overflow-hidden bg-bg-2 md:h-auto md:max-h-[90dvh] md:max-w-2xl md:rounded-2xl md:border md:border-border"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-4 md:px-6 md:pt-6">
          <button type="button" onClick={onCancel} disabled={uploading} className="rounded-lg p-2 text-muted hover:bg-surface hover:text-text disabled:opacity-50" aria-label="Back to photo selection">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /><path d="M9 12h12" /></svg>
          </button>
          <p className="text-xs text-muted">Photo overview</p>
          <button type="button" onClick={onCancel} disabled={uploading} className="rounded-lg p-2 text-muted hover:bg-surface hover:text-text disabled:opacity-50" aria-label="Close photo preview">×</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 md:px-6">
          <div className="mt-2">
            <h2 id="community-photo-preview-title" className="font-heading text-lg font-semibold">How it will look</h2>
            <p className="mt-1 text-xs text-muted">{communityName || "Your community"}</p>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <div className="mx-auto aspect-square w-full max-w-[260px] overflow-hidden rounded-xl border border-border bg-surface">
                {objectUrl && <img src={objectUrl} alt={`Preview of ${file.name}`} className="h-full w-full object-cover" />}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-xs text-muted" title={file.name}>{file.name}</span>
                <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading} className="shrink-0 rounded px-2 py-1 text-xs text-lime hover:bg-surface disabled:opacity-50">
                  Change
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label="Choose another community photo"
                  onChange={(event) => {
                    replaceFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </div>
            </div>

            <div className="min-w-0">
              <p className="mb-2 text-xs font-medium text-muted">Placement preview</p>
              <div className="grid gap-2 rounded-xl border border-border bg-surface p-3 sm:grid-cols-2 md:grid-cols-1">
                <div className="flex items-center gap-3">
                  <HexBadge label={communityName || "Community"} imageSrc={objectUrl} size={64} active />
                  <span className="text-xs text-muted">Community strip · 64px</span>
                </div>
                <div className="flex items-center gap-3">
                  <HexBadge label={communityName || "Community"} imageSrc={objectUrl} size={56} active />
                  <span className="text-xs text-muted">Mobile strip · 56px</span>
                </div>
                <div className="flex items-center gap-3">
                  <HexBadge label={communityName || "Community"} imageSrc={objectUrl} size={128} active />
                  <span className="text-xs text-muted">Explore / Home card · 128px</span>
                </div>
                <div className="flex flex-col items-start gap-2">
                  <HexBadge label={communityName || "Community"} imageSrc={objectUrl} size={256} active />
                  <span className="text-xs text-muted">Community header · 256px</span>
                </div>
              </div>
            </div>
          </div>

          <section className="mt-4" aria-labelledby="community-photo-checks-title">
            <h3 id="community-photo-checks-title" className="text-xs font-semibold">Photo checks</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2" aria-live="polite">
              {rows.map((row) => {
                const pass = row.pass === true;
                const fail = row.pass === false;
                return (
                  <li key={row.label} className={`flex min-w-0 items-start gap-2 rounded-lg border p-2 text-xs ${fail ? "border-red-500/40 bg-red-500/5 text-red-400" : pass ? "border-lime/30 bg-lime/5 text-lime" : "border-border text-muted"}`}>
                    <span aria-hidden="true" className="font-semibold">{pass ? "✓" : fail ? "×" : "…"}</span>
                    <span className="min-w-0">
                      <span className="block font-medium">{row.label}</span>
                      <span className="block text-current/80">{row.detail}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {error && <p role="alert" className="mt-3 text-xs text-red-400">{error}</p>}
          {success && <p role="status" className="mt-3 text-xs text-lime">Community photo updated.</p>}
          {uploading && <p role="status" aria-live="polite" className="mt-3 text-xs text-muted">Uploading photo… {progress}%</p>}
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-bg-2 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end md:px-6">
          {success ? (
            <Button type="button" onClick={onCancel}>Done</Button>
          ) : !passed && !checking ? (
            <Button type="button" onClick={onChooseAnother} disabled={uploading}>Choose another photo</Button>
          ) : (
            <>
              <Button type="button" variant="ghost" onClick={onChooseAnother} disabled={uploading}>Choose another</Button>
              <Button type="button" onClick={() => void confirmPhoto()} disabled={!passed || checking || uploading}>
                {uploading ? `Uploading… ${progress}%` : "Use this photo"}
              </Button>
            </>
          )}
          {file.size > MAX_FILE_SIZE && <span className="sr-only">The photo exceeds the 2 MB limit.</span>}
        </div>
      </div>
    </div>
  );
}

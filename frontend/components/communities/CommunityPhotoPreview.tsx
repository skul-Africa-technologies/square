"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { HexBadge } from "@/components/ui/redesign";
import {
  communityPhotoError,
  communityPhotoPassed,
  createCommunityPhotoCrop,
  formatFileSize,
  inspectCommunityPhoto,
  type CommunityPhotoChecks,
} from "@/lib/community-photo";
import { UPLOAD_LIMITS } from "@/lib/upload";
import { copy } from "@/lib/copy";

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
  const [previewError, setPreviewError] = useState<string | null>(null);
  const passed = checks !== null && objectUrl !== "" && communityPhotoPassed(checks);
  const photoError = error ?? (checks ? communityPhotoError(checks, file.size) : null) ?? previewError;
  const handlersRef = useRef({ onCancel, uploading });
  handlersRef.current = { onCancel, uploading };

  useEffect(() => {
    const sourceUrl = URL.createObjectURL(file);
    let previewUrl: string | null = null;
    setObjectUrl("");
    setChecks(null);
    setChecking(true);
    setError(null);
    setPreviewError(null);
    let active = true;
    void inspectCommunityPhoto(file, sourceUrl).then((result) => {
      if (!active) return;
      setChecks(result);
      setChecking(false);
    }).catch(() => {
      if (!active) return;
      setChecks({
        width: 0,
        height: 0,
        isLargeEnough: false,
        isSupportedType: false,
        isWithinFileSize: file.size <= MAX_FILE_SIZE,
        isReadable: false,
      });
      setChecking(false);
    });
    void createCommunityPhotoCrop(sourceUrl).then((previewBlob) => {
      if (!active) return;
      previewUrl = URL.createObjectURL(previewBlob);
      setObjectUrl(previewUrl);
    }).catch(() => {
      if (!active) return;
      setPreviewError("Could not prepare the photo preview. Choose another image.");
    });
    return () => {
      active = false;
      URL.revokeObjectURL(sourceUrl);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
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
        'button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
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

  const previewSizes = [
    { name: `${copy.unit.title} strip`, size: 64 },
    { name: "Header", size: 256 },
    { name: "Home card", size: 128 },
    { name: "Mobile strip", size: 56 },
  ];

  return (
    <OverlayPortal>
      <div
        className="flex min-h-0 flex-1 items-stretch justify-center"
        role="dialog"
        aria-modal="true"
        aria-labelledby="community-photo-preview-title"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !uploading) onCancel();
        }}
      >
        <div
          ref={dialogRef}
          className="flex min-h-0 w-full flex-col overflow-hidden bg-bg md:my-auto md:h-[min(90%,720px)] md:max-w-3xl md:rounded-2xl md:border md:border-border md:bg-bg-2"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2 md:px-6">
            <button type="button" onClick={onCancel} disabled={uploading} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text disabled:opacity-50" aria-label="Back to photo selection">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /><path d="M9 12h12" /></svg>
            </button>
            <div className="min-w-0 flex-1 text-center">
              <h2 id="community-photo-preview-title" className="font-heading text-base font-semibold">Photo overview</h2>
              <p className="truncate text-xs text-muted">{communityName || `Your ${copy.unit.name}`}</p>
            </div>
            <button type="button" onClick={onCancel} disabled={uploading} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text disabled:opacity-50" aria-label="Close photo preview">
              <span aria-hidden="true" className="text-xl leading-none">×</span>
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 md:px-6 md:py-4">
            <section aria-label="How the photo will look" className="rounded-xl border border-border bg-[#121a16] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-text">How it will look</h3>
              </div>
              <div className="flex items-center justify-between gap-1">
                {previewSizes.map(({ name, size }) => {
                  const scale = Math.min(1, 54 / size);
                  return (
                    <div key={name} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                      <div
                        role="img"
                        aria-label={`${name} preview of ${file.name}`}
                        className="flex h-[60px] w-full items-center justify-center overflow-hidden"
                      >
                        <span style={{ display: "block", width: size, height: size * 58 / 52, transform: `scale(${scale})`, flexShrink: 0 }}>
                          <HexBadge label={communityName || copy.unit.title} imageSrc={objectUrl || undefined} size={size} />
                        </span>
                      </div>
                      <span className="text-center text-[10px] leading-tight text-muted">{name} · {size}px</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-2 border-t border-border/70 pt-2">
                <span className="min-w-0 flex-1 truncate text-[11px] text-muted" title={file.name}>{file.name} · {formatFileSize(file.size)}</span>
                <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading} className="shrink-0 rounded px-2 py-1 text-xs font-medium text-lime hover:bg-surface disabled:opacity-50">
                  Change
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label={`Choose another ${copy.unit.name} photo`}
                  onChange={(event) => {
                    replaceFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </div>
              <p className="mt-2 text-[11px] text-muted">Use an image at least 256px on its shortest side; 512px or more looks best.</p>
              {checking && <p role="status" className="sr-only">Checking photo…</p>}
              {photoError && <p role="alert" className="mt-2 text-xs text-red-300">{photoError}</p>}
              {success && <p role="status" className="mt-2 text-xs text-lime">{copy.unit.photoUpdated}</p>}
              {uploading && <p role="status" aria-live="polite" className="mt-2 text-xs text-muted">Uploading photo… {progress}%</p>}
            </section>
          </div>

          <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-panel px-4 py-3 md:flex-row md:justify-end md:px-6">
            {success ? (
              <Button type="button" onClick={onCancel}>Done</Button>
            ) : (
              <>
                <Button type="button" variant="ghost" onClick={onChooseAnother} disabled={uploading}>Choose another</Button>
                <Button type="button" onClick={() => void confirmPhoto()} disabled={!passed || checking || uploading} className="min-w-[10rem]">
                  {uploading ? (
                    <>
                      <span aria-hidden="true" className="mr-2 h-3 w-3 animate-spin rounded-full border border-current border-t-transparent" />
                      Uploading…
                    </>
                  ) : "Use this photo"}
                </Button>
              </>
            )}
          </footer>
        </div>
      </div>
    </OverlayPortal>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { copy } from "@/lib/copy";
import { communityPhotoError, communityPhotoPassed, inspectCommunityPhoto } from "@/lib/community-photo";
import { validateUpload } from "@/lib/upload";
import type { CommunityDetail } from "@square/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/dropdown";
import { CommunityPhotoPreview } from "@/components/communities/CommunityPhotoPreview";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

const CATEGORIES = ["Web3", "Web2", "Design", "AI", "Robotics", "Writing", "Other"];

export function CreateCommunityModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [blurb, setBlurb] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [icon, setIcon] = useState<File | null>(null);
  const [previewIcon, setPreviewIcon] = useState<File | null>(null);
  const [banner, setBanner] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ kind: "icon" | "banner"; percent: number } | null>(null);
  const createdCommunity = useRef<CommunityDetail | null>(null);
  const uploadedImages = useRef(new Set<"icon" | "banner">());
  const first = useRef<HTMLInputElement>(null);
  const iconInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !previewIcon && !saving) onClose();
    };
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => first.current?.focus(), 20);
    return () => { document.removeEventListener("keydown", onKey); clearTimeout(t); };
  }, [open, onClose, previewIcon, saving]);

  if (!open) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError(`Give your ${copy.unit.name} a name.`); return; }
    if (icon) {
      const checks = await inspectCommunityPhoto(icon);
      if (!communityPhotoPassed(checks)) {
        setError(communityPhotoError(checks, icon.size) ?? `Choose a valid ${copy.unit.name} photo.`);
        return;
      }
    }
    if (banner) {
      const bad = validateUpload("banner", banner);
      if (bad) { setError(bad); return; }
    }
    setSaving(true);
    try {
      const detail = createdCommunity.current ?? await api.createCommunity({
        name: name.trim(),
        blurb: blurb.trim(),
        category,
      });
      createdCommunity.current = detail;
      for (const [kind, file] of [["icon", icon], ["banner", banner]] as const) {
        if (!file || uploadedImages.current.has(kind)) continue;
        setUploadStatus({ kind, percent: 0 });
        await api.uploadCommunityImage(detail.community.id, kind, file, (percent) => {
          setUploadStatus({ kind, percent });
        });
        uploadedImages.current.add(kind);
      }
      await qc.invalidateQueries({ queryKey: ["my-communities"] });
      router.push(`/c/${detail.community.slug}`);
      createdCommunity.current = null;
      uploadedImages.current.clear();
      setName("");
      setBlurb("");
      setCategory(CATEGORIES[0]);
      setIcon(null);
      setPreviewIcon(null);
      setBanner(null);
      onClose();
    } catch {
      setError(createdCommunity.current
        ? `The ${copy.unit.name} was created, but its image could not be uploaded. Try again to finish the upload.`
        : `Could not create the ${copy.unit.name}. Try again.`);
    } finally {
      setSaving(false);
      setUploadStatus(null);
    }
  }

  const imageInputs = (compact: boolean) => (
    <>
      <label className={compact
        ? "block text-[11px] font-medium text-muted uppercase tracking-wider mb-1"
        : "block text-xs text-muted"}
      >
        Icon <span className="text-muted/70">(optional, 5 MB max)</span>
        <input
          ref={iconInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={e => {
            const file = e.target.files?.[0];
            if (file) {
              setPreviewIcon(file);
            }
            setError(null);
            e.target.value = "";
          }}
          className={compact
            ? "mt-1 block w-full text-xs text-muted file:mr-2 file:rounded-lg file:border file:bg-surface file:px-2.5 file:py-1.5 file:text-xs file:text-text"
            : "mt-1 block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:text-text"}
        />
      </label>
      <p className="text-[11px] text-muted">
        PNG, JPG, or WebP. At least 256px on the shortest side. Up to 5 MB.
      </p>
      {icon && (
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="min-w-0 flex-1 truncate" title={icon.name}>{icon.name}</span>
          <button
            type="button"
            onClick={() => {
              setIcon(null);
              uploadedImages.current.delete("icon");
            }}
            className="shrink-0 rounded px-2 py-1 text-lime hover:bg-surface"
          >
            Remove
          </button>
        </div>
      )}
      <label className={compact
        ? "block text-[11px] font-medium text-muted uppercase tracking-wider mb-1"
        : "block text-xs text-muted"}
      >
        Banner <span className="text-muted/70">(optional, 4 MB max)</span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={e => {
            setBanner(e.target.files?.[0] ?? null);
            uploadedImages.current.delete("banner");
            setError(null);
          }}
          className={compact
            ? "mt-1 block w-full text-xs text-muted file:mr-2 file:rounded-lg file:border file:bg-surface file:px-2.5 file:py-1.5 file:text-xs file:text-text"
            : "mt-1 block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:text-text"}
        />
      </label>
    </>
  );

  return (
    <>
    <OverlayPortal>
    <div className="fixed inset-0 z-modal" role="dialog" aria-modal="true" aria-labelledby="create-community-title" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      {/* Sheet dropdown — mobile full-width bottom sheet */}
      <div className="fixed bottom-0 left-0 right-0 z-modal md:hidden">
        <form onSubmit={submit} className="rounded-t-[var(--sheet-radius)] border-t border-b border-border bg-bg-2 shadow-2xl p-6 sm:p-8 animate-in slide-in-from-bottom duration-300">
          <div className="flex items-center justify-between gap-3 mb-5">
            <h2 id="create-community-title" className="font-heading text-lg font-semibold">{copy.unit.createTitle}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="h-9 w-9 rounded-full bg-surface flex items-center justify-center text-muted hover:bg-surface-hi hover:text-text">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
          </div>
          <div className="space-y-5">
            <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1">
              {copy.unit.nameLabel}
            </label>
            <Input ref={first} value={name} onChange={e => { setName(e.target.value); setError(null); }} placeholder="e.g. Robotics Club" className="mt-1 w-full rounded-lg border bg-bg-2 px-3.5 py-3 text-sm text-text placeholder:text-muted focus:border-blue-strong focus:outline-none" maxLength={60} />
            <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1">
              Description <span className="text-muted/60 font-normal ml-1">(optional)</span>
            </label>
            <textarea value={blurb} onChange={e => setBlurb(e.target.value)} rows={3} maxLength={200} placeholder={`What is this ${copy.unit.name} about?`} className="mt-1 w-full rounded-lg border bg-bg-2 px-3.5 py-3 text-sm text-text placeholder:text-muted focus:border-blue-strong focus:outline-none resize-none" />
            <label className="block text-[11px] font-medium text-muted uppercase tracking-wider mb-1">
              Interest category
            </label>
            <Select
              aria-label="Interest category"
              value={category}
              options={CATEGORIES.map(c => ({ value: c, label: c }))}
              onChange={setCategory}
              className="mt-1 min-h-[46px] py-3"
            />
            {imageInputs(true)}
            {uploadStatus && <p className="text-[11px] text-muted" role="status" aria-live="polite">Uploading {uploadStatus.kind}… {uploadStatus.percent}%</p>}
            {error && <p className="text-[11px] text-red-400" role="alert">{error}</p>}
          </div>
          <div className="mt-7 flex flex-col gap-3">
            <button type="submit" disabled={saving} className="w-full h-11 rounded-lg bg-lime text-bg font-semibold text-sm flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-blue-strong focus:ring-offset-1 disabled:opacity-60">
              {saving ? uploadStatus ? `Uploading ${uploadStatus.kind}… ${uploadStatus.percent}%` : "Creating…" : copy.unit.create}
            </button>
            <button type="button" onClick={onClose} className="w-full h-10 rounded-lg border border-border/60 bg-transparent text-text font-medium text-sm hover:bg-surface-hi focus:outline-none focus:ring-2 focus:ring-blue-strong focus:ring-offset-1">
              Cancel
            </button>
          </div>
          <p className="mt-5 text-[10px] text-muted/80 text-center">A home for a club, class, or idea on campus.</p>
        </form>
      </div>
      {/* Desktop modal */}
      <div className="hidden md:flex items-center justify-center p-6 fixed inset-0 z-modal">
        <form onSubmit={submit} className="w-full max-w-md rounded-[20px] border border-border bg-bg-2 p-6 shadow-2xl animate-in fade-in zoom-in duration-200">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 id="create-community-title" className="font-heading text-lg font-semibold">{copy.unit.createTitle}</h2>
              <p className="mt-1 text-xs text-muted">A home for a club, class, or idea on campus.</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-text">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
          </div>
          <div className="space-y-4">
            <label className="block text-xs text-muted">
              {copy.unit.nameLabel}
              <Input ref={first} value={name} onChange={e => { setName(e.target.value); setError(null); }} placeholder="e.g. Robotics Club" className="mt-1" maxLength={60} />
            </label>
            <label className="block text-xs text-muted">
              Description <span className="text-muted/70">(optional)</span>
              <textarea value={blurb} onChange={e => setBlurb(e.target.value)} rows={3} maxLength={200} placeholder={`What is this ${copy.unit.name} about?`} className="mt-1 w-full resize-none rounded-lg border bg-bg-2 px-3 py-2.5 text-sm text-text placeholder:text-muted focus:border-blue-strong focus:outline-none" />
            </label>
            <label className="block text-xs text-muted">
              Interest category
              <Select
                aria-label="Interest category"
                value={category}
                options={CATEGORIES.map(c => ({ value: c, label: c }))}
                onChange={setCategory}
                className="mt-1"
              />
            </label>
            {imageInputs(false)}
            {uploadStatus && <p className="text-xs text-muted" role="status" aria-live="polite">Uploading {uploadStatus.kind}… {uploadStatus.percent}%</p>}
            {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? uploadStatus ? `Uploading ${uploadStatus.kind}… ${uploadStatus.percent}%` : "Creating…" : copy.unit.create}</Button>
          </div>
        </form>
      </div>
    </div>
    </OverlayPortal>
    {previewIcon && (
      <CommunityPhotoPreview
        file={previewIcon}
        communityName={name}
        uploadOnConfirm={false}
        onCancel={() => {
          setPreviewIcon(null);
        }}
        onChooseAnother={() => {
          setPreviewIcon(null);
          setIcon(null);
          window.setTimeout(() => iconInput.current?.click(), 0);
        }}
        onReplace={setPreviewIcon}
        onUsePhoto={async (file) => {
          setIcon(file);
          uploadedImages.current.delete("icon");
          setPreviewIcon(null);
        }}
      />
    )}
    </>
  );
}

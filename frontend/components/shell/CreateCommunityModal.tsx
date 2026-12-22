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
import { CommunityPhotoPreview } from "@/components/communities/CommunityPhotoPreview";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { GlassSurface } from "@/components/ui/GlassSurface";
import { ChevronLeft } from "lucide-react";

const CATEGORIES = ["Web3", "Web2", "Design", "AI", "Robotics", "Writing", "Other"];

export function CreateCommunityModal({ open, onClose, initialName, initialBlurb, initialCategory, template }: { open: boolean; onClose: () => void; initialName?: string; initialBlurb?: string; initialCategory?: string; template?: string; }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [name, setName] = useState(initialName ?? "");
  const [blurb, setBlurb] = useState(initialBlurb ?? "");
  const [category, setCategory] = useState(initialCategory ?? CATEGORIES[0]);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [icon, setIcon] = useState<File | null>(null);
  const [previewIcon, setPreviewIcon] = useState<File | null>(null);
  const [iconPreviewUrl, setIconPreviewUrl] = useState<string | null>(null);
  const [banner, setBanner] = useState<File | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ kind: "icon" | "banner"; percent: number } | null>(null);
  const createdCommunity = useRef<CommunityDetail | null>(null);
  const uploadedImages = useRef(new Set<"icon" | "banner">());
  const first = useRef<HTMLInputElement>(null);
  const blurbRef = useRef<HTMLTextAreaElement>(null);
  const iconInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName ?? "");
    setBlurb(initialBlurb ?? "");
    setCategory(initialCategory ?? CATEGORIES[0]);
    setIcon(null);
    setPreviewIcon(null);
    setBanner(null);
    setError(null);
    setSaving(false);
    setUploadStatus(null);
    setIconPreviewUrl(null);
    setBannerPreviewUrl(null);
    createdCommunity.current = null;
    uploadedImages.current.clear();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !previewIcon && !saving) {
        if (name.trim() || blurb.trim()) {
          if (!window.confirm("Discard your changes?")) return;
        }
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);

    // body scroll lock
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // autofocus desktop only
    const isDesktop = window.innerWidth >= 768;
    if (isDesktop) {
      const t = setTimeout(() => first.current?.focus(), 50);
      return () => { clearTimeout(t); document.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; };
    }
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; };
  }, [open, onClose, previewIcon, saving, initialName, initialBlurb, initialCategory]);

  // visualViewport handling for keyboard
  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      if (sheetRef.current) {
        sheetRef.current.style.height = `${vv.height}px`;
      }
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [open]);

  useEffect(() => {
    if (icon) {
      const url = URL.createObjectURL(icon);
      setIconPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setIconPreviewUrl(null);
  }, [icon]);

  useEffect(() => {
    if (banner) {
      const url = URL.createObjectURL(banner);
      setBannerPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setBannerPreviewUrl(null);
  }, [banner]);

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
      if (template === "study") {
        try { await api.createCommunityAsset(detail.community.slug, { name: "resources", kind: "list", category: "Resources", description: "Links, guides, and tools worth keeping.", permissions: { canRead: ["owner", "admin", "member"], canPost: ["owner", "admin", "member"], canPin: ["owner", "admin"] } }); } catch {}
      }
      if (template === "gaming") {
        try { await api.createCommunityAsset(detail.community.slug, { name: "squad-finder", kind: "chat", category: "Community", description: "Find teammates and plan matches.", permissions: { canRead: ["owner", "admin", "member"], canPost: ["owner", "admin", "member"], canPin: ["owner", "admin"] } }); } catch {}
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

  function moveNext(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      blurbRef.current?.focus();
    }
  }

  const hasTyped = name.trim().length > 0 || blurb.trim().length > 0;

  return (
    <>
    <OverlayPortal>
      {/* consolidated, visually hidden file inputs */}
      <div className="hidden" aria-hidden="true">
        <input ref={iconInput} type="file" accept="image/png,image/jpeg,image/webp" className="absolute h-0 w-0 opacity-0 overflow-hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) { setPreviewIcon(file); }
          setError(null);
          e.target.value = "";
        }} />
        <input ref={bannerInput} type="file" accept="image/png,image/jpeg,image/webp" className="absolute h-0 w-0 opacity-0 overflow-hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => {
          setBanner(e.target.files?.[0] ?? null);
          uploadedImages.current.delete("banner");
          setError(null);
          e.target.value = "";
        }} />
      </div>
      {/* invisible click-catcher, no scrim */}
      <div
        className="fixed inset-0 z-modal"
        onMouseDown={(e) => { if (e.target === e.currentTarget) { if (hasTyped && !window.confirm("Discard your changes?")) return; onClose(); } }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-community-title"
      >
        {/* Mobile sheet */}
        <div
          ref={sheetRef}
          className="md:hidden fixed bottom-0 left-0 right-0 z-modal flex flex-col"
          style={{ height: "100dvh" }}
        >
          <GlassSurface className="flex h-full flex-col rounded-t-[20px] border-b-0">
            <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[#222c27] px-4">
              <button type="button" onClick={() => { if (hasTyped && !window.confirm("Discard your changes?")) return; onClose(); }} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-xl text-[#F5F7F2]">
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <h2 id="create-community-title" className="font-heading text-lg font-semibold text-[#F5F7F2]">Create cluster</h2>
            </header>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
              <label className="block text-xs text-[#7f8c85]">
                Name
                <Input
                  ref={first}
                  value={name}
                  onChange={(e) => { setName(e.target.value); setError(null); }}
                  onKeyDown={moveNext}
                  placeholder="e.g. Robotics Club"
                  className="mt-1"
                  maxLength={60}
                />
                <span className="mt-1 block text-[11px] text-[#7f8c85] text-right">{name.length}/60</span>
              </label>
              <label className="block text-xs text-[#7f8c85]">
                Description <span className="text-[#7f8c85]/70">(optional)</span>
                <textarea
                  ref={blurbRef}
                  value={blurb}
                  onChange={(e) => setBlurb(e.target.value)}
                  rows={3}
                  maxLength={200}
                  placeholder="What is this cluster about?"
                  className="mt-1 w-full resize-none rounded-lg border border-[#222c27] bg-[#0B0D0B] px-3 py-2.5 text-sm text-[#F5F7F2] placeholder:text-[#7f8c85] focus:border-[#38c0ff] focus:outline-none"
                />
                <span className="mt-1 block text-[11px] text-[#7f8c85] text-right">{blurb.length}/200</span>
              </label>
              <div className="block text-xs text-[#7f8c85]">
                Interest category
                <button
                  type="button"
                  onClick={() => setCategoryOpen((v) => !v)}
                  className="mt-1 flex w-full items-center justify-between rounded-lg border border-[#222c27] bg-[#0B0D0B] px-3 py-2.5 text-sm text-[#F5F7F2]"
                >
                  <span>{category}</span>
                  <span className="text-[#7f8c85]">▾</span>
                </button>
                {categoryOpen && (
                  <GlassSurface className="mt-2 p-2">
                    <ul className="max-h-48 overflow-y-auto">
                      {CATEGORIES.map((c) => (
                        <li key={c}>
                          <button
                            type="button"
                            onClick={() => { setCategory(c); setCategoryOpen(false); }}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm ${category === c ? "bg-[#38c0ff]/15 text-[#38c0ff]" : "text-[#F5F7F2] hover:bg-[#18211c]"}`}
                          >
                            <span>{c}</span>
                            {category === c && <span>✓</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </GlassSurface>
                )}
              </div>

              {/* Icon upload tile */}
              <div className="block text-xs text-[#7f8c85]">
                Icon <span className="text-[#7f8c85]/70">(optional, 5 MB max)</span>
                <div className="mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => iconInput.current?.click()}
                    className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#222c27] bg-[#121a16]"
                    aria-label="Upload icon"
                  >
                    {iconPreviewUrl ? (
                      <img src={iconPreviewUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-2xl text-[#7f8c85]">+</span>
                    )}
                    <span className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full bg-[#38c0ff] text-[#0B0D0B] text-xs">+</span>
                  </button>
                  <div className="min-w-0 flex-1">
                    {icon ? (
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-xs text-[#F5F7F2]">{icon.name}</span>
                        <button type="button" onClick={() => { setIcon(null); uploadedImages.current.delete("icon"); }} className="shrink-0 text-xs text-[#38c0ff] hover:underline">Remove</button>
                        <button type="button" onClick={() => iconInput.current?.click()} className="shrink-0 text-xs text-[#38c0ff] hover:underline">Change</button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#7f8c85]">PNG, JPG or WebP, at least 256px, up to 5 MB.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Banner upload tile */}
              <div className="block text-xs text-[#7f8c85]">
                Banner <span className="text-[#7f8c85]/70">(optional, 4 MB max)</span>
                <button
                  type="button"
                  onClick={() => bannerInput.current?.click()}
                  className="mt-2 flex w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#222c27] bg-[#121a16]"
                  style={{ aspectRatio: "3 / 1" }}
                  aria-label="Upload banner"
                >
                  {bannerPreviewUrl ? (
                    <img src={bannerPreviewUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex flex-col items-center gap-1 text-[#7f8c85]">
                      <span className="text-2xl">+</span>
                      <span className="text-[11px]">Add a banner</span>
                    </span>
                  )}
                </button>
                {banner && (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs text-[#F5F7F2]">{banner.name}</span>
                    <button type="button" onClick={() => { setBanner(null); uploadedImages.current.delete("banner"); }} className="shrink-0 text-xs text-[#38c0ff] hover:underline">Remove</button>
                    <button type="button" onClick={() => bannerInput.current?.click()} className="shrink-0 text-xs text-[#38c0ff] hover:underline">Change</button>
                  </div>
                )}
                <p className="mt-1 text-[11px] text-[#7f8c85]">PNG, JPG or WebP, up to 4 MB.</p>
              </div>

              {/* Live mini preview */}
              <div className="rounded-xl border border-[#222c27] bg-[#121a16] overflow-hidden">
                {bannerPreviewUrl && (
                  <div className="aspect-[3/1] w-full overflow-hidden">
                    <img src={bannerPreviewUrl} alt="" className="h-full w-full object-cover" />
                  </div>
                )}
                <div className="flex items-center gap-2 p-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#18211c]">
                    {iconPreviewUrl ? <img src={iconPreviewUrl} alt="" className="h-full w-full object-cover" /> : <span className="text-xs text-[#7f8c85]">+</span>}
                  </div>
                  <span className="truncate text-sm font-semibold text-[#F5F7F2]">{name || "Your cluster"}</span>
                </div>
              </div>

              {uploadStatus && <p className="text-[11px] text-[#7f8c85]" role="status" aria-live="polite">Uploading {uploadStatus.kind}… {uploadStatus.percent}%</p>}
              {error && <p className="text-[11px] text-red-400" role="alert">{error}</p>}
            </div>
            <footer className="shrink-0 border-t border-[#222c27] px-4 py-3">
              <div className="flex gap-3">
                <button type="button" onClick={() => { if (hasTyped && !window.confirm("Discard your changes?")) return; onClose(); }} className="flex-1 h-11 rounded-[10px] border border-[#222c27] bg-[#18211c] text-sm font-medium text-[#F5F7F2]">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 h-11 rounded-[10px] bg-[#38c0ff] text-sm font-semibold text-[#0B0D0B] disabled:opacity-60">
                  {saving ? (uploadStatus ? `Uploading ${uploadStatus.kind}… ${uploadStatus.percent}%` : "Creating…") : "Create cluster"}
                </button>
              </div>
            </footer>
          </GlassSurface>
        </div>

        {/* Desktop panel */}
        <div className="hidden md:flex items-center justify-center p-6 fixed inset-0 z-modal">
          <GlassSurface className="w-full max-w-[520px] max-h-[90dvh] flex flex-col overflow-hidden">
            <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[#222c27] px-4">
              <button type="button" onClick={() => { if (hasTyped && !window.confirm("Discard your changes?")) return; onClose(); }} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-xl text-[#F5F7F2]">
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <h2 id="create-community-title" className="font-heading text-lg font-semibold text-[#F5F7F2]">Create cluster</h2>
            </header>
            <form onSubmit={submit} className="flex flex-1 min-h-0 flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
                <label className="block text-xs text-[#7f8c85]">
                  Name
                  <Input ref={first} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} onKeyDown={moveNext} placeholder="e.g. Robotics Club" className="mt-1" maxLength={60} />
                  <span className="mt-1 block text-[11px] text-[#7f8c85] text-right">{name.length}/60</span>
                </label>
                <label className="block text-xs text-[#7f8c85]">
                  Description <span className="text-[#7f8c85]/70">(optional)</span>
                  <textarea ref={blurbRef} value={blurb} onChange={(e) => setBlurb(e.target.value)} rows={3} maxLength={200} placeholder="What is this cluster about?" className="mt-1 w-full resize-none rounded-lg border border-[#222c27] bg-[#0B0D0B] px-3 py-2.5 text-sm text-[#F5F7F2] placeholder:text-[#7f8c85] focus:border-[#38c0ff] focus:outline-none" />
                  <span className="mt-1 block text-[11px] text-[#7f8c85] text-right">{blurb.length}/200</span>
                </label>
                <div className="block text-xs text-[#7f8c85]">
                  Interest category
                  <button type="button" onClick={() => setCategoryOpen((v) => !v)} className="mt-1 flex w-full items-center justify-between rounded-lg border border-[#222c27] bg-[#0B0D0B] px-3 py-2.5 text-sm text-[#F5F7F2]">
                    <span>{category}</span>
                    <span className="text-[#7f8c85]">▾</span>
                  </button>
                  {categoryOpen && (
                    <GlassSurface className="mt-2 p-2">
                      <ul className="max-h-48 overflow-y-auto">
                        {CATEGORIES.map((c) => (
                          <li key={c}>
                            <button type="button" onClick={() => { setCategory(c); setCategoryOpen(false); }} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm ${category === c ? "bg-[#38c0ff]/15 text-[#38c0ff]" : "text-[#F5F7F2] hover:bg-[#18211c]"}`}>
                              <span>{c}</span>
                              {category === c && <span>✓</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </GlassSurface>
                  )}
                </div>

                <div className="block text-xs text-[#7f8c85]">
                  Icon <span className="text-[#7f8c85]/70">(optional, 5 MB max)</span>
                  <div className="mt-2 flex items-center gap-3">
                    <button type="button" onClick={() => iconInput.current?.click()} className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#222c27] bg-[#121a16]" aria-label="Upload icon">
                      {iconPreviewUrl ? <img src={iconPreviewUrl} alt="" className="h-full w-full object-cover" /> : <span className="text-2xl text-[#7f8c85]">+</span>}
                      <span className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full bg-[#38c0ff] text-[#0B0D0B] text-xs">+</span>
                    </button>
                    <div className="min-w-0 flex-1">
                      {icon ? (
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-xs text-[#F5F7F2]">{icon.name}</span>
                          <button type="button" onClick={() => { setIcon(null); uploadedImages.current.delete("icon"); }} className="shrink-0 text-xs text-[#38c0ff] hover:underline">Remove</button>
                          <button type="button" onClick={() => iconInput.current?.click()} className="shrink-0 text-xs text-[#38c0ff] hover:underline">Change</button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#7f8c85]">PNG, JPG or WebP, at least 256px, up to 5 MB.</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="block text-xs text-[#7f8c85]">
                  Banner <span className="text-[#7f8c85]/70">(optional, 4 MB max)</span>
                  <button type="button" onClick={() => bannerInput.current?.click()} className="mt-2 flex w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#222c27] bg-[#121a16]" style={{ aspectRatio: "3 / 1" }} aria-label="Upload banner">
                    {bannerPreviewUrl ? <img src={bannerPreviewUrl} alt="" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-[#7f8c85]"><span className="text-2xl">+</span><span className="text-[11px]">Add a banner</span></span>}
                  </button>
                  {banner && (
                    <div className="mt-2 flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-xs text-[#F5F7F2]">{banner.name}</span>
                      <button type="button" onClick={() => { setBanner(null); uploadedImages.current.delete("banner"); }} className="shrink-0 text-xs text-[#38c0ff] hover:underline">Remove</button>
                      <button type="button" onClick={() => bannerInput.current?.click()} className="shrink-0 text-xs text-[#38c0ff] hover:underline">Change</button>
                    </div>
                  )}
                  <p className="mt-1 text-[11px] text-[#7f8c85]">PNG, JPG or WebP, up to 4 MB.</p>
                </div>

                <div className="rounded-xl border border-[#222c27] bg-[#121a16] overflow-hidden">
                  {bannerPreviewUrl && (
                    <div className="aspect-[3/1] w-full overflow-hidden">
                      <img src={bannerPreviewUrl} alt="" className="h-full w-full object-cover" />
                    </div>
                  )}
                  <div className="flex items-center gap-2 p-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#18211c]">
                      {iconPreviewUrl ? <img src={iconPreviewUrl} alt="" className="h-full w-full object-cover" /> : <span className="text-xs text-[#7f8c85]">+</span>}
                    </div>
                    <span className="truncate text-sm font-semibold text-[#F5F7F2]">{name || "Your cluster"}</span>
                  </div>
                </div>

                {uploadStatus && <p className="text-[11px] text-[#7f8c85]" role="status" aria-live="polite">Uploading {uploadStatus.kind}… {uploadStatus.percent}%</p>}
                {error && <p className="text-[11px] text-red-400" role="alert">{error}</p>}
              </div>
              <footer className="shrink-0 border-t border-[#222c27] px-4 py-3">
                <div className="flex gap-3">
                  <button type="button" onClick={() => { if (hasTyped && !window.confirm("Discard your changes?")) return; onClose(); }} className="flex-1 h-11 rounded-[10px] border border-[#222c27] bg-[#18211c] text-sm font-medium text-[#F5F7F2]">Cancel</button>
                  <button type="submit" disabled={saving} className="flex-1 h-11 rounded-[10px] bg-[#38c0ff] text-sm font-semibold text-[#0B0D0B] disabled:opacity-60">
                    {saving ? (uploadStatus ? `Uploading ${uploadStatus.kind}… ${uploadStatus.percent}%` : "Creating…") : "Create cluster"}
                  </button>
                </div>
              </footer>
            </form>
          </GlassSurface>
        </div>
      </div>
    </OverlayPortal>
    {previewIcon && (
      <CommunityPhotoPreview
        file={previewIcon}
        communityName={name}
        uploadOnConfirm={false}
        onCancel={() => setPreviewIcon(null)}
        onChooseAnother={() => { setPreviewIcon(null); setIcon(null); window.setTimeout(() => iconInput.current?.click(), 0); }}
        onReplace={setPreviewIcon}
        onUsePhoto={async (file) => { setIcon(file); uploadedImages.current.delete("icon"); setPreviewIcon(null); }}
      />
    )}
    </>
  );
}
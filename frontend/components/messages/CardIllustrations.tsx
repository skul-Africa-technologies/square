"use client";

import React, { useEffect, useState } from "react";

export type CardArtKey = "welcome" | "event" | "update" | "announcement" | "code" | "alert" | "hero" | null;

const MANIFEST_URL = "/card-art/manifest.json";

let manifestCache: Record<string, string> | null = null;
let manifestPromise: Promise<Record<string, string>> | null = null;

function loadManifest(): Promise<Record<string, string>> {
  if (manifestCache) return Promise.resolve(manifestCache);
  if (manifestPromise) return manifestPromise;
  manifestPromise = fetch(MANIFEST_URL, { cache: "force-cache" })
    .then((r) => (r.ok ? r.json() : {}))
    .then((j) => {
      manifestCache = (j && typeof j === "object" ? j : {}) as Record<string, string>;
      return manifestCache;
    })
    .catch(() => {
      manifestCache = {};
      return manifestCache;
    });
  return manifestPromise;
}

export function useCardArtManifest() {
  const [m, setM] = useState<Record<string, string>>(manifestCache ?? {});
  useEffect(() => {
    let alive = true;
    loadManifest().then((mm) => {
      if (alive) setM(mm);
    });
    return () => {
      alive = false;
    };
  }, []);
  return m;
}

function DropInArt({ artKey, alt }: { artKey: string; alt: string }) {
  const manifest = useCardArtManifest();
  const file = manifest[artKey];
  if (!file) return null;
  return (
    <img
      src={`/card-art/${file}`}
      alt={alt}
      width={640}
      height={640}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-contain"
    />
  );
}

// ---- SVG illustrations (neon lime / tone accent line-and-fill) ----
const svgWrap = (children: React.ReactNode) => (
  <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
    <defs>
      <radialGradient id="glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="currentColor" stopOpacity="0.35" />
        <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle cx="60" cy="60" r="52" fill="url(#glow)" />
    {children}
  </svg>
);

export function WelcomeArt() {
  return svgWrap(
    <>
      <rect x="30" y="30" width="60" height="60" rx="14" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M48 72 L60 44 L72 72" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="60" cy="40" r="6" fill="currentColor" />
    </>
  );
}
export function EventArt() {
  return svgWrap(
    <>
      <rect x="28" y="34" width="64" height="56" rx="10" fill="none" stroke="currentColor" strokeWidth="3" />
      <line x1="28" y1="50" x2="92" y2="50" stroke="currentColor" strokeWidth="3" />
      <circle cx="46" cy="72" r="4" fill="currentColor" />
      <circle cx="74" cy="72" r="4" fill="currentColor" />
      <path d="M60 62 L60 82 M52 74 L68 74" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </>
  );
}
export function UpdateArt() {
  return svgWrap(
    <>
      <rect x="24" y="38" width="72" height="48" rx="8" fill="none" stroke="currentColor" strokeWidth="3" />
      <text x="60" y="68" textAnchor="middle" fontSize="18" fill="currentColor" fontFamily="monospace">&lt;/&gt;</text>
    </>
  );
}
export function AnnouncementArt() {
  return svgWrap(
    <>
      <path d="M30 78 L30 48 L78 34 L78 92 Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <path d="M78 52 Q96 63 78 74" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="38" cy="86" r="6" fill="currentColor" />
    </>
  );
}
export function CodeArt() {
  return svgWrap(
    <>
      <text x="60" y="72" textAnchor="middle" fontSize="26" fill="currentColor" fontFamily="monospace">&lt;/&gt;</text>
      <rect x="24" y="34" width="72" height="52" rx="8" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.5" />
    </>
  );
}
export function AlertArt() {
  return svgWrap(
    <>
      <path d="M60 28 L96 92 L24 92 Z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <line x1="60" y1="52" x2="60" y2="72" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx="60" cy="82" r="3" fill="currentColor" />
    </>
  );
}

const ART_MAP: Record<string, React.ComponentType> = {
  welcome: WelcomeArt,
  event: EventArt,
  update: UpdateArt,
  announcement: AnnouncementArt,
  code: CodeArt,
  alert: AlertArt,
};

export function CardArt({ artKey, toneAccent }: { artKey: string | null | undefined; toneAccent: string }) {
  const key = (artKey || "announcement").toLowerCase();
  // drop-in replacement
  const manifest = useCardArtManifest();
  if (manifest[key]) {
    return <DropInArt artKey={key} alt={`${key} illustration`} />;
  }
  const Comp = ART_MAP[key] ?? ART_MAP.announcement;
  return <div style={{ color: toneAccent }} className="h-full w-full">{Comp ? <Comp /> : null}</div>;
}

export function defaultArtFor(tone: string, template?: string): string {
  const t = (template || "").toLowerCase();
  if (t.includes("welcome")) return "welcome";
  if (t.includes("event")) return "event";
  if (t.includes("update")) return "update";
  if (tone === "red" || tone === "urgent") return "alert";
  return "announcement";
}
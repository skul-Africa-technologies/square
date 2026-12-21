"use client";

import Image from "next/image";
import Link from "next/link";
import clsx from "clsx";
import { ButtonHTMLAttributes, ReactNode, useEffect, useRef, useState } from "react";
import { UserRound } from "lucide-react";
import { Badge } from "./badge";
import { Select } from "./dropdown";
import { getAvatar, type AvatarReference } from "@square/shared";
import { copy } from "@/lib/copy";

const CLUSTER_ICON_VARIANT_WIDTHS = [96, 128, 192, 256, 512];

function clusterIconUrl(imageSrc: string, width: number): string {
  const marker = "/upload/";
  const uploadIndex = imageSrc.indexOf(marker);
  if (uploadIndex < 0) return imageSrc;
  const prefix = imageSrc.slice(0, uploadIndex + marker.length);
  const path = imageSrc.slice(uploadIndex + marker.length);
  const [firstSegment, ...remainingSegments] = path.split("/");
  if (!firstSegment?.split(",").some((part) => /^(?:c_|w_|h_|f_|q_)/.test(part))) {
    return imageSrc;
  }
  return `${prefix}f_auto,q_auto:good,c_fill,g_auto,w_${width},h_${width}/${remainingSegments.join("/")}`;
}

function clusterIconSrcSet(imageSrc: string): string {
  return CLUSTER_ICON_VARIANT_WIDTHS.map((width) => `${clusterIconUrl(imageSrc, width)} ${width}w`).join(", ");
}

export function ClusterIcon({
  label,
  initials,
  imageSrc,
  loading = "lazy",
  className,
  size = 52,
}: {
  label: string;
  initials?: string;
  imageSrc?: string;
  loading?: "lazy" | "eager";
  className?: string;
  size?: number;
}) {
  const trimmedSrc = imageSrc?.trim() || undefined;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = trimmedSrc !== undefined && failedSrc !== trimmedSrc;
  const radius = Math.max(4, Math.round(size * 0.27));
  const srcSet = showImage ? clusterIconSrcSet(trimmedSrc) : undefined;
  return (
    <span
      className={clsx("relative inline-grid shrink-0 place-items-center overflow-hidden", className)}
      style={{ width: size, height: size, borderRadius: radius, background: "var(--surface)" }}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={trimmedSrc}
          srcSet={srcSet}
          sizes={`${size}px`}
          alt=""
          aria-hidden="true"
          width={size}
          height={size}
          loading={loading}
          decoding="async"
          draggable={false}
          onError={() => setFailedSrc(trimmedSrc ?? null)}
          className="block h-full w-full object-cover"
          style={{ borderRadius: radius }}
        />
      ) : (
        <span
          className="font-heading font-bold text-lime"
          style={{ fontSize: Math.max(10, Math.round(size * 0.36)), lineHeight: 1 }}
        >
          {initials || ""}
        </span>
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function HexBadge({
  label,
  initials,
  imageSrc,
  active = false,
  unread = 0,
  className,
  size = 52,
}: {
  label: string;
  initials?: string;
  imageSrc?: string;
  active?: boolean;
  unread?: number;
  className?: string;
  size?: number;
}) {
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size * 58 / 52 }}>
      <ClusterIcon
        label={label}
        initials={initials}
        imageSrc={imageSrc}
        className={className}
        size={Math.round(size * 0.76)}
      />
      <span className="sr-only">{active && !imageSrc ? ", active" : ""}{unread ? `, ${unread} unread` : ""}</span>
    </span>
  );
}

export function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return <Badge unread={count} mentions={0} className={className} />;
}

export function Avatar({
  avatar,
  alt,
  size = 40,
  imageSize,
  online,
  priority = false,
  shape,
  className,
  surfaceColor,
  selected = false,
  locked = false,
  initials,
}: {
  avatar?: AvatarReference | string | null;
  alt?: string;
  size?: number;
  imageSize?: "small" | "thumb" | "display";
  online?: boolean;
  shape?: "rounded" | "circle";
  priority?: boolean;
  className?: string;
  surfaceColor?: string;
  selected?: boolean;
  locked?: boolean;
  initials?: string;
}) {
  const avatarId = typeof avatar === "string" ? avatar : avatar?.id;
  const definition = avatarId ? getAvatar(avatarId) : undefined;
  const bg = surfaceColor ?? definition?.bg ?? "#101410";
  const isRemote = typeof avatar === "object" && !!avatar?.url;
  const isGenerated = !!definition?.imagePath;

  let smallSrc: string | undefined;
  let largeSrc: string | undefined;
  if (definition && isGenerated && avatarId) {
    const [folder, ...rest] = avatarId.split("/");
    const base = rest.join("/");
    smallSrc = `/avatars/${folder}/256/${base}.webp`;
    largeSrc = `/avatars/${folder}/512/${base}.webp`;
  }

  const remoteSrc = isRemote
    ? avatar!.url!.replace(
        /\/upload\/[^/]+\//,
        `/upload/f_auto,q_auto,c_fit,w_${size <= 64 ? 64 : 512},h_${size <= 64 ? 64 : 512}/`
      )
    : undefined;

  let src: string | undefined;
  let srcSet: string | undefined;
  if (definition) {
    if (isGenerated) {
      const useLarge = imageSize === "display" || (!imageSize && size > 64);
      src = useLarge ? largeSrc : smallSrc;
      srcSet = `${smallSrc} 256w, ${largeSrc} 512w`;
    } else {
      const requestedSize = imageSize ?? (size > 256 ? "display" : size > 64 ? "thumb" : "small");
      src = `/avatars/${requestedSize}/${avatarId}.webp`;
      srcSet = undefined;
    }
    if (remoteSrc) src = remoteSrc;
  } else {
    src = remoteSrc;
  }
  const sizesAttr = `${size}px`;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setFailedSrc(null);
    setTimedOut(false);
    if (!src) return;
    const timer = setTimeout(() => {
      const img = imgRef.current;
      if (!img || !img.complete || img.naturalWidth === 0) {
        setTimedOut(true);
        if (process.env.NODE_ENV === "development") {
          // eslint-disable-next-line no-console
          console.warn(`[Avatar] failed to load: ${avatarId ?? "unknown"}`);
        }
      }
    }, 3000);
    return () => clearTimeout(timer);
  }, [src, avatarId]);

  const showImage = !!src && failedSrc !== src && !timedOut;
  const letter = (initials ?? alt ?? definition?.name ?? avatarId ?? "U").trim().charAt(0).toUpperCase();
  return (
    <span
      className={clsx("relative inline-block shrink-0 overflow-hidden rounded-full", className)}
      style={{
        width: size,
        height: size,
        background: bg,
        boxShadow: selected ? "0 0 0 2px #38c0ff" : undefined,
      }}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={src}
          srcSet={srcSet}
          sizes={srcSet ? sizesAttr : undefined}
          alt={alt ?? `${definition?.name ?? avatarId ?? "User"} avatar`}
          onError={() => {
            setFailedSrc(src ?? null);
            if (process.env.NODE_ENV === "development") {
              // eslint-disable-next-line no-console
              console.warn(`[Avatar] failed to load: ${avatarId ?? "unknown"}`);
            }
          }}
          width={size}
          height={size}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          draggable={false}
          className="block h-full w-full object-cover"
          style={{ objectPosition: "center top" }}
        />
      ) : (
        <span
          aria-label={alt ?? "No avatar selected"}
          role="img"
          className="grid h-full w-full place-items-center font-heading text-[var(--text)]"
          style={{ background: bg, fontSize: Math.max(10, Math.round(size * 0.42)), fontFamily: "Space Grotesk, var(--font-heading), sans-serif" }}
        >
          {letter}
        </span>
      )}
      {online !== undefined && (
        <span
          aria-label={online ? "Online" : "Offline"}
          className="absolute bottom-[-1px] right-[-1px] h-[11px] w-[11px] rounded-full border-2"
          style={{ background: online ? "var(--blue)" : "var(--offline)", borderColor: "var(--panel)" }}
        />
      )}
      {locked && (
        <span className="absolute bottom-0 right-0 grid h-5 w-5 place-items-center rounded-full bg-[#121a16] text-[#7f8c85]" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
        </span>
      )}
    </span>
  );
}

export function RobotAvatar({
  id,
  pictureUrl,
  avatar,
  size = 40,
  online,
  className,
  surfaceColor,
}: {
  id: string;
  pictureUrl?: string | null;
  avatar?: AvatarReference | string | null;
  size?: number;
  online?: boolean;
  className?: string;
  surfaceColor?: string;
}) {
  let resolved = avatar;
  if (!resolved && typeof pictureUrl === "string") {
    const match = pictureUrl.match(/\/avatars\/(?:[^/]+\/)?([^/]+)\.webp(?:$|\?)/);
    if (match) resolved = match[1];
  }
  return (
    <Avatar
      avatar={resolved ?? pictureUrl}
      alt=""
      size={size}
      online={online}
      className={className}
      surfaceColor={surfaceColor}
    />
  );
}

function hashId(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

function RobotGlyph({ id, size }: { id: string; size: number }) {
  const style = hashId(id) % 6;
  const color = hashId(id) % 2 === 0 ? "var(--green)" : "var(--blue)";
  const eyes: ReactNode =
    style === 0 ? (
      <path d="M15 19q2.5-4 5 0M21 19q2.5-4 5 0" stroke={color} strokeWidth="1.8" fill="none" strokeLinecap="round" />
    ) : style === 1 ? (
      <><rect x="16" y="15.5" width="2.6" height="6" rx="1.3" fill={color}/><rect x="22.4" y="15.5" width="2.6" height="6" rx="1.3" fill={color}/></>
    ) : style === 2 ? (
      <><circle cx="17" cy="18.5" r="2" fill={color}/><circle cx="24" cy="18.5" r="2" fill={color}/></>
    ) : style === 3 ? (
      <path d="M15 15.5l4 3-4 3M26 15.5l-4 3 4 3" stroke={color} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    ) : style === 4 ? (
      <path d="M14 18.5h13" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
    ) : (
      <><path d="M15 19q2.5-4 5 0" stroke={color} strokeWidth="1.8" fill="none" strokeLinecap="round"/><circle cx="24.5" cy="18" r="2.2" fill={color}/></>
    );

  return (
    <svg viewBox="0 0 41 41" aria-hidden="true" style={{ width: size, height: size }}>
      <rect width="41" height="41" rx="12" fill="var(--raised)" />
      {style === 2 && <path d="M9 14L8 4l8 5zM32 14l1-10-8 5z" fill="#e8ecef" />}
      {style === 3 && <><path d="M20.5 8V3" stroke="#e8ecef" strokeWidth="1.5"/><circle cx="20.5" cy="2.5" r="1.8" fill={color}/></>}
      <path d="M6 41c0-9 6-12 14.5-12S35 32 35 41z" fill="#e8ecef" />
      <rect x="9" y="7" width="23" height="21" rx="9.5" fill="#e8ecef" />
      <rect x="12" y="12" width="17" height="12" rx="6" fill="var(--bg)" />
      {eyes}
    </svg>
  );
}

export function AngleButton({
  as = "button",
  href,
  children,
  secondary = false,
  className,
  small = false,
  ...props
}: {
  as?: "button" | "link";
  href?: string;
  children: ReactNode;
  secondary?: boolean;
  small?: boolean;
  className?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">) {
  const cut = small ? 6 : 10;
  const classes = clsx(
    "inline-flex min-h-10 items-center justify-center font-bold outline-none transition-opacity disabled:cursor-not-allowed disabled:opacity-50",
    small ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm",
    secondary ? "bg-[var(--blue-deep)] text-[var(--blue)]" : "bg-[var(--green)] text-[var(--bg)]",
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]",
    className,
  );
  const style = { clipPath: `polygon(${cut}px 0, calc(100% - ${cut}px) 0, 100% ${cut}px, 100% calc(100% - ${cut}px), calc(100% - ${cut}px) 100%, ${cut}px 100%, 0 calc(100% - ${cut}px), 0 ${cut}px)` };
  if (as === "link" && href) return <Link href={href} prefetch={false} className={classes} style={style}>{children}</Link>;
  return <button className={classes} style={style} {...props}>{children}</button>;
}

export function CurvedPanel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx("overflow-hidden rounded-tl-[26px] border-l-[1.5px] border-t-[1.5px]", className)} style={{ borderColor: "var(--blue)", background: "var(--panel)" }}>
      {children}
    </div>
  );
}

export function FilterMenu({
  value,
  options,
  onChange,
  className,
}: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <Select
      aria-label={`${copy.unit.title} category`}
      value={value}
      options={options.map((option) => ({ value: option, label: option }))}
      onChange={onChange}
      leadingIcon={<RobotGlyph id="filter" size={20} />}
      className={clsx("w-auto rounded-[12px] px-3 text-xs", className)}
    />
  );
}


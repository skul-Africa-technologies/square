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

export const HEX_POINTS = "26,3 49,16 49,42 26,55 3,42 3,16";

function communityIconUrlForSize(imageSrc: string, size: number): string {
  const marker = "/upload/";
  const uploadIndex = imageSrc.indexOf(marker);
  if (uploadIndex < 0) return imageSrc;

  const prefix = imageSrc.slice(0, uploadIndex + marker.length);
  const path = imageSrc.slice(uploadIndex + marker.length);
  const [firstSegment, ...remainingSegments] = path.split("/");
  if (!firstSegment?.split(",").some((part) => /^(?:c_|w_|h_|f_|q_)/.test(part))) {
    return imageSrc;
  }
  return `${prefix}c_fill,g_center,w_${size},h_${size},f_webp,q_auto/${remainingSegments.join("/")}`;
}

export function unreadRatio(unread: number) {
  if (unread <= 0) return 0;
  return Math.max(0.12, Math.min(1, unread / 20));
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
  const ratio = unreadRatio(unread);
  const dash = Math.round(159 * ratio);
  const sizedImageSrc = imageSrc ? communityIconUrlForSize(imageSrc, size) : undefined;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = sizedImageSrc !== undefined && failedSrc !== sizedImageSrc;
  return (
    <span className={clsx("relative inline-grid shrink-0 place-items-center", className)} style={{ width: size, height: size * 58 / 52 }}>
      <svg viewBox="0 0 52 58" aria-hidden="true" className="absolute inset-0 h-full w-full">
        {ratio > 0 ? (
          <polygon points={HEX_POINTS} fill="none" stroke="var(--blue)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={`${dash} 159`} />
        ) : (
          <polygon points={HEX_POINTS} fill="none" stroke="var(--line)" strokeWidth="1.5" strokeLinejoin="round" />
        )}
        <polygon
          points={HEX_POINTS}
          fill={active && !imageSrc ? "var(--green)" : "#151d19"}
          stroke={active && !imageSrc ? "var(--green)" : "#2c3832"}
          strokeWidth="1.5"
          strokeLinejoin="round"
          transform="translate(26 29) scale(.76) translate(-26 -29)"
        />
      </svg>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={sizedImageSrc}
          alt=""
          aria-hidden="true"
          onError={() => setFailedSrc(sizedImageSrc ?? null)}
          className="relative z-component h-[76%] w-[76%] object-cover"
          style={{ clipPath: "polygon(50% 5.2%, 94.2% 27.6%, 94.2% 72.4%, 50% 94.8%, 5.8% 72.4%, 5.8% 27.6%)" }}
        />
      ) : (
        <span className={clsx("relative z-component text-[12px] font-bold", active ? "text-[var(--bg)]" : "text-[var(--green)]")}>
          {initials || ""}
        </span>
      )}
      <span className="sr-only">{label}{unread ? `, ${unread} unread` : ""}</span>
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
  shape = "rounded",
  className,
  surfaceColor,
}: {
  avatar?: AvatarReference | string | null;
  alt?: string;
  size?: number;
  imageSize?: "small" | "thumb" | "display";
  online?: boolean;
  priority?: boolean;
  shape?: "rounded" | "circle";
  className?: string;
  surfaceColor?: string;
}) {
  const avatarId = typeof avatar === "string" ? avatar : avatar?.id;
  const definition = avatarId ? getAvatar(avatarId) : undefined;
  const requestedSize =
    imageSize ?? (size > 256 ? "display" : size > 64 ? "thumb" : "small");
  const localSrc = definition ? `/avatars/${requestedSize}/${avatarId}.webp` : undefined;
  const remoteSrc = typeof avatar === "object" && avatar?.url
    ? avatar.url.replace(
        /\/upload\/[^/]+\//,
        `/upload/f_auto,q_auto,c_fit,w_${requestedSize === "small" ? 64 : requestedSize === "thumb" ? 128 : 512},h_${requestedSize === "small" ? 64 : requestedSize === "thumb" ? 128 : 512}/`
      )
    : undefined;
  const src = definition ? remoteSrc ?? localSrc : undefined;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = src !== undefined && failedSrc !== src;
  const radius = shape === "circle" ? "rounded-full" : "rounded-[12px]";
  return (
    <span
      className={clsx("relative inline-grid shrink-0 place-items-center overflow-visible", radius, className)}
      style={{ width: size, height: size, background: surfaceColor ?? "var(--raised)" }}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt ?? `${definition?.name ?? avatarId ?? "User"} avatar`}
          onError={() => setFailedSrc(src ?? null)}
          width={size}
          height={size}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          draggable={false}
          className={clsx("h-full w-full object-contain", radius)}
        />
      ) : (
        <span aria-label={alt ?? "No avatar selected"} role="img" className="text-muted">
          <UserRound size={Math.max(14, Math.round(size * 0.52))} strokeWidth={1.7} aria-hidden="true" />
        </span>
      )}
      {online !== undefined && (
        <span
          aria-label={online ? "Online" : "Offline"}
          className="absolute bottom-[-1px] right-[-1px] h-[11px] w-[11px] rounded-full border-2"
          style={{ background: online ? "var(--blue)" : "var(--offline)", borderColor: "var(--panel)" }}
        />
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


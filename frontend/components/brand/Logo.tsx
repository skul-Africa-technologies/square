"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { brandForSeason, resolveBrandSeason, type BrandSeason } from "@/lib/brand-season";

function nearestAssetSize(size: number) {
  if (size <= 32) return 32;
  if (size <= 48) return 48;
  if (size <= 64) return 64;
  return 96;
}

export function Logo({
  size = 32,
  variant = "auto",
  fitToBounds = false,
  priority = false,
  alt = "Square",
  className,
  santaHat = false,
}: {
  size?: number;
  variant?: BrandSeason | "auto";
  fitToBounds?: boolean;
  priority?: boolean;
  alt?: string;
  className?: string;
  santaHat?: boolean;
}) {
  const [season, setSeason] = useState<BrandSeason>(() =>
    typeof window === "undefined"
      ? resolveBrandSeason()
      : window.__squareSeason ?? resolveBrandSeason()
  );

  useEffect(() => {
    const update = () => setSeason(resolveBrandSeason());
    window.addEventListener("square:season-change", update);
    const timer = window.setInterval(update, 60_000);
    return () => {
      window.removeEventListener("square:season-change", update);
      window.clearInterval(timer);
    };
  }, []);

  const selectedSeason = variant === "auto" ? season : variant;
  const brand = brandForSeason(selectedSeason);
  const sourceSize = nearestAssetSize(size);
  const source = `${brand.directory}/logo-${sourceSize}-3x.webp`;
  const { width, height } = brand.logoSize;
  const { left, top, width: sWidth, height: sHeight } = brand.sBounds;
  const scale = size / (fitToBounds ? Math.max(width, height) : sHeight);
  const imageWidth = width * scale;
  const imageHeight = height * scale;
  const imageLeft = size / 2 - (left + sWidth / 2) * scale;
  const imageTop = size / 2 - (top + sHeight / 2) * scale;
  const rasterHeight = sourceSize * 3;
  const rasterWidth = Math.round(rasterHeight * width / height);

  return (
    <span
      className={`relative inline-block shrink-0 overflow-visible ${className || ""}`}
      style={{ width: size, height: size }}
    >
      <span className="relative block h-full w-full overflow-visible">
        <Image
          src={source}
          alt={alt}
          aria-hidden={alt ? undefined : true}
          width={rasterWidth}
          height={rasterHeight}
          sizes={`${Math.ceil(imageWidth)}px`}
          priority={priority}
          style={{
            position: "absolute",
            left: imageLeft,
            top: imageTop,
            width: imageWidth,
            height: imageHeight,
            maxWidth: "none",
          }}
        />
      </span>
      {santaHat && selectedSeason === "christmas" && (
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 36 30"
          className="pointer-events-none absolute -right-[4px] -top-[5px] z-10 h-[62%] w-[62%] drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]"
        >
          <g transform="rotate(-13 18 15)">
            <path d="M5 19C8 8 17 2 27 5l5 14Z" fill="#d92d3b" stroke="#791824" strokeWidth="1.4" />
            <path d="M4 17c8-2 19-2 29 0l1 5c-10-2-22-2-30 1Z" fill="#fff" stroke="#d9e0dc" strokeWidth="1.2" />
            <circle cx="28" cy="5" r="4" fill="#fff" stroke="#d9e0dc" strokeWidth="1.2" />
          </g>
        </svg>
      )}
    </span>
  );
}

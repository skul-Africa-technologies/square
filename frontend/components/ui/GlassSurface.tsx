"use client";

import { ReactNode } from "react";
import clsx from "clsx";

export function GlassSurface({ children, className, style }: { children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={clsx("glass-surface", className)}
      style={style}
    >
      {children}
    </div>
  );
}

export const GLASS_SURFACE_CLASS = "glass-surface";
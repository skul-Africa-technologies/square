"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { PAGE_FADE_MS, PAGE_TRANSITIONS } from "@/lib/pageTransitions";

function firstSegment(pathname: string): string {
  return pathname.split("/").filter(Boolean)[0] ?? "";
}

/**
 * Shell-level content transition: the new screen renders immediately and fades
 * in (opacity only). No slide, parallax, dim or outgoing snapshot — never two
 * screens in the DOM. Same-area channel/DM switches are instant.
 */
export function PageTransition({ children, className }: { children: ReactNode; className?: string }) {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const sameArea = firstSegment(previous.current) === firstSegment(pathname);

  useEffect(() => {
    previous.current = pathname;
  }, [pathname]);

  const enabled = PAGE_TRANSITIONS
    && (typeof window === "undefined" || (window as unknown as { __SQ_PAGE_TRANSITIONS?: boolean }).__SQ_PAGE_TRANSITIONS !== false)
    && !sameArea;

  return (
    <div
      key={pathname}
      data-route-screen
      className={clsx(className, enabled && "pt-fade")}
      style={enabled ? { animationDuration: `${PAGE_FADE_MS}ms` } : undefined}
    >
      {children}
    </div>
  );
}
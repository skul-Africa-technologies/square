"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Contains a render error to one item (an icon, a tile, a chat row) so the
 * rest of the screen keeps working. Renders `fallback` instead of the failed
 * subtree; the fallback should be the item's existing placeholder.
 */
export class LocalErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[square] Contained a render error", error, info.componentStack);
    }
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null;
    return this.props.children;
  }
}

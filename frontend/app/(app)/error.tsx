"use client";

import { RecoveryErrorScreen } from "@/components/pwa/RecoveryErrorScreen";

export default function AppSegmentError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RecoveryErrorScreen error={error} reset={reset} />;
}
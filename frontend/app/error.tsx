"use client";

import { RecoveryErrorScreen } from "@/components/pwa/RecoveryErrorScreen";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RecoveryErrorScreen error={error} reset={reset} />;
}

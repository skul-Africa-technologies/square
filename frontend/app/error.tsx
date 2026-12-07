"use client";

import { RecoveryErrorScreen } from "@/components/pwa/RecoveryErrorScreen";

export default function AppError({ error }: { error: Error & { digest?: string } }) {
  return <RecoveryErrorScreen error={error} />;
}

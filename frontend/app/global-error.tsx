"use client";

import "./globals.css";
import { RecoveryErrorScreen } from "@/components/pwa/RecoveryErrorScreen";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="bg-bg text-text">
        <RecoveryErrorScreen error={error} reset={reset} />
      </body>
    </html>
  );
}

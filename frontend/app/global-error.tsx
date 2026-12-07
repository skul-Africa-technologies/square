"use client";

import "./globals.css";
import { RecoveryErrorScreen } from "@/components/pwa/RecoveryErrorScreen";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body className="bg-bg text-text">
        <RecoveryErrorScreen error={error} />
      </body>
    </html>
  );
}

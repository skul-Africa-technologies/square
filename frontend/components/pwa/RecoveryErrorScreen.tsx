"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/client-error-reporting";
import { attemptAutomaticRecovery, clearAppShellData, isRecoverableClientError } from "@/lib/pwa-recovery";
import { OverlayPortal } from "@/components/ui/OverlayPortal";

export function RecoveryErrorScreen({ error }: { error: Error }) {
  const [resetting, setResetting] = useState(false);
  const [resetFailed, setResetFailed] = useState(false);

  useEffect(() => {
    reportClientError(error);
    if (!isRecoverableClientError(error)) return;
    void attemptAutomaticRecovery(error).catch((recoveryError: unknown) => {
      reportClientError(recoveryError);
    });
  }, [error]);

  const resetApp = async () => {
    setResetting(true);
    setResetFailed(false);
    try {
      await clearAppShellData();
      window.location.reload();
    } catch (recoveryError) {
      setResetFailed(true);
      setResetting(false);
      reportClientError(recoveryError);
    }
  };

  return (
    <OverlayPortal>
    <main className="flex min-h-0 flex-1 items-center justify-center bg-bg px-6 text-text">
      <section className="w-full max-w-sm rounded-2xl border border-border bg-bg-2 p-6 text-center shadow-xl">
        <h1 className="font-heading text-xl font-semibold">Something went wrong</h1>
        {resetFailed && (
          <p role="alert" className="mt-3 text-sm text-muted">
            Square could not be reset. Please try Reload.
          </p>
        )}
        <Button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 min-h-11 w-full rounded-lg"
        >
          Reload
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void resetApp()}
          disabled={resetting}
          className="mt-2 min-h-11 w-full rounded-lg"
        >
          {resetting ? "Resetting..." : "Reset app"}
        </Button>
      </section>
    </main>
    </OverlayPortal>
  );
}

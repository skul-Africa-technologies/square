"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { ClientApiError } from "@/lib/api/errors";

const field = "min-h-11 w-full rounded-lg border border-border bg-bg px-3 text-sm text-text outline-none focus-visible:border-blue-strong focus-visible:ring-2 focus-visible:ring-blue-strong/30";
const card = "w-full max-w-md rounded-2xl border border-border bg-bg-2 p-6";

function formatDate(value?: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export default function AppealPage() {
  const params = useParams<{ actionId: string }>();
  const actionId = params.actionId;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [supportingText, setSupportingText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sanction = useQuery({
    queryKey: ["my-appeal", actionId],
    queryFn: () => api.getMyClusterAppeal(actionId),
    retry: false,
  });
  const submit = useMutation({
    mutationFn: () => api.submitClusterAppeal(actionId, { reason: reason.trim(), supportingText: supportingText.trim() || undefined }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["my-appeal", actionId] });
    },
    onError: (cause) => {
      if (cause instanceof ClientApiError && cause.status === 401) {
        router.push(`/login?next=${encodeURIComponent(`/appeal/${actionId}`)}`);
        return;
      }
      setError(cause instanceof Error ? cause.message : "Could not send the appeal.");
    },
  });
  const withdraw = useMutation({
    mutationFn: (appealId: string) => api.withdrawClusterAppeal(appealId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["my-appeal", actionId] });
    },
    onError: (cause) => setError(cause instanceof Error ? cause.message : "Could not withdraw the appeal."),
  });

  if (sanction.isLoading) {
    return <main className="flex min-h-dvh items-center justify-center bg-bg px-4 text-sm text-muted">Loading sanction…</main>;
  }
  if (sanction.isError || !sanction.data) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-bg px-4">
        <section className={`${card} text-center`}>
          <h1 className="font-heading text-lg font-semibold">Sanction not found</h1>
          <p className="mt-2 text-sm text-muted">This sanction may have expired or does not belong to you.</p>
          <button type="button" onClick={() => router.push("/home")} className="mt-5 rounded-lg border border-border px-4 py-2 text-sm text-text hover:bg-surface">Go to Square</button>
        </section>
      </main>
    );
  }

  const { sanction: item, appeal } = sanction.data;
  const windowClosed = item.appealableUntil ? Date.parse(item.appealableUntil) < Date.now() : false;
  const open = appeal && (appeal.status === "submitted" || appeal.status === "under_review");

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg px-4 py-8">
      <section className={card}>
        <h1 className="font-heading text-lg font-semibold">Appeal a sanction</h1>
        <p className="mt-1 text-sm text-muted">{item.communityName}</p>
        <div className="mt-4 rounded-xl border border-border bg-bg p-3 text-sm">
          <p className="font-medium capitalize">{item.action}</p>
          {item.reason && <p className="mt-1 text-xs text-muted">{item.reason}</p>}
          <p className="mt-1 text-xs text-muted">{formatDate(item.createdAt)}{item.expiresAt ? ` · until ${formatDate(item.expiresAt)}` : ""}</p>
          {item.ruleTitle && <p className="mt-1 text-xs text-muted">Rule: {item.ruleTitle}</p>}
        </div>

        {appeal ? (
          <div className="mt-4 space-y-2">
            <p className="text-sm font-medium capitalize">Appeal {appeal.status.replaceAll("_", " ")}</p>
            <p className="whitespace-pre-wrap break-words text-xs text-muted">{appeal.reason}</p>
            {appeal.decisionExplanation && <p className="text-xs text-muted">Decision: {appeal.decisionExplanation}</p>}
            {open && (
              <button type="button" className="mt-2 rounded-lg border border-border px-4 py-2 text-sm text-text hover:bg-surface disabled:opacity-50" disabled={withdraw.isPending} onClick={() => withdraw.mutate(appeal.id)}>
                {withdraw.isPending ? "Withdrawing…" : "Withdraw appeal"}
              </button>
            )}
          </div>
        ) : item.revokedAt ? (
          <p className="mt-4 text-sm text-muted">This sanction was lifted.</p>
        ) : windowClosed ? (
          <p className="mt-4 text-sm text-muted">The 14-day appeal window has closed.</p>
        ) : (
          <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); setError(null); submit.mutate(); }}>
            <label className="block text-xs font-medium text-muted">Why should we review this?
              <textarea className={`${field} mt-1 py-2`} rows={3} maxLength={500} required value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
            <label className="block text-xs font-medium text-muted">Anything else? (optional)
              <textarea className={`${field} mt-1 py-2`} rows={3} maxLength={2000} value={supportingText} onChange={(event) => setSupportingText(event.target.value)} />
            </label>
            {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
            <button type="submit" className="min-h-11 w-full rounded-lg bg-lime px-4 text-sm font-semibold text-bg hover:bg-lime-hover disabled:opacity-50" disabled={!reason.trim() || submit.isPending}>
              {submit.isPending ? "Sending…" : "Send appeal"}
            </button>
            <p className="text-xs text-muted">You can send up to 3 appeals per day. A different owner or admin will review this one.</p>
          </form>
        )}
      </section>
    </main>
  );
}

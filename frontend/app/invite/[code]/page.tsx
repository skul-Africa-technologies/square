"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ClientApiError } from "@/lib/api/errors";
import { ClusterIcon } from "@/components/ui/redesign";
import { copy } from "@/lib/copy";

export default function CommunityInvitePage() {
  const params = useParams<{ code: string }>();
  const code = params.code;
  const router = useRouter();
  const queryClient = useQueryClient();
  const invite = useQuery({
    queryKey: ["community-invite-preview", code],
    queryFn: () => api.previewCommunityInvite(code),
    retry: false,
  });
  const accept = useMutation({
    mutationFn: () => api.acceptCommunityInvite(code),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["communities"] }),
        queryClient.invalidateQueries({ queryKey: ["my-communities"] }),
      ]);
      const slug = invite.data?.community.slug;
      if (slug) router.push(`/c/${encodeURIComponent(slug)}`);
    },
    onError: (error) => {
      if (error instanceof ClientApiError && error.status === 401) {
        router.push(`/login?next=${encodeURIComponent(`/invite/${code}`)}`);
      }
    },
  });

  if (invite.isLoading) {
    return <main className="flex min-h-dvh items-center justify-center bg-bg px-4 text-sm text-muted">Loading invite…</main>;
  }
  if (invite.isError || !invite.data) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-bg px-4">
        <section className="w-full max-w-sm rounded-2xl border border-border bg-bg-2 p-6 text-center">
          <h1 className="font-heading text-lg font-semibold">Invite unavailable</h1>
          <p className="mt-2 text-sm text-muted">This invite may have expired or been revoked.</p>
          <button type="button" onClick={() => router.push("/home")} className="mt-5 rounded-lg border border-border px-4 py-2 text-sm text-text hover:bg-surface">Go to Square</button>
        </section>
      </main>
    );
  }

  const community = invite.data.community;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-4">
      <section className="w-full max-w-sm rounded-2xl border border-border bg-bg-2 p-6 text-center">
        <ClusterIcon label={community.name} initials={community.avatar} size={72} />
        <h1 className="mt-4 font-heading text-lg font-semibold">Join {community.name}</h1>
        <p className="mt-2 text-sm text-muted">{community.memberCount} members · Invite expires {new Date(invite.data.expiresAt).toLocaleDateString()}</p>
        {accept.isError && !(accept.error instanceof ClientApiError && accept.error.status === 401) && (
          <p role="alert" className="mt-3 text-xs text-red-300">{copy.unit.joinError}</p>
        )}
        <button type="button" onClick={() => accept.mutate()} disabled={accept.isPending} className="mt-5 w-full rounded-lg bg-lime px-4 py-2.5 text-sm font-semibold text-bg hover:bg-lime-hover disabled:opacity-50">
          {accept.isPending ? "Joining…" : copy.unit.join}
        </button>
      </section>
    </main>
  );
}

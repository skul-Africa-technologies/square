"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { showErrorToast } from "@/lib/errors";
import { ClientApiError } from "@/lib/api/errors";
import { api } from "@/lib/api";

type StartConversationInput = {
  username: string;
  prefill?: string;
};

function messageError(error: unknown): string {
  if (error instanceof ClientApiError) {
    if (error.code === "dm_blocked") return "You can't message this user.";
    if (error.code === "dm_closed") return "This user isn't accepting messages.";
    if (error.code === "not_found") return "This user couldn't be found.";
    if (error.code === "cannot_message_self") return "You can't message yourself.";
    if (error.code === "network" || error.code === "timeout") return "You're offline. Check your connection and try again.";
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return "You're offline. Check your connection and try again.";
  }
  return "Couldn't open this conversation. Please try again.";
}

export function useStartConversation() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ username }: StartConversationInput) => api.getOrCreateConversation(username),
    onSuccess: ({ conversationId }, input) => {
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      const query = new URLSearchParams({ focus: "1" });
      if (input.prefill) query.set("prefill", input.prefill);
      router.push(`/dm/${conversationId}?${query.toString()}`);
    },
    onError: (error) => showErrorToast(messageError(error)),
  });
}

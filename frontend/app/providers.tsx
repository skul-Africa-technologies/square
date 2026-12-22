"use client";
import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createQueryClient } from "@/lib/query/client";
import { QueryCachePersistence } from "@/lib/query/QueryCachePersistence";
import { PwaManager } from "@/components/pwa/PwaManager";
import { PullToRefresh } from "@/components/pwa/PullToRefresh";
import { CacheWarmup } from "@/components/pwa/CacheWarmup";
import { InstallProvider } from "@/components/pwa/InstallProvider";
import { ClusterNoticeToasts } from "@/features/moderation/ClusterModeration";
import { RankUpProvider } from "@/components/rank/RankUpProvider";
import { AuthRedirectHandler } from "@/components/auth/AuthRedirectHandler";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => createQueryClient());
  return (
    <QueryClientProvider client={client}>
      <QueryCachePersistence />
      <CacheWarmup />
      <InstallProvider>
        <PwaManager>
          <AuthRedirectHandler />
          <ClusterNoticeToasts />
          <RankUpProvider />
          {children}
          <PullToRefresh />
        </PwaManager>
      </InstallProvider>
    </QueryClientProvider>
  );
}

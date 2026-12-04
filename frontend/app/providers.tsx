"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { shouldRetryApiQuery } from "@/lib/api/errors";
import { PwaManager } from "@/components/pwa/PwaManager";
import { InstallProvider } from "@/components/pwa/InstallProvider";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 5 * 60_000,
            refetchOnWindowFocus: false,
            retry: shouldRetryApiQuery,
            retryDelay: () => 1_000,
          },
          mutations: { retry: 0 },
        },
      })
  );
  return (
    <QueryClientProvider client={client}>
      <InstallProvider>
        <PwaManager>{children}</PwaManager>
      </InstallProvider>
    </QueryClientProvider>
  );
}

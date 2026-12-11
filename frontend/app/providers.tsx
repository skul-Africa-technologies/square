"use client";
import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createQueryClient } from "@/lib/query/client";
import { QueryCachePersistence } from "@/lib/query/QueryCachePersistence";
import { PwaManager } from "@/components/pwa/PwaManager";
import { InstallProvider } from "@/components/pwa/InstallProvider";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => createQueryClient());
  return (
    <QueryClientProvider client={client}>
      <QueryCachePersistence />
      <InstallProvider>
        <PwaManager>{children}</PwaManager>
      </InstallProvider>
    </QueryClientProvider>
  );
}
